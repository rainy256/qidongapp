import { useEffect, useState } from 'react';
import { appVersion } from '../feedback';
import { checkRelease, codeOf, UPDATE_THROTTLE, UPDATE_RETRY, validatedRelease, type Release } from '../update-channel';

function read(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function store(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* private storage is optional */ }
}

// Independent from squad sync. No download, modal, push, or error report on startup.
export function UpdateHint({apiBase, token, active}: {apiBase: string; token: string; active: boolean}) {
  const [release, setRelease] = useState<Release | null>(null);
  const storageKey = 'qidong.updateHint.v1.' + apiBase + '.' + appVersion;
  const dismissedKey = storageKey + '.dismissed';
  useEffect(() => {
    if (!active) return;
    const ctl = new AbortController();
    const code = codeOf(appVersion);
    if (code === null) return;
    const show = (r: ReturnType<typeof validatedRelease>) => {
      if (!ctl.signal.aborted) setRelease(r.available && r.versionCode > code && read(dismissedKey) !== r.version ? r : null);
    };
    const now = Date.now();
    const cache = (() => {
      try {
        const c = JSON.parse(read(storageKey) || 'null');
        if (c && typeof c.at === 'number' && now >= c.at) return {...c, data: c.data ? validatedRelease(c.data) : null};
      } catch { /* drop invalid cache, including a URL outside the allow list */ }
      return null;
    })();
    if (cache?.data && now - cache.at < UPDATE_THROTTLE) { show(cache.data); return; }
    if (!cache?.data && cache && now - cache.at < UPDATE_RETRY) return;
    const timer = setTimeout(async () => {
      if (document.visibilityState === 'hidden' || navigator.onLine === false) return;
      try {
        const r = await checkRelease(apiBase, token, ctl.signal);
        if (ctl.signal.aborted) return;
        store(storageKey, JSON.stringify({at: Date.now(), data: r}));
        show(r);
      } catch {
        if (!ctl.signal.aborted) store(storageKey, JSON.stringify({at: Date.now()}));
      }
    }, 4500);
    return () => { clearTimeout(timer); ctl.abort(); };
  }, [token, apiBase, active, storageKey, dismissedKey]);
  if (!release) return null;
  return <section className="paper" aria-label="可选更新">
    <p className="helperText">发现新版本 v{release.version}，可以现在下载，也可以继续使用当前版本。</p>
    <div className="actionRow">
      <a className="btnPrimary linkBtn" href={release.url} target="_blank" rel="noreferrer">下载正式签名 APK</a>
      <button type="button" className="btnGhostSm" onClick={() => { store(dismissedKey, release.version); setRelease(null); }}>本版不再提醒</button>
    </div>
  </section>;
}
