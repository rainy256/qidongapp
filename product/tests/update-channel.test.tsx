// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { UpdateHint } from '../components/UpdateHint';
import { VersionSettings } from '../features';
import { codeOf, UPDATE_API, validatedRelease } from '../update-channel';

const url = 'https://updates.apexdaishi.xyz/releases/v1.0.0/qidongapp.apk';
const gh = 'https://github.com/rainy256/qidongapp/releases/download/v1.0.0/qidongapp.apk';
const entry = {available:true, version:'1.0.0', versionCode:1000000, url};
let el: HTMLDivElement; let root: ReturnType<typeof createRoot>;
beforeEach(() => { Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true}); localStorage.clear(); el=document.createElement('div'); document.body.append(el); root=createRoot(el); });
afterEach(() => { act(()=>root.unmount()); el.remove(); localStorage.clear(); vi.unstubAllGlobals(); vi.useRealTimers(); });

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
