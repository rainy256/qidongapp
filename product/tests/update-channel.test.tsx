// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { UpdateHint } from '../components/UpdateHint';
import { VersionSettings } from '../features';
import { appVersion } from '../feedback';
import { codeOf, UPDATE_API, UPDATE_RETRY, UPDATE_THROTTLE, validatedRelease } from '../update-channel';

const url = 'https://updates.apexdaishi.xyz/releases/v1.0.0/qidongapp.apk';
const gh = 'https://github.com/rainy256/qidongapp/releases/download/v1.0.0/qidongapp.apk';
const entry = {available:true, version:'1.0.0', versionCode:1000000, url};
let el: HTMLDivElement; let root: ReturnType<typeof createRoot>;
beforeEach(() => { Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true}); localStorage.clear(); el=document.createElement('div'); document.body.append(el); root=createRoot(el); });
afterEach(() => { act(()=>root.unmount()); el.remove(); localStorage.clear(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

it('only accepts an exact trusted canonical URL and version/Android code pair', () => {
  expect(validatedRelease(entry)).toEqual(entry);
  expect(validatedRelease({...entry, url:gh})).toEqual({...entry,url:gh});
  for (const bad of [gh + '?',url + '#',url.replace('https','http'),url.replace('.xyz','.xyz.example'),
    url.replace('1.0.0','1.0.1'),url.replace('qidongapp.apk','test.apk'),url.replace('updates.','hello@updates.')]) {
    expect(() => validatedRelease({...entry,url:bad})).toThrow();
  }
  expect(() => validatedRelease({...entry, versionCode:3})).toThrow();
  expect(() => validatedRelease({...entry, version:'v1.0.0'})).toThrow();
  expect(codeOf('2000.999.999')).toBe(2000999999); expect(codeOf('0.1000.2')).toBeNull();
});

it('manual button asks primary authenticated gateway explicitly for mirror and opens no installer', async () => {
  const f = vi.fn(async (_:string, __:RequestInit)=>Response.json(entry)); vi.stubGlobal('fetch', f);
  act(()=>root.render(<VersionSettings apiBase="https://gateway.invalid/app-api" token="fixture" memberId="fixture" />));
  await act(async()=>{el.querySelector('button')!.click();});
  expect(f.mock.calls[0][0]).toBe('https://gateway.invalid/app-api/version?source=mirror');
  expect(f.mock.calls[0][1].headers).toMatchObject({Authorization:'Bearer fixture'});
  expect(el.textContent).toContain('发现新版本 1.0.0'); expect(el.querySelector('a')?.href).toBe(url);
  expect(f).toHaveBeenCalledTimes(1);
});

it('automatic check stays out of the first render, is optional and respects cooldown/dismissal across reopen', async () => {
  vi.useFakeTimers();
  const f=vi.fn(async()=>Response.json(entry)); vi.stubGlobal('fetch', f);
  const render = (active=true)=>act(()=>root.render(<UpdateHint active={active} apiBase="" token="member1" />));
  render(false); await act(async()=>{await vi.advanceTimersByTimeAsync(6000);}); expect(f).not.toHaveBeenCalled();
  render(); expect(f).not.toHaveBeenCalled();
  await act(async()=>{await vi.advanceTimersByTimeAsync(5000);}); expect(f).toHaveBeenCalledTimes(1);
  expect(el.querySelector('a')?.href).toBe(url);
  act(()=>el.querySelector('button')!.click()); expect(el.querySelector('a')).toBeNull();
  act(()=>root.render(null)); render(); await act(async()=>{await vi.advanceTimersByTimeAsync(5000);});
  expect(f).toHaveBeenCalledTimes(1); expect(el.querySelector('a')).toBeNull();
});

it('a background failure stays silent, does not submit feedback, and never blocks manual retry', async () => {
  vi.useFakeTimers();
  const f=vi.fn(async (_url:string)=>Response.json({error:'version_unavailable'}, {status:503})); vi.stubGlobal('fetch', f);
  act(()=>root.render(<UpdateHint active apiBase="" token="member1" />));
  await act(async()=>{await vi.advanceTimersByTimeAsync(5000);});
  expect(f.mock.calls.map(([url])=>url)).toEqual([UPDATE_API]); expect(el.textContent).toBe('');
  act(()=>root.render(null)); act(()=>root.render(<UpdateHint active apiBase="" token="member1" />));
  await act(async()=>{await vi.advanceTimersByTimeAsync(5000);}); expect(f).toHaveBeenCalledTimes(1);
  act(()=>root.render(<VersionSettings apiBase="" token="member1" memberId="m1" />));
  f.mockResolvedValueOnce(Response.json(entry)); await act(async()=>{el.querySelector('button')!.click();});
  expect(f).toHaveBeenCalledTimes(2); expect(el.querySelector('a')?.href).toBe(url);
});

// Literal event contract so the regression tests can also run against the old component.
const UPDATE_NETWORK_ONLINE = 'qidong:update-network-online';
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const renderHint = (active = true) => act(() => root.render(<UpdateHint active={active} apiBase="" token="member1" />));
const networkEvent = (name = 'online') => act(() => { window.dispatchEvent(new Event(name)); });
const visibilityEvent = () => act(() => { document.dispatchEvent(new Event('visibilitychange')); });

it.each(['online', UPDATE_NETWORK_ONLINE])('rechecks on %s after offline startup without remounting', async (event) => {
  vi.useFakeTimers();
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const f = vi.fn(async () => Response.json(entry)); vi.stubGlobal('fetch', f);
  renderHint(); await advance(5000); expect(f).not.toHaveBeenCalled();
  online.mockReturnValue(true); networkEvent(event); networkEvent(event);
  await advance(4499); expect(f).not.toHaveBeenCalled();
  await advance(1); expect(f).toHaveBeenCalledTimes(1);
  expect(el.querySelector('a')?.href).toBe(url);
});

it('does not lose the retry when connectivity drops during the initial delay', async () => {
  vi.useFakeTimers();
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  const f = vi.fn(async () => Response.json(entry)); vi.stubGlobal('fetch', f);
  renderHint(); await advance(2000);
  online.mockReturnValue(false); networkEvent('offline'); await advance(5000);
  expect(f).not.toHaveBeenCalled();
  online.mockReturnValue(true); networkEvent(UPDATE_NETWORK_ONLINE);
  await advance(4500); expect(f).toHaveBeenCalledTimes(1);
});

it('retries a failed check at 30 minutes on the same mounted home, never early on reconnect', async () => {
  vi.useFakeTimers();
  const f = vi.fn(async (_url: string) => Response.json(entry));
  f.mockResolvedValueOnce(Response.json({error:'version_unavailable'}, {status:503}));
  vi.stubGlobal('fetch', f);
  renderHint(); await advance(4500); expect(f).toHaveBeenCalledTimes(1); expect(el.textContent).toBe('');
  networkEvent(); networkEvent(UPDATE_NETWORK_ONLINE); visibilityEvent();
  await advance(UPDATE_RETRY - 1); expect(f).toHaveBeenCalledTimes(1);
  await advance(1); expect(f.mock.calls.map(([path]) => path)).toEqual([UPDATE_API, UPDATE_API]);
  expect(el.querySelector('a')?.href).toBe(url);
});

it.each([entry, {available:false}])('checks again after 12 hours for cached success %j without remounting', async (response) => {
  vi.useFakeTimers();
  const f = vi.fn(async () => Response.json(entry)); f.mockResolvedValueOnce(Response.json(response));
  vi.stubGlobal('fetch', f);
  renderHint(); await advance(4500); expect(f).toHaveBeenCalledTimes(1);
  networkEvent(); networkEvent(UPDATE_NETWORK_ONLINE); visibilityEvent();
  await advance(UPDATE_THROTTLE - 1); expect(f).toHaveBeenCalledTimes(1);
  await advance(1); expect(f).toHaveBeenCalledTimes(2);
});

it.each([
  {name:'failure', cache:{}, ttl:UPDATE_RETRY},
  {name:'success', cache:{data:entry}, ttl:UPDATE_THROTTLE},
])('arms the existing $name cache deadline on mount', async ({cache, ttl}) => {
  vi.useFakeTimers();
  const f = vi.fn(async () => Response.json(entry)); vi.stubGlobal('fetch', f);
  localStorage.setItem('qidong.updateHint.v1..' + appVersion, JSON.stringify({at:Date.now() - ttl + 60000, ...cache}));
  renderHint(); await advance(59999); expect(f).not.toHaveBeenCalled();
  await advance(1); expect(f).toHaveBeenCalledTimes(1);
});

it('waits silently when a cooldown expires offline or hidden, then resumes once eligible', async () => {
  vi.useFakeTimers();
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  const f = vi.fn(async () => Response.json(entry)); vi.stubGlobal('fetch', f);
  renderHint(); await advance(4500); expect(f).toHaveBeenCalledTimes(1);
  online.mockReturnValue(false); networkEvent('offline');
  visibility.mockReturnValue('hidden'); visibilityEvent();
  await advance(UPDATE_THROTTLE + 5000); expect(f).toHaveBeenCalledTimes(1);
  online.mockReturnValue(true); networkEvent(); await advance(5000); expect(f).toHaveBeenCalledTimes(1);
  visibility.mockReturnValue('visible'); visibilityEvent(); networkEvent(UPDATE_NETWORK_ONLINE);
  await advance(4500); expect(f).toHaveBeenCalledTimes(2);
});

it('coalesces events during a pending request and aborts it on deactivation', async () => {
  vi.useFakeTimers();
  let resolve!: (response: Response) => void;
  const f = vi.fn((_url: string, _init: RequestInit) => new Promise<Response>(r => { resolve = r; }));
  vi.stubGlobal('fetch', f);
  renderHint(); await advance(4500); expect(f).toHaveBeenCalledTimes(1);
  networkEvent(); networkEvent(UPDATE_NETWORK_ONLINE); visibilityEvent();
  await advance(4500); expect(f).toHaveBeenCalledTimes(1);
  renderHint(false);
  expect(f.mock.calls[0][1].signal?.aborted).toBe(true);
  await act(async () => { resolve(Response.json(entry)); });
  networkEvent(); networkEvent(UPDATE_NETWORK_ONLINE); visibilityEvent();
  await advance(UPDATE_THROTTLE + 4500); expect(f).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem('qidong.updateHint.v1..' + appVersion)).toBeNull();
  expect(el.querySelector('a')).toBeNull();
});

it('cleans up the scheduled cooldown and event listeners on leaving home', async () => {
  vi.useFakeTimers();
  const f = vi.fn(async () => Response.json(entry)); vi.stubGlobal('fetch', f);
  renderHint(); await advance(4500); expect(f).toHaveBeenCalledTimes(1);
  act(() => root.render(null));
  networkEvent(); networkEvent(UPDATE_NETWORK_ONLINE); visibilityEvent();
  await advance(UPDATE_THROTTLE + 4500); expect(f).toHaveBeenCalledTimes(1);
});

it('keeps a dismissed release hidden at the next automatic check but shows a newer version', async () => {
  vi.useFakeTimers();
  const newer = {available:true, version:'1.0.1', versionCode:1000001, url:url.replace('1.0.0','1.0.1')};
  const f = vi.fn(async () => Response.json(entry)); vi.stubGlobal('fetch', f);
  renderHint(); await advance(4500); expect(el.querySelector('a')?.href).toBe(url);
  act(() => el.querySelector('button')!.click());
  await advance(UPDATE_THROTTLE); expect(f).toHaveBeenCalledTimes(2); expect(el.querySelector('a')).toBeNull();
  f.mockResolvedValueOnce(Response.json(newer));
  await advance(UPDATE_THROTTLE); expect(f).toHaveBeenCalledTimes(3); expect(el.querySelector('a')?.href).toBe(newer.url);
});
