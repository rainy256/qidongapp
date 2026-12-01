// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { Snapshot } from '../types';

const native = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), clear: vi.fn() }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true }, registerPlugin: () => native,
}));
vi.mock('@capacitor/app', () => ({ App: {
  addListener: async () => ({ remove: async () => {} }),
  getLaunchUrl: async () => undefined,
} }));
vi.mock('@capacitor/network', () => ({ Network: { addListener: async () => ({ remove: async () => {} }) } }));

// Use the JSX rendered by the real APK entry, not a substitute for the account/session UI.
const entry = vi.hoisted(() => ({ app: null as ReactNode }));
vi.mock('react-dom/client', async importOriginal => {
  const actual = await importOriginal<typeof import('react-dom/client')>();
  return { ...actual, createRoot: (...args: Parameters<typeof actual.createRoot>) =>
    (args[0] as Element | null)?.id === 'root'
      ? { render: (node: ReactNode) => { entry.app = node; } }
      : actual.createRoot(...args) };
});

const initialToken = 'a'.repeat(64);
const rotatedToken = 'b'.repeat(64);
const nextToken = 'c'.repeat(64);
const firstPassword = 'fixture-original-password';
const newPassword = 'fixture-updated-password';
const memberNames = { m1: '测试成员甲', m2: '测试成员乙', m3: '测试成员丙' };
const members = Object.entries(memberNames).map(([id, nickname]) => ({
  id, nickname, last_seen: null, schedule: [], schedule_revision: 0, availability_revision: 0,
}));
type Member = keyof typeof memberNames;
type Action = 'revoke' | 'password';
type Request = { path: string; token: string | null; body: unknown };
type Latch = { promise: Promise<void>; release: () => void };

let host: HTMLDivElement;
let root: Root;
let persisted: string | null;
let tokens: Map<string, Member>;
let passwords: Record<'m1' | 'm2', string>;
let requests: Request[];
let commits: (string | null)[];
let held: Latch[];
let accountReceipt: Latch | undefined;
let nativeClear: Latch | undefined;
let nativeRotation: Latch | undefined;

function hold(): Latch {
  let release!: () => void;
  const promise = new Promise<void>(resolve => { release = resolve; });
  const latch = { promise, release };
  held.push(latch);
  return latch;
}

const unauthorized = () => Response.json({ error: 'unauthorized' }, { status: 401 });
const sessionId = (token: string) => `fixture-device-${token[0]}`;

function installFixture() {
  vi.stubGlobal('fetch', async (raw: string, init: RequestInit) => {
    const path = new URL(raw).pathname.replace(/^\/app-api\//, '/api/');
    const token = new Headers(init.headers).get('Authorization')?.replace(/^Bearer /, '') ?? null;
    const body = init.body === undefined ? undefined : JSON.parse(String(init.body));
    requests.push({ path, token, body });

    if (path === '/api/login') {
      expect(token).toBeNull();
      expect(init.method).toBe('POST');
      const member = body.memberId as 'm1' | 'm2';
      if (body.password !== passwords[member]) {
        return Response.json({ error: 'invalid_login' }, { status: 401 });
      }
      tokens.set(nextToken, member);
      return Response.json({ token: nextToken });
    }

    const member = token && tokens.get(token);
    if (!member || !token) return unauthorized();

    switch (path) {
      case '/api/state':
        return Response.json({
          now: Date.now(), me: { id: member, nickname: memberNames[member] }, members,
          invites: [], messages: [], reservations: [], reservationMessages: [], nudges: [],
        } satisfies Snapshot);
      case '/api/account':
        return Response.json({
          passwordConfigured: true,
          currentSession: sessionId(token),
          sessions: [{ id: sessionId(token), kind: 'android', created_at: Date.now(), expires_at: null }],
        });
      case '/api/push':
        return Response.json({ bound: false, keyConfigured: true, quietStart: null, quietEnd: null, test: null });
      case '/api/account/revoke':
      case '/api/account/password': {
        expect(init.method).toBe('POST');
        if (path.endsWith('/revoke')) {
          expect(body).toEqual({ id: sessionId(token) });
        } else {
          expect(member).toBe('m1');
          expect(body).toEqual({ password: newPassword, currentPassword: firstPassword });
          passwords.m1 = newPassword;
          tokens.set(rotatedToken, member);
        }
        // The server action has already happened; only the successful reply is late.
        tokens.delete(token);
        if (accountReceipt) await accountReceipt.promise;
        return Response.json(path.endsWith('/revoke') ? { ok: true } : { token: rotatedToken });
      }
      default: throw new Error('Unexpected offline fixture route: ' + path);
    }
  });
}

beforeAll(async () => {
  const placeholder = document.createElement('div');
  placeholder.id = 'root';
  document.body.append(placeholder);
  try { await import('../main'); } finally { placeholder.remove(); }
  expect(entry.app).toBeTruthy();
});

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('scrollTo', vi.fn());
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
  held = [];
  accountReceipt = nativeClear = nativeRotation = undefined;
  requests = [];
  commits = [];
  tokens = new Map([[initialToken, 'm1']]);
  passwords = { m1: firstPassword, m2: 'fixture-second-password' };
  persisted = initialToken;
  vi.resetAllMocks();
  native.get.mockImplementation(async () => (persisted ? { token: persisted } : {}));
  native.set.mockImplementation(async ({ token }: { token: string }) => {
    if (token === rotatedToken && nativeRotation) await nativeRotation.promise;
    persisted = token;
    commits.push(token);
  });
  native.clear.mockImplementation(async () => {
    if (nativeClear) await nativeClear.promise;
    persisted = null;
    commits.push(null);
  });
  installFixture();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
    for (const latch of held) latch.release();
  });
  host.remove();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function button(label: string, inElement: ParentNode = host) {
  const result = [...inElement.querySelectorAll('button')].find(b =>
    b.textContent?.trim() === label || b.getAttribute('aria-label') === label);
  if (!result) throw new Error('Missing button: ' + label);
  return result;
}
async function click(label: string, inElement: ParentNode = host) {
  const target = button(label, inElement);
  expect(target.disabled).toBe(false);
  await act(async () => { target.click(); });
}
async function input(id: string, value: string) {
  const element = host.querySelector<HTMLInputElement>('#' + id);
  if (!element) throw new Error('Missing field: ' + id);
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const header = () => host.querySelector('.headerPill')?.textContent;
function expectMember(member: Member) {
  expect(host.querySelector('#activation-code')).toBeNull();
  expect(header()).toBe(`固定三人 · ${memberNames[member]}`);
}
const persistCalls = () => native.set.mock.calls.map(([input]) => input.token);
const lastStateToken = () => requests.filter(r => r.path === '/api/state').at(-1)?.token;

async function openAccount() {
  await act(async () => root.render(entry.app));
  expectMember('m1');
  await click('我的');
}
async function startAccountAction(action: Action, token = initialToken) {
  if (action === 'password') {
    const summary = [...host.querySelectorAll('summary')].find(s => s.textContent?.trim() === '修改个人口令')!;
    expect(summary).toBeTruthy();
    await act(async () => { summary.click(); });
    await input('account-current-password', firstPassword);
    await input('account-new-password', newPassword);
    await input('account-confirm-password', newPassword);
    await click('保存长期口令');
    await click('确认修改', host.querySelector('dialog[open]')!);
  } else {
    await click('退出登录');
    await click('确认退出', host.querySelector('dialog[open]')!);
  }
  expect(requests.filter(r => r.path === '/api/account/' + action).at(-1)?.token).toBe(token);
  expect(tokens.has(token)).toBe(false);
}
async function invalidateFromRefresh() {
  await click('刷新数据');
  expect(host.querySelector('#activation-code')).not.toBeNull();
  expect(host.textContent).toContain('登录状态已失效');
}
async function signIn(member: 'm1' | 'm2') {
  await click(member === 'm1' ? '成员一' : '成员二');
  await input('activation-code', passwords[member]);
  await click('登录');
  expect(requests.filter(r => r.path === '/api/login').map(r => r.body)).toEqual([
    { memberId: member, password: passwords[member] },
  ]);
}
async function release(latch: Latch) {
  await act(async () => { latch.release(); });
}

it.each([
  ['revoke', 'm2'], ['password', 'm2'], ['revoke', 'm1'], ['password', 'm1'],
] as const)('旧账号 %s 回执不改变 401 后重新登录的 %s', async (action, member) => {
  accountReceipt = hold();
  await openAccount();
  await startAccountAction(action);
  expect(persistCalls()).toEqual([]);
  expect(native.clear).not.toHaveBeenCalled();

  await invalidateFromRefresh();
  await signIn(member);
  expectMember(member);
  expect(persisted).toBe(nextToken);

  await release(accountReceipt);
  expectMember(member);
  expect(persistCalls()).toEqual([nextToken]);
  expect(native.clear).toHaveBeenCalledTimes(1); // Just the original 401 eviction.
  expect(commits).toEqual([null, nextToken]);

  await click('刷新数据');
  expect(lastStateToken()).toBe(nextToken);
  expectMember(member);
});

it('401 的原生清除尚未完成时，新登录不会先写入并被迟到的清除抹掉', async () => {
  nativeClear = hold();
  await openAccount();
  tokens.delete(initialToken);
  await invalidateFromRefresh();
  expect(native.clear).toHaveBeenCalledTimes(1);

  await signIn('m2');
  expect(persistCalls()).toEqual([]);
  expect(commits).toEqual([]);

  await release(nativeClear);
  expectMember('m2');
  expect(persisted).toBe(nextToken);
  expect(commits).toEqual([null, nextToken]);
  expect(lastStateToken()).toBe(nextToken);
});

it('旧口令回执已启动原生写入时，401 和新登录仍按顺序持久化，不恢复旧身份', async () => {
  nativeRotation = hold();
  await openAccount();
  await startAccountAction('password');
  expect(persistCalls()).toEqual([rotatedToken]);
  expect(commits).toEqual([]);

  await invalidateFromRefresh();
  await signIn('m2');
  expect(persistCalls()).toEqual([rotatedToken]);
  expect(native.clear).not.toHaveBeenCalled();
  expect(commits).toEqual([]);

  await release(nativeRotation);
  expectMember('m2');
  expect(persisted).toBe(nextToken);
  expect(commits).toEqual([rotatedToken, null, nextToken]);
  expect(lastStateToken()).toBe(nextToken);
  expect(requests.some(r => r.path === '/api/state' && r.token === rotatedToken)).toBe(false);
});

it('会话失效时一次本机清除失败，不阻塞之后的新会话持久化', async () => {
  await openAccount();
  tokens.delete(initialToken);
  native.clear.mockRejectedValueOnce(new Error('fixture transient clear failure'));
  await invalidateFromRefresh();
  expect(persisted).toBe(initialToken);

  await signIn('m2');
  expectMember('m2');
  expect(persisted).toBe(nextToken);
  expect(commits).toEqual([nextToken]);
  expect(lastStateToken()).toBe(nextToken);
});

it('同一会话中的正常换口令和随后退出仍生效', async () => {
  await openAccount();
  await startAccountAction('password');
  expectMember('m1');
  expect(persisted).toBe(rotatedToken);
  expect(lastStateToken()).toBe(rotatedToken);
  expect(host.textContent).toContain('个人口令已保存');

  await startAccountAction('revoke', rotatedToken);
  expect(host.querySelector('#activation-code')).not.toBeNull();
  expect(persisted).toBeNull();
  expect(commits).toEqual([rotatedToken, null]);
  expect(native.clear).toHaveBeenCalledTimes(1);
  expect(requests.some(r => r.path === '/api/login')).toBe(false);
});

it('只切页而没换会话时，正常旧页面请求的回执仍能注销当前设备', async () => {
  accountReceipt = hold();
  await openAccount();
  await startAccountAction('revoke');
  await click('首页');
  expectMember('m1');

  await release(accountReceipt);
  expect(host.querySelector('#activation-code')).not.toBeNull();
  expect(persisted).toBeNull();
  expect(commits).toEqual([null]);
});
