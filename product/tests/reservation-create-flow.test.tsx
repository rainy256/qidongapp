// @vitest-environment jsdom
import { createHash, webcrypto } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { URL as NodeURL } from 'node:url';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import gateway from '../worker/api-entry.mjs';
import worker from '../worker/index.mjs';

const capture = vi.hoisted(() => ({ app: null as ReactNode }));
const native = vi.hoisted(() => ({ get: vi.fn(), clear: vi.fn(), set: vi.fn() }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true }, registerPlugin: () => native }));
vi.mock('@capacitor/app', () => ({ App: {
  addListener: async () => ({ remove: async () => {} }),
  getLaunchUrl: async () => undefined,
} }));
vi.mock('@capacitor/network', () => ({ Network: { addListener: async () => ({ remove: async () => {} }) } }));
vi.mock('react-dom/client', async importOriginal => {
  const actual = await importOriginal<typeof import('react-dom/client')>();
  return { ...actual, createRoot: (...args: Parameters<typeof actual.createRoot>) =>
    (args[0] as Element | null)?.id === 'root'
      ? { render: (node: ReactNode) => { capture.app = node; } }
      : actual.createRoot(...args) };
});

const wall = Date.parse('2026-11-29T20:29:50+08:00');
const slotMs = 1800000;
const original = (wall + 10000) / slotMs;
const tokens = { m1: 'a'.repeat(64), m2: 'b'.repeat(64) };
const secondPassword = 'c'.repeat(64);
const workdir = new NodeURL('../worker/migrations/', import.meta.url);
let host: HTMLDivElement, root: Root, db: DatabaseSync;
let serverNow: number, timerNow: number;
let sends: Array<{ request: { game: string; title: string; from: number; to: number; mutation: string };
  workerCode?: number; code?: number; id?: string }>;
let flushes: Promise<unknown>[];
let override: ('lost-ack' | 'no-write' | 'foreign-receipt' | 'held-ack')[] = [];
let release: (() => void) | null;
const scroll = vi.fn();

beforeAll(async () => {
  const entry = document.createElement('div');
  entry.id = 'root';
  document.body.append(entry);
  await import('../main');
  entry.remove();
});

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('scrollTo', vi.fn());
  Element.prototype.scrollIntoView = scroll;
  scroll.mockClear();
  native.get.mockReset().mockResolvedValue({ token: tokens.m1 });
  native.clear.mockReset().mockResolvedValue(undefined);
  native.set.mockReset().mockResolvedValue(undefined);
  serverNow = wall;
  timerNow = 1000;
  vi.spyOn(Date, 'now').mockImplementation(() => serverNow);
  vi.spyOn(performance, 'now').mockImplementation(() => timerNow);
  sends = [];
  flushes = [];
  override = [];
  release = null;
  db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  for (const name of readdirSync(workdir).filter(n => n.endsWith('.sql')).sort()) {
    db.exec(readFileSync(new NodeURL(name, workdir), 'utf8'));
  }
  for (const [id, token] of Object.entries(tokens)) {
    db.prepare('UPDATE app_members SET token_hash=? WHERE id=?')
      .run(createHash('sha256').update(token).digest('hex'), id);
  }
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  release?.();
  await act(async () => root.unmount());
  await flush();
  host.remove();
  db.close();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function statement(sql: string, params: any[] = []) {
  return {
    sql, params,
    bind: (...values: any[]) => statement(sql, values),
    first: async () => db.prepare(sql).get(...params) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...params) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...params).changes) } }),
  };
}
type Statement = ReturnType<typeof statement>;
function env() {
  return { DB: {
    prepare: statement,
    async batch(statements: Statement[]) {
      db.exec('BEGIN');
      try {
        const out = statements.map(s => ({ results: db.prepare(s.sql).all(...s.params) }));
        db.exec('COMMIT');
        return out;
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  } };
}
const ctx = { waitUntil(p: Promise<unknown>) { flushes.push(p); } };
async function flush() { while (flushes.length) await Promise.all(flushes.splice(0)); }
async function seatTakesSlot() {
  const response = await worker.fetch(new Request('https://fixture.invalid/api/reservations', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + tokens.m2 },
    body: JSON.stringify({ game: 'apex', from: original, to: original + 1, mutation: webcrypto.randomUUID() }),
  }), env(), ctx);
  expect(response.status).toBe(201);
  await flush();
  return (await response.json()).reservation;
}
const rows = () => db.prepare('SELECT id, creator, from_slot, to_slot, mutation FROM app_reservations ORDER BY from_slot').all();
const eventCount = () => db.prepare('SELECT count(*) AS n FROM app_reservation_events').get()?.n;
const form = () => host.querySelector<HTMLFormElement>('#reservation-form')!;
const from = () => form().querySelector<HTMLSelectElement>('.twoColGrid select')!;
const duration = () => form().querySelectorAll<HTMLSelectElement>('.twoColGrid select')[1];
const submit = () => form().querySelector<HTMLButtonElement>('[type=submit]')!;
function button(text: string, inElement: ParentNode = host) {
  return [...inElement.querySelectorAll('button')].find(b =>
    b.textContent?.trim() === text || b.getAttribute('aria-label') === text);
}
async function click(text: string, inElement: ParentNode = host) {
  const target = button(text, inElement);
  expect(target).toBeDefined();
  await act(async () => { target!.click(); });
}
async function set(field: HTMLSelectElement, value: string) {
  await act(async () => {
    expect([...field.options].some(option => option.value === value)).toBe(true);
    field.value = value;
    field.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
async function forceSubmit() {
  await act(async () => { form().dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
}
async function waitFor(check: () => void) {
  let lastError: unknown;
  for (let i = 0; i < 100; i++) {
    await act(async () => { await new Promise(done => setTimeout(done, 10)); });
    try { check(); return; } catch (error) { lastError = error; }
  }
  throw lastError;
}
async function open() {
  vi.stubGlobal('fetch', async (raw: string, init: RequestInit) => {
    const p = new URL(raw).pathname;
    if (!['/app-api/reservations', '/app-api/state', '/app-api/login'].includes(p)) throw Error('Unexpected local route: ' + p);
    let index: number | undefined;
    let mode: typeof override[number] | undefined;
    if (p === '/app-api/reservations') {
      expect(init.method).toBe('POST');
      index = sends.length;
      sends.push({ request: JSON.parse(String(init.body)) });
      mode = override[index];
    }
    const { signal: _signal, ...requestInit } = init;
    const result = await gateway.fetch(new Request(raw, requestInit), { APP: {
      async fetch(req: Request) {
        if (mode === 'no-write') throw new TypeError('fixture outage before the Worker');
        if (mode === 'foreign-receipt') {
          const reservation = db.prepare("SELECT * FROM app_reservations WHERE creator='m2'").get();
          return Response.json({ reservation });
        }
        const response = await worker.fetch(req, env(), ctx);
        if (index !== undefined) {
          sends[index].workerCode = response.status;
          const data = await response.clone().json();
          sends[index].id = data.reservation?.id;
        }
        if (mode === 'lost-ack') throw new TypeError('fixture lost successful create response');
        if (mode === 'held-ack') await new Promise<void>(done => { release = done; });
        return response;
      },
    } });
    if (index !== undefined) sends[index].code = result.status;
    return result;
  });
  await act(async () => root.render(capture.app));
  await waitFor(() => expect(button('我现在可喊')).toBeDefined());
  await click('日程');
  await waitFor(() => expect(form()).not.toBeNull());
  expect(from().value).toBe(String(original));
  expect(form().textContent).toContain('默认从下一个半小时开始');
  await set(duration(), '1');
}

it('原时段仍可预约时，只有主动重试才用相同编号确认实际旧记录', async () => {
  override = ['lost-ack'];
  await open();
  await click('发起预约', form());
  await waitFor(() => {
    expect(sends[0]).toMatchObject({ workerCode: 201, code: 503 });
    expect(form().textContent).toContain('尚未收到原预约回执');
    expect(button('重试原预约', form())?.disabled).toBe(false);
  });
  expect(submit().disabled).toBe(true);
  expect(rows()).toHaveLength(1);
  await forceSubmit();
  expect(sends).toHaveLength(1);
  await click('重试原预约', form());
  await waitFor(() => {
    expect(sends).toHaveLength(2);
    expect(sends[1]).toMatchObject({ request: sends[0].request, code: 200, workerCode: 200, id: sends[0].id });
    expect(form().textContent).toContain('已发起预约，待队友确认');
  });
  expect(rows()).toHaveLength(1);
  expect(eventCount()).toBe(2);
  expect(form().textContent).toContain('已发起预约，待队友确认');
  expect(form().querySelector('[role=alert]')).toBeNull();
  expect(submit().disabled).toBe(true);
  expect(scroll).not.toHaveBeenCalled();
  await click('查看预约', form());
  expect(document.activeElement?.id).toBe('reservation-' + sends[0].id);
});

it.each(['lost-ack', 'no-write'] as const)('跨半点仍保留原请求，只有另选时间并明确提交才创建（%s）', async mode => {
  override = [mode];
  await open();
  await click('发起预约', form());
  await waitFor(() => expect(form().textContent).toContain('尚未收到原预约回执'));
  const existing = mode === 'lost-ack' ? 1 : 0;
  expect(rows()).toHaveLength(existing);
  expect(sends[0].request.from).toBe(original);
  serverNow += 11000; timerNow += 11000;
  await click('刷新数据');
  await waitFor(() => expect(form().textContent).toContain('原开始时间已到，不能重试创建'));
  expect(from().value).toBe(String(original));
  expect(duration().value).toBe('1');
  expect(button('重试原预约', form())).toBeUndefined();
  expect(submit().disabled).toBe(true);
  expect(form().textContent).not.toContain('已发起预约');
  await forceSubmit();
  await click('消息');
  await click('日程');
  await waitFor(() => expect(form()).not.toBeNull());
  expect(from().value).toBe(String(original));
  expect(form().textContent).toContain('结果未知');
  expect(submit().disabled).toBe(true);
  expect(sends).toHaveLength(1);
  await click('核对后另选时间', form());
  expect(submit().textContent).toBe('发起新预约');
  expect(submit().disabled).toBe(true);
  expect(sends).toHaveLength(1);
  await set(from(), String(original + 1));
  expect(sends).toHaveLength(1);
  expect(submit().disabled).toBe(false);
  await click('发起新预约', form());
  await waitFor(() => {
    expect(sends).toHaveLength(2);
    expect(sends[1].code).toBe(201);
    expect(form().textContent).toContain('已发起预约，待队友确认');
  });
  expect(sends[1].request.from).toBe(original + 1);
  expect(sends[1].request.mutation).not.toBe(sends[0].request.mutation);
  expect(sends[1].workerCode).toBe(201);
  expect(rows()).toHaveLength(existing + 1);
  expect(eventCount()).toBe((existing + 1) * 2);
});

it('在本机还以为可重试时，服务端时间拒绝也不会推断原提交失败或再重试', async () => {
  override = ['lost-ack'];
  await open();
  await click('发起预约', form());
  await waitFor(() => expect(button('重试原预约', form())?.disabled).toBe(false));
  serverNow += 11000; // The client has not read the new clock yet.
  await click('重试原预约', form());
  await waitFor(() => {
    expect(sends[1]).toMatchObject({ request: sends[0].request, workerCode: 400, code: 400 });
    expect(form().textContent).toContain('结果未知');
    expect(button('重试原预约', form())).toBeUndefined();
  });
  expect(rows()).toHaveLength(1);
  expect(eventCount()).toBe(2);
  await forceSubmit();
  expect(sends).toHaveLength(2);
});

it('正常成功显示本次回执而不是自身冲突，查看才聚焦；已有冲突仍然禁用', async () => {
  await open();
  await click('发起预约', form());
  await waitFor(() => {
    expect(sends[0]).toMatchObject({ workerCode: 201, code: 201 });
    expect(form().textContent).toContain('已发起预约，待队友确认');
  });
  expect(form().querySelector('[role=alert]')).toBeNull();
  expect(submit().disabled).toBe(true);
  expect(scroll).not.toHaveBeenCalled();
  await click('查看预约', form());
  expect(document.activeElement?.id).toBe('reservation-' + sends[0].id);
  expect(scroll).toHaveBeenCalledTimes(1);
  expect(rows()).toHaveLength(1);
  expect(eventCount()).toBe(2);
});

it('晚到的新建回执只针对其预约，不重置等待时已明确选过的新草稿', async () => {
  override = ['held-ack'];
  await open();
  await click('发起预约', form());
  await waitFor(() => expect(release).not.toBeNull());
  await set(from(), String(original + 2));
  await set(duration(), '3');
  const game = form().querySelector<HTMLSelectElement>('#res-game-select')!;
  await set(game, 'gta');
  await act(async () => { release!(); });
  await waitFor(() => expect(form().textContent).toContain('已发起预约，待队友确认'));
  expect(form().textContent).toContain('Apex');
  expect(from().value).toBe(String(original + 2));
  expect(duration().value).toBe('3');
  expect(game.value).toBe('gta');
  expect(submit().disabled).toBe(false);
  expect(scroll).not.toHaveBeenCalled();
  expect(sends).toHaveLength(1);
  expect(rows()).toHaveLength(1);
});

it.each(['conflict', 'foreign-receipt'])('同名同时间并非我的成功回执（%s）', async mode => {
  if (mode === 'foreign-receipt') override = ['foreign-receipt'];
  await open(); // Let another member take the slot after this view accepted its earlier state.
  const peer = await seatTakesSlot();
  await click('发起预约', form());
  await waitFor(() => expect(form().querySelector('[role=alert]')?.textContent).toContain('这个时间已有预约'));
  expect(form().textContent).not.toContain('已发起预约');
  expect(form().textContent.includes('结果未知')).toBe(mode === 'foreign-receipt');
  expect(sends[0].code).toBe(mode === 'foreign-receipt' ? 200 : 409);
  expect(button('查看预约', form())).toBeUndefined();
  expect(submit().disabled).toBe(true);
  await click('查看该预约', form());
  expect(document.activeElement?.id).toBe('reservation-' + peer.id);
  expect(rows().map(r => r.creator)).toEqual(['m2']);
});

it('切换到另一成员后，旧会话迟到的新建回执不会成为本人的成功提示或重试入口', async () => {
  override = ['held-ack'];
  await open();
  await click('发起预约', form());
  await waitFor(() => expect(release).not.toBeNull());
  expect(rows()).toHaveLength(1);
  db.prepare("UPDATE app_members SET token_hash=NULL WHERE id='m1'").run();
  db.prepare("UPDATE app_members SET activation_hash=? WHERE id='m2'").run(createHash('sha256').update(secondPassword).digest('hex'));
  await click('刷新数据');
  await waitFor(() => expect(host.querySelector('#activation-code')).not.toBeNull());
  await click('成员二');
  const field = host.querySelector<HTMLInputElement>('#activation-code')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, secondPassword);
    field.dispatchEvent(new Event('input', { bubbles:true }));
  });
  await click('登录');
  await waitFor(() => {
    expect(host.querySelector('#activation-code')).toBeNull();
    expect(form() || button('我现在可喊')).toBeTruthy();
    expect(native.set).toHaveBeenCalledExactlyOnceWith({ token: expect.any(String) });
  });
  await click('日程');
  expect(form().textContent).not.toContain('正在提交预约');
  expect(form().textContent).not.toContain('已发起预约');
  await act(async () => { release!(); });
  await waitFor(() => expect(sends[0].code).toBe(201));
  expect(form().textContent).not.toContain('已发起预约');
  expect(button('重试原预约', form())).toBeUndefined();
  expect(button('核对后另选时间', form())).toBeUndefined();
  expect(sends).toHaveLength(1);
  expect(rows().map(r => r.creator)).toEqual(['m1']);
});
