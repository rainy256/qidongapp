#!/usr/bin/env bash
# Read-only-to-production smoke for the product debug APK, on a fresh disposable AVD.
# Same ADB server as the running emulator. No account, network request, or release.
# Usage: ADB=/path/adb AAPT2=/path/aapt2 bash android-offline-smoke.sh emulator-5554 avd-name app-debug.apk
# SMOKE_ARTIFACT_DIR optionally selects the parent of the public-safe test evidence.
set -Eeuo pipefail
export LC_ALL=C.UTF-8
umask 077

die() { printf 'FAIL: %s\n' "$*" >&2; exit 1; }
[[ $# == 3 ]] || die "usage: $0 emulator-NNNN exact-avd-name app-debug.apk"
serial=$1 expected_avd=$2
[[ $serial =~ ^emulator-[0-9]+$ && -n $expected_avd ]] || die 'only a named disposable local emulator is allowed'
[[ -s $3 && -f $3 && $3 == *.apk ]] || die 'a trusted, already-built debug APK is required'
apk=$(realpath -- "$3")
adb_bin=${ADB:-adb}
aapt2_bin=${AAPT2:-}
command -v -- "$adb_bin" >/dev/null || die 'set ADB to the SDK platform-tools/adb executable'
if [[ -z $aapt2_bin ]]; then
  sdk=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}
  [[ -z $sdk || ! -x $sdk/build-tools/35.0.0/aapt2 ]] || aapt2_bin=$sdk/build-tools/35.0.0/aapt2
fi
[[ -n $aapt2_bin ]] || aapt2_bin=aapt2
command -v -- "$aapt2_bin" >/dev/null || die 'set AAPT2 to the SDK build-tools/aapt2 executable'
for utility in python3 timeout sha256sum; do command -v "$utility" >/dev/null || die "missing $utility"; done

pkg=com.rainy256.qidongapp
pref=shared_prefs/qidong_secure_session.xml
adb_cmd() { local limit=$1; shift; timeout -k 3s "$limit" "$adb_bin" -s "$serial" "$@"; }
a() { adb_cmd 20s "$@"; }

if [[ -n ${SMOKE_ARTIFACT_DIR:-} ]]; then
  mkdir -p -- "$SMOKE_ARTIFACT_DIR"
  out=$(mktemp -d "${SMOKE_ARTIFACT_DIR%/}/device.XXXXXXXX")
else
  out=$(mktemp -d "${RUNNER_TEMP:-/tmp}/qidong-avd-evidence.XXXXXXXX")
fi
printf 'Evidence: %s\n' "$out"
stage=preflight
has_fresh_app=0
report() { printf '%s\n' "$*" | tee -a "$out/result.txt"; }
cleanup() {
  local rc=$?
  if ((rc != 0)); then
    report "FAIL: $stage. Incomplete evidence; not an acceptance pass." >&2
    if ((has_fresh_app)); then
      adb_cmd 8s exec-out screencap -p >"$out/last-screen.png" 2>/dev/null || :
    fi
  fi
  if [[ -n ${work:-} ]]; then rm -rf -- "$work"; fi  # Only our new private mktemp directory.
}
trap cleanup EXIT

# Inspect the compiled manifest before asking Android to install anything.
badging=$("$aapt2_bin" dump badging "$apk") || die 'cannot inspect APK manifest'
[[ $(awk -F"'" '/^package: name=/{print $2}' <<<"$badging") == "$pkg" ]] || die 'APK is not the product package'
grep -Fxq 'application-debuggable' <<<"$badging" || die 'release builds are not permitted'
read -r apk_hash _ < <(sha256sum -- "$apk")
printf 'APK SHA-256: %s\nPackage: %s (debuggable)\n' "$apk_hash" "$pkg" > "$out/target.txt"

[[ $(a get-state | tr -d '\r') == device ]] || die "$serial is not connected to this shell's ADB server"
actual_avd=$(a emu avd name | tr -d '\r' | sed -n '1p')
[[ $actual_avd == "$expected_avd" ]] || die "unexpected AVD: $actual_avd"
[[ $(a shell -T getprop sys.boot_completed | tr -d '\r') == 1 ]] || die 'wait for the emulator to finish booting'
[[ $(a shell -T am get-current-user | tr -d '\r') == 0 ]] || die 'requires a clean AVD owner session (user 0)'
system_pkg=$(a shell -T cmd package path --user 0 android)
grep -Eq '^package:' <<<"$system_pkg" || die 'wait for Android Package Manager to be ready'
installed=$(a shell -T pm list packages --user 0 "$pkg" | tr -d '\r')
if grep -Fxq "package:$pkg" <<<"$installed"; then
  die 'the app is already installed; no data was changed. Use a new test AVD'
fi
api=$(a shell -T getprop ro.build.version.sdk | tr -d '\r')
printf 'AVD: %s\nSerial: %s\nAPI: %s\n' "$actual_avd" "$serial" "$api" >> "$out/target.txt"
work=$(mktemp -d "${RUNNER_TEMP:-/tmp}/qidong-avd-private.XXXXXXXX")

stage=offline
offline() {
  local net mode
  # Keep only the network verdict in the report, never a full system dump.
  net=$(a shell -T dumpsys connectivity | sed -n 's/^[[:space:]]*Active default network: //p' | tr -d '\r') || return 1
  mode=$(a shell -T settings get global airplane_mode_on | tr -d '\r') || return 1
  printf '%s: default network=%s; airplane=%s\n' "$1" "$net" "$mode" >> "$out/network.txt"
  [[ $net == none && $mode == 1 ]]
}
a shell -T cmd connectivity airplane-mode enable > "$work/radios.log"
a shell -T svc wifi disable >> "$work/radios.log"
a shell -T svc data disable >> "$work/radios.log"
network_deadline=$((SECONDS + 35))
until offline before; do
  ((SECONDS < network_deadline)) || die 'could not prove the AVD offline; no app installed'
  sleep 1
done
# On fresh AVDs this only dismisses the non-secret Android welcome/lock-free keyguard.
a shell -T input keyevent KEYCODE_WAKEUP >/dev/null
a shell -T wm dismiss-keyguard >/dev/null 2>&1 || :
user_deadline=$((SECONDS + 25))
until [[ $(a shell -T am get-started-user-state 0 | tr -d '\r') == RUNNING_UNLOCKED ]]; do
  ((SECONDS < user_deadline)) || die 'credential-encrypted storage is not unlocked, cannot assess Keystore'
  sleep 1
done

stage=install
adb_cmd 120s install "$apk" > "$out/install.txt"
grep -Eq '^Success[[:space:]]*$' "$out/install.txt" || die 'adb did not confirm installation'
a shell -T run-as "$pkg" id > "$work/run-as.txt" || die 'APK is not a debuggable build of the expected package'
grep -Fq 'uid=' "$work/run-as.txt" || die 'run-as did not report the app identity'
has_fresh_app=1


cat > "$work/match-ui.py" <<'PY'
import re, sys, xml.etree.ElementTree as ET
path, pkg, mode, *labels = sys.argv[1:]
try:
    doc = ET.parse(path).getroot()
except (ET.ParseError, OSError):
    sys.exit(1)
def clean(label):
    return re.sub(r"[\s\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]+", "", label)
parent = {child: parent for parent in doc.iter() for child in parent}
nodes = [node for node in doc.iter('node')
         if node.get('package') == pkg and node.get('visible-to-user') != 'false'
         and node.get('displayed') != 'false']
def find(labels):
    wanted = {clean(label) for label in labels}
    return [node for node in nodes if any(clean(node.get(key, '')) in wanted for key in ('text','content-desc'))]
found = find(labels)
if mode == 'absent':
    sys.exit(0 if nodes and not found else 1)
if mode == 'present':
    sys.exit(0 if found else 1)
bounds = re.compile(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]")
points = set()
for node in found:
    click = node
    while click is not None and click.get('package') == pkg and click.get('clickable') != 'true':
        click = parent.get(click)
    target = click if click is not None and click.get('package') == pkg else node
    if target.get('enabled') == 'false' or target.get('bounds') is None:
        continue
    m = bounds.fullmatch(target.get('bounds'))
    if m:
        l,t,r,b = map(int,m.groups())
        if r > l and b > t:
            points.add(((l+r)//2,(t+b)//2))
if len(points) != 1:   # Do not guess coordinates on stale/ambiguous WebView trees.
    sys.exit(1)
print(*points.pop())
PY

dump_n=0
dump() {
  local label=$1 remote
  dump_n=$((dump_n + 1))
  remote="/data/local/tmp/qidong-smoke-$$-$dump_n.xml"
  # Read only a fresh success; uiautomator may print ERROR yet exit with status zero.
  adb_cmd 20s shell -T uiautomator dump --verbose "$remote" > "$work/$label.dump.log" 2>&1 &&
    grep -Fq "dumped to: $remote" "$work/$label.dump.log" &&
    adb_cmd 8s exec-out cat "$remote" > "$work/$label.xml" &&
    [[ -s $work/$label.xml ]]
}
wait_ui() {
  stage=$1; shift
  local until=$((SECONDS + 65))
  until dump "$stage" && python3 "$work/match-ui.py" "$work/$stage.xml" "$pkg" present "$@"; do
    ((SECONDS < until)) || die "cannot see expected app control: $*; see the last screenshot"
    sleep 0.7
  done
  report "SEEN $stage"
}
not_visible() {
  python3 "$work/match-ui.py" "$work/$stage.xml" "$pkg" absent "$@" ||
    die "unexpected app control at $stage: $*"
}
tap() {
  local point x y deadline=$((SECONDS + 40))
  # The accessibility label can appear before its WebView bounds stabilize.
  until point=$(python3 "$work/match-ui.py" "$work/$stage.xml" "$pkg" point "$1"); do
    ((SECONDS < deadline)) || die "control does not have one usable location: $1"
    sleep 0.5
    dump "$stage" || continue
  done
  read -r x y <<< "$point"
  a shell -T input tap "$x" "$y" || die "tap failed: $1"
}
shot() {
  a exec-out screencap -p > "$out/$stage.png" || die 'could not capture UI evidence'
  python3 -c 'import sys; assert open(sys.argv[1], "rb").read(8) == b"\x89PNG\r\n\x1a\n"' "$out/$stage.png" ||
    die 'screenshot was not a PNG'
}
launch() {
  a shell -T am start -W --user 0 -n "$pkg/.MainActivity" > "$work/launch-$stage.txt" &&
    grep -Eq '^Status: ok[[:space:]]*$' "$work/launch-$stage.txt" || die 'MainActivity did not start successfully'
}
read_prefs() { a exec-out run-as "$pkg" cat "$pref"; }
same_fixture() {
  read_prefs > "$work/$stage-prefs.xml" &&
    cmp -s "$work/fixture.xml" "$work/$stage-prefs.xml" || die 'credential record was changed before confirmation'
}

retry='重新读取'
reset='清除本机登录并重新登录'
cancel='取消，保留登录'
confirm='确认清除本机登录'
login='个人登录口令'
title_error='无法读取本机登录'
stage=first-launch
offline before-first-launch || die 'network unexpectedly active'
launch
wait_ui clean-login "$login" '输入个人口令或首次激活码'
not_visible "$retry" "$reset"
shot
report 'PASS: clean debug APK reaches login while offline'

stage=inject-synthetic-record
a shell -T am force-stop --user 0 "$pkg"
state=$(a shell -T "run-as $pkg sh -c 'if [ -e $pref ] || [ -e $pref.bak ]; then echo present; else echo absent; fi'" | tr -d '\r')
[[ $state == absent ]] || die 'unexpected existing session file; refusing to replace it'
cat > "$work/fixture.xml" <<'XML'
<?xml version='1.0' encoding='utf-8' standalone='yes' ?>
<map>
    <string name="cipher">QUJD</string>
    <string name="iv">AAAAAAAAAAAAAAAA</string>
    <string name="qa_keep">unchanged</string>
</map>
XML
a shell -T "run-as $pkg sh -c 'mkdir -p shared_prefs && cat > $pref'" < "$work/fixture.xml"
same_fixture
offline before-recovery || die 'network unexpectedly active'
launch

wait_ui first-failure "$retry"
python3 "$work/match-ui.py" "$work/$stage.xml" "$pkg" present "$title_error" || die 'unexpected retry screen'
not_visible "$reset"
same_fixture
tap "$retry"

wait_ui repeated-failure "$reset"
same_fixture
tap "$reset"

wait_ui undo-dialog "$cancel"
same_fixture
tap "$cancel"

wait_ui cancelled "$reset"
not_visible "$confirm" "$cancel"
same_fixture
shot
report 'PASS: retry and cancellation leave the synthetic session byte-for-byte unchanged'

tap "$reset"
wait_ui confirmation-dialog "$confirm"
same_fixture
shot
offline before-confirmation || die 'network unexpectedly active'
tap "$confirm"

wait_ui recovered-login "$login" '输入个人口令或首次激活码'
not_visible "$retry" "$reset"
read_prefs > "$work/reset-prefs.xml"
python3 - "$work/reset-prefs.xml" <<'PY'
import sys, xml.etree.ElementTree as ET
prefs = {n.attrib.get('name'): n.text for n in ET.parse(sys.argv[1]).getroot()}
if prefs != {'qa_keep': 'unchanged'}:
    sys.exit('reset did not remove only cipher/iv while preserving the sentinel')
PY
shot
offline after-recovery || die 'network unexpectedly active during validation'
stage=reboot-process
a shell -T am force-stop --user 0 "$pkg"
launch
wait_ui relaunched-login "$login" '输入个人口令或首次激活码'
not_visible "$retry" "$reset"
read_prefs > "$work/relaunched-prefs.xml"
cmp -s "$work/reset-prefs.xml" "$work/relaunched-prefs.xml" || die 'relaunch unexpectedly changed session preferences'
shot
offline after-relaunch || die 'network unexpectedly active'
report 'PASS: explicit confirmation cleared only local session fields; login screen returns after process restart.'
report 'Scope: synthetic corrupt session and fresh-install UI on an offline AVD. No account login, production traffic, signed upgrade, or real device.'
printf 'AVD is left offline for inspection. Evidence: %s\n' "$out"
