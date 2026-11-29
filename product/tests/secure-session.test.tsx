// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SecureSessionStartup } from '../components/SecureSessionStartup';

const native = vi.hoisted(() => ({
  get: vi.fn<() => Promise<{token?: string}>>(),
  set: vi.fn<(input: {token: string}) => Promise<void>>(),
  resetLocal: vi.fn<(input: {confirmed: true}) => Promise<void>>(),
  clear: vi.fn(),
}));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true }, registerPlugin: () => native }));
vi.mock('@capacitor/app', () => ({ App: {
  addListener: async () => ({ remove: async () => {} }),
  getLaunchUrl: async () => undefined,
} }));
vi.mock('@capacitor/network', () => ({ Network: { addListener: async () => ({ remove: async () => {} }) } }));

// Capture the real APK entry element without mounting a second React root in jsdom.
const entry = vi.hoisted(() => ({ app: null as ReactNode }));
vi.mock('react-dom/client', async importOriginal => {
  const actual = await importOriginal<typeof import('react-dom/client')>();
  return { ...actual, createRoot: (...args: Parameters<typeof actual.createRoot>) =>
    (args[0] as Element | null)?.id === 'root'
      ? { render: (node: ReactNode) => { entry.app = node; } }
      : actual.createRoot(...args) };
});

let host: HTMLDivElement;
let root: Root;
function button(label: string) {
  const match = [...host.querySelectorAll('button')].find(b => b.textContent === label);
  if (!match) throw new Error('Missing button: ' + label);
  return match;
}
async function click(label: string) { await act(async () => { button(label).click(); }); }
async function render(node: ReactNode) { await act(async () => { root.render(node); }); }
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => { resolve = r; });
  return { promise, resolve };
}
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.resetAllMocks();
  vi.stubGlobal('scrollTo', vi.fn());
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () {
    if (!this.open) return;
    this.open = false; this.dispatchEvent(new Event('close'));
  };
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
  vi.unstubAllGlobals();
});

it('短暂失败只读不清，解锁后重试可取回原会话', async () => {
  const ready = vi.fn();
  native.get.mockRejectedValueOnce(Error('locked')).mockResolvedValue({token: 'a'.repeat(64)});
  await render(<SecureSessionStartup storage={native} onReady={ready}/>);
  expect(host.textContent).not.toContain('清除本机登录并重新登录');
  expect(ready).not.toHaveBeenCalled();
  await click('重新读取');
  expect(native.get).toHaveBeenCalledTimes(2);
  expect(ready).toHaveBeenCalledWith('a'.repeat(64));
  expect(native.clear).not.toHaveBeenCalled();
  expect(native.resetLocal).not.toHaveBeenCalled();
});

it('二次读取失败仍须主动确认；取消保留，清除失败留在恢复页；重复点确认只发起一次', async () => {
  const ready = vi.fn();
  native.get.mockRejectedValue(Error('bad ciphertext'));
  await render(<SecureSessionStartup storage={native} onReady={ready}/>);
  await click('重新读取');
  await click('清除本机登录并重新登录');
  expect(host.querySelector('dialog[open]')).toBeTruthy();
  await click('取消，保留登录');
  expect(host.querySelector('dialog[open]')).toBeNull();
  expect(native.resetLocal).not.toHaveBeenCalled();
  expect(ready).not.toHaveBeenCalled();

  await click('清除本机登录并重新登录');
  native.resetLocal.mockRejectedValueOnce(Error('keystore unavailable'));
  await click('确认清除本机登录');
  expect(host.textContent).toContain('恢复未完成');
  expect(ready).not.toHaveBeenCalled();

  const work = deferred<void>();
  native.resetLocal.mockReturnValueOnce(work.promise);
  await click('清除本机登录并重新登录');
  await act(async () => {
    const confirm = button('确认清除本机登录');
    confirm.click(); confirm.click();
  });
  expect(native.resetLocal.mock.calls).toEqual([[{confirmed:true}], [{confirmed:true}]]);
  expect(ready).not.toHaveBeenCalled();
  expect(button('处理中…').disabled).toBe(true);
  await act(async () => { work.resolve(); await work.promise; });
  expect(ready).toHaveBeenCalledTimes(1);
  expect(ready).toHaveBeenCalledWith(null);
  expect(native.clear).not.toHaveBeenCalled();
});

it('真实启动入口：本机恢复不联网、不删除其他数据，重新登录写入安全存储，下次可直接进入', async () => {
  const rootPlaceholder = document.createElement('div');
  rootPlaceholder.id = 'root'; document.body.append(rootPlaceholder);
  try { await import('../main'); } finally { rootPlaceholder.remove(); }
  expect(entry.app).toBeTruthy();

  let record: string | null = 'damaged';
  const token = 'b'.repeat(64);
  native.get.mockImplementation(async () => {
    if (record === 'damaged') throw Error('decryption failed');
    return record ? {token:record} : {};
  });
  native.resetLocal.mockImplementation(async () => { record = null; });
  native.set.mockImplementation(async ({token}) => { record = token; });
  localStorage.setItem('keep-feedback', 'pending');
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith('/login')) {
      expect(JSON.parse(String(init.body))).toEqual({memberId:'m1', password:'my-password'});
      return Response.json({token});
    }
    expect(url).toMatch(/\/state$/);
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer ' + token);
    const now = Date.now();
    const members = ['m1','m2','m3'].map(id => ({id, nickname:id, schedule:[], schedule_revision:0, last_seen:null}));
    return Response.json({now, me:{id:'m1', nickname:'m1'}, members, invites:[], messages:[],
      reservations:[], reservationMessages:[], nudges:[]});
  });
  vi.stubGlobal('fetch', fetcher);
  await render(entry.app);
  await click('重新读取');
  await click('清除本机登录并重新登录');
  expect(host.querySelector('#activation-code')).toBeNull();
  await click('确认清除本机登录');
  const password = host.querySelector<HTMLInputElement>('#activation-code')!;
  expect(password).toBeTruthy();
  expect(fetcher).not.toHaveBeenCalled();
  expect(localStorage.getItem('keep-feedback')).toBe('pending');

  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(password, 'my-password');
    password.dispatchEvent(new Event('input', {bubbles:true}));
  });
  await click('登录');
  expect(native.set).toHaveBeenCalledExactlyOnceWith({token});
  expect(host.querySelector('#activation-code')).toBeNull();
  await render(null); // Remount with no in-memory React session.
  await render(entry.app);
  expect(host.querySelector('#activation-code')).toBeNull();
  expect(host.textContent).not.toContain('无法读取本机登录');
  expect(fetcher.mock.calls.filter(([url]) => url.endsWith('/login'))).toHaveLength(1);
  expect(native.get).toHaveBeenCalledTimes(3);
  expect(native.clear).not.toHaveBeenCalled();
  expect(native.resetLocal).toHaveBeenCalledTimes(1);
  expect(Object.values(localStorage)).not.toContain(token);
});
