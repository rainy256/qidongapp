from pathlib import Path
import os
import re
import shutil

root = Path("android/app/src/main")
pkg = root / "java/com/rainy256/qidongapp"
assert (pkg / "MainActivity.java").exists()
for java_file in ("SecureSessionPlugin.java", "SessionKeyRecovery.java"):
    shutil.copyfile(Path("product/android") / java_file, pkg / java_file)

MAIN_ACTIVITY_BODY = """extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(SecureSessionPlugin.class);
        super.onCreate(savedInstanceState);
        applySystemBarAppearance(getResources().getConfiguration());
    }

    @Override
    public void onResume() {
        super.onResume();
        applySystemBarAppearance(getResources().getConfiguration());
    }

    @Override
    public void onConfigurationChanged(android.content.res.Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applySystemBarAppearance(newConfig);
    }

    @SuppressWarnings("deprecation")
    private void applySystemBarAppearance(android.content.res.Configuration config) {
        boolean isNight = (config.uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK)
            == android.content.res.Configuration.UI_MODE_NIGHT_YES;
        android.view.Window window = getWindow();
        if (window == null) return;
        if (android.os.Build.VERSION.SDK_INT < 35) {
            window.addFlags(android.view.WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
            int barColor = isNight ? 0xFF1C1821 : 0xFFFFFBF4;
            window.setStatusBarColor(barColor);
            if (android.os.Build.VERSION.SDK_INT >= 27) {
                window.setNavigationBarColor(barColor);
            }
        }
        androidx.core.view.WindowInsetsControllerCompat controller =
            androidx.core.view.WindowCompat.getInsetsController(window, window.getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(!isNight);
            controller.setAppearanceLightNavigationBars(!isNight);
        }
    }
}"""

p = pkg / "MainActivity.java"
s = p.read_text(encoding="utf-8")
assert "extends BridgeActivity" in s
s, n = re.subn(r"extends BridgeActivity\s*\{[\s\S]*\}\s*$", MAIN_ACTIVITY_BODY + "\n", s, count=1)
assert n == 1
assert "registerPlugin(SecureSessionPlugin.class)" in s
assert "applySystemBarAppearance" in s
p.write_text(s, encoding="utf-8")

# Copy custom app launcher icons and splash screen assets into Android resources.
custom_res = Path("product/android/res")
assert custom_res.is_dir()
res_dir = root / "res"
for old_splash in list(res_dir.glob("drawable-port-*/splash.png")) + list(res_dir.glob("drawable-land-*/splash.png")):
    old_splash.unlink()
shutil.copytree(custom_res, res_dir, dirs_exist_ok=True)
assert (res_dir / "mipmap-xxxhdpi/ic_launcher_foreground.png").exists()
assert (res_dir / "drawable/splash.png").exists()

# Match initial status bar icon appearance and API < 35 bar color before WebView draws.
styles = root / "res/values/styles.xml"
assert styles.exists()
st = styles.read_text(encoding="utf-8")
light_items = (
    '        <item name="android:windowLightStatusBar">true</item>\n'
    '        <item name="android:statusBarColor">#FFFBF4</item>\n'
)
if 'name="android:windowLightStatusBar"' not in st:
    st, n = re.subn(
        r'(<style\s+name="AppTheme\.NoActionBar"[^>]*>[\s\S]*?)(    </style>)',
        lambda m: m.group(1) + light_items + m.group(2),
        st,
        count=1,
    )
    assert n == 1
if 'name="windowSplashScreenBackground"' not in st:
    st, n = re.subn(
        r'(<style\s+name="AppTheme\.NoActionBarLaunch"[^>]*>[\s\S]*?)(    </style>)',
        lambda m: m.group(1) + '        <item name="windowSplashScreenBackground">#FFFBF4</item>\n' + m.group(2),
        st,
        count=1,
    )
    assert n == 1
styles.write_text(st, encoding="utf-8")

night_styles_dir = root / "res/values-night"
night_styles_dir.mkdir(parents=True, exist_ok=True)
(night_styles_dir / "styles.xml").write_text(
    """<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
        <item name="android:background">@null</item>
        <item name="android:windowLightStatusBar">false</item>
        <item name="android:statusBarColor">#1C1821</item>
    </style>

    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="android:background">@drawable/splash</item>
        <item name="windowSplashScreenBackground">#1C1821</item>
    </style>
</resources>
""",
    encoding="utf-8",
)

m = root / "AndroidManifest.xml"
s = m.read_text(encoding="utf-8")
s = re.sub(r'android:allowBackup="[^"]+"', 'android:allowBackup="false"', s)
if 'android:allowBackup=' not in s:
    s = s.replace("<application", '<application android:allowBackup="false"', 1)
m.write_text(s, encoding="utf-8")

# The same release version must be embedded in the APK and Vite build.
version = os.environ.get("VITE_APP_VERSION", "0.1.0")
assert re.fullmatch(r"(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)", version)
major, minor, patch = map(int, version.split("."))
assert major <= 2000 and minor <= 999 and patch <= 999
code = major * 1000000 + minor * 1000 + patch
assert code > 0
gradle = Path("android/app/build.gradle")
s = gradle.read_text(encoding="utf-8")
s, n = re.subn(r"versionCode\s+\d+", f"versionCode {code}", s, count=1)
assert n == 1
s, n = re.subn(r'versionName\s+["\'][^"\']+["\']', f'versionName "{version}"', s, count=1)
assert n == 1
gradle.write_text(s, encoding="utf-8")
