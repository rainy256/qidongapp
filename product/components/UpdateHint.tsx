import { useEffect, useState } from 'react';
import { appVersion } from '../feedback';
import { checkRelease, codeOf, UPDATE_THROTTLE, UPDATE_RETRY, validatedRelease, type Release } from '../update-channel';

function read(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function store(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* private storage is optional */ }
}

// Forwarded by AppMain's existing Capacitor network listener.
export const UPDATE_NETWORK_ONLINE = 'qidong:update-network-online';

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
    let nextAt = cache ? cache.at + (cache.data ? UPDATE_THROTTLE : UPDATE_RETRY) : 0;
    if (cache?.data && now < nextAt) show(cache.data);

    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight = false;
    const eligible = () => !ctl.signal.aborted && document.visibilityState !== 'hidden' && navigator.onLine !== false;
    const schedule = () => {
      if (!eligible()) {
        if (timer !== undefined) clearTimeout(timer);
        timer = undefined;
        return;
      }
      if (inFlight || timer !== undefined) return;
      // Keep the startup/recovery delay and never bypass either cooldown.
      timer = setTimeout(run, Math.max(4500, nextAt - Date.now()));
    };
    const run = async () => {
      timer = undefined;
      if (!eligible()) return;
      if (Date.now() < nextAt) { schedule(); return; }
      inFlight = true;
      try {
        const r = await checkRelease(apiBase, token, ctl.signal);
        if (ctl.signal.aborted) return;
        const at = Date.now();
        nextAt = at + UPDATE_THROTTLE;
        store(storageKey, JSON.stringify({at, data: r}));
        show(r);
      } catch {
        if (!ctl.signal.aborted) {
          const at = Date.now();
          nextAt = at + UPDATE_RETRY;
          store(storageKey, JSON.stringify({at}));
        }
      } finally {
        inFlight = false;
        schedule();
      }
    };
    window.addEventListener('online', schedule);
    window.addEventListener('offline', schedule);
    window.addEventListener(UPDATE_NETWORK_ONLINE, schedule);
    document.addEventListener('visibilitychange', schedule);
    schedule();
    return () => {
      ctl.abort();
      if (timer !== undefined) clearTimeout(timer);
      window.removeEventListener('online', schedule);
      window.removeEventListener('offline', schedule);
      window.removeEventListener(UPDATE_NETWORK_ONLINE, schedule);
      document.removeEventListener('visibilitychange', schedule);
    };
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
