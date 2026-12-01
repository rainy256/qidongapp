// @vitest-environment jsdom
import { act, Profiler, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WatchScheduleDial } from '../components/WatchScheduleDial';
import { HomeView } from '../components/HomeView';
import { ScheduleEditor } from '../components/ScheduleEditor';
import { PushSettings, ReservationPanel, VersionSettings } from '../features';
import { SuggestionBox } from '../components/SuggestionBox';
import { flushFeedback } from '../feedback';
import { NetworkMeasurement } from '../network-diagnostics';
import { slotToShanghaiParts } from '../../src/original/domain/time';
import type { RoomSnapshot } from '../../src/original/domain/types';
import type { Snapshot, Reservation, WriteFn } from '../types';

const slotMs = 1800000;
const six = Date.parse('2026-11-27T06:00:00+08:00') / slotMs;
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
function render(node: ReactNode) { act(() => root.render(node)); }
function button(text: string) {
  const result = [...host.querySelectorAll('button')].find(b => b.textContent?.includes(text));
  if (!result) throw new Error('Missing button: ' + text);
  return result;
}
function click(text: string) { act(() => button(text).click()); }

it('建议离线排队、重新打开后按原成员补传，收到回执才显示送达', async () => {
  localStorage.clear();
  const connectivity = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const fetcher = vi.fn(async (_url: string, init: RequestInit) =>
    Response.json({id: JSON.parse(String(init.body)).id}, {status:201}));
  vi.stubGlobal('fetch', fetcher);
  const box = (id: string) => <SuggestionBox key={id} apiBase="" token={'token-' + id} member={{id,nickname:id}} />;
  try {
    render(box('m1'));
    expect(button('提交建议').disabled).toBe(true);
    const field = host.querySelector('textarea')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, '  希望支持周末提醒  ');
      field.dispatchEvent(new Event('input', {bubbles:true}));
    });
    click('提交建议');
    const id = host.querySelector('code')!.textContent;
    expect(host.textContent).toContain('待发送');
    expect(fetcher).not.toHaveBeenCalled();
    render(box('m2'));
    expect(host.querySelector('code')).toBeNull();
    connectivity.mockReturnValue(true);
    await flushFeedback('', 'token-m2', 'm2');
    expect(fetcher).not.toHaveBeenCalled();
    render(box('m1'));
    await act(async () => { await flushFeedback('', 'token-m1', 'm1'); });
    expect(host.textContent).toContain('已送达');
    expect(host.querySelector('code')!.textContent).toBe(id);
    expect(JSON.parse(String(fetcher.mock.calls[0][1].body))).toMatchObject({id, memberId:'m1', message:'希望支持周末提醒'});
    await flushFeedback('', 'token-m1', 'm1');
    expect(fetcher).toHaveBeenCalledTimes(1);
  } finally { connectivity.mockRestore(); localStorage.clear(); }
});

it('检查更新记录上游原因和状态，仅失败时上报', async () => {
  localStorage.clear();
  const fetcher = vi.fn(async (url: string, init: RequestInit) => url.endsWith('/feedback')
    ? Response.json({id: JSON.parse(String(init.body)).id})
    : Response.json({error:'version_unavailable', reason:'release_http', upstreamStatus:403}, {status:503}));
  vi.stubGlobal('fetch', fetcher);
  render(<VersionSettings apiBase="" token="fixture" memberId="m3" />);
  await act(async () => button('检查更新').click());
  expect(host.textContent).toContain('检查更新失败');
  expect(host.textContent).toContain('已送达');
  const data = JSON.parse(String(fetcher.mock.calls[1][1].body));
  expect(data).toMatchObject({operation:'check_update', memberId:'m3', httpStatus:503, reason:'release_http', upstreamStatus:403});
  expect(data.id).toBe(host.querySelector('code')!.textContent);
  fetcher.mockResolvedValueOnce(Response.json({available:false}));
  await act(async () => button('检查更新').click());
  expect(host.textContent).toContain('尚无正式签名发布版');
  expect(fetcher).toHaveBeenCalledTimes(3);
  localStorage.clear();
});
function select(field: HTMLSelectElement, value: number) {
  act(() => { field.value = String(value); field.dispatchEvent(new Event('change', { bubbles: true })); });
}

it.each([false, true])('预约显式选择过期后保留原值，手动避开冲突后才提交（改期=%s）', async edit => {
  const old = six + 29; // 20:30 Shanghai
  const existing: Reservation = {id:'mine', creator:'m1', title:'Apex', game:'apex', state:'pending',
    from_slot:old + 10, to_slot:old + 12, r1:1, r2:0, r3:0, revision:4};
  const blocked = {...existing, id:'other', from_slot:old + 1, to_slot:old + 3};
  const write = vi.fn(async () => true);
  const create = vi.fn(async () => {});
  const panel = (now: number) => <ReservationPanel draft={null} onDraftConsumed={() => {}} now={now} me="m1"
    creation={null} onCreate={create} onChooseNewTime={() => {}}
    members={[]} reservations={edit ? [existing, blocked] : [blocked]} notice="" game="apex" custom=""
    candidates={[]} busy={false} write={write}/>;
  render(panel(old * slotMs - 60000));
  if (edit) click('改期');
  const input = host.querySelector<HTMLSelectElement>('#reservation-form .twoColGrid select')!;
  select(input, old);
  render(panel(old * slotMs - 1));
  expect(input.value).toBe(String(old));
  render(panel(old * slotMs));
  expect(input.value).toBe(String(old));
  const submit = host.querySelector<HTMLButtonElement>('#reservation-form [type=submit]')!;
  expect(submit.disabled).toBe(true);
  act(() => submit.click());
  expect(write).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
  click('改选');
  expect(input.value).toBe(String(old + 3));
  await act(async () => submit.click());
  if (edit) {
    expect(create).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledWith('/api/reservations/mine/change',
      {from:old + 3, to:old + 5, revision:4}, true, expect.any(String));
  } else {
    expect(write).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledWith({game:'apex', title:'', from:old + 3, to:old + 5});
  }
});

it('预约默认值随时钟推进，跨六点保留已选值，末日按时长校验', () => {
  const now = (six + 48) * slotMs;
  const panel = (t: number) => <ReservationPanel draft={null} onDraftConsumed={() => {}} now={t} me="m1"
    creation={null} onCreate={async () => {}} onChooseNewTime={() => {}}
    members={[]} reservations={[]} notice="" game="apex" custom="" candidates={[]} busy={false} write={vi.fn()}/>;
  render(panel(now - 60000));
  const input = host.querySelector<HTMLSelectElement>('.twoColGrid select')!;
  expect(input.value).toBe(String(six + 48));
  render(panel(now));
  expect(input.value).toBe(String(six + 49));
  select(input, six + 49);
  render(panel(now + slotMs));
  expect(input.value).toBe(String(six + 49));
  act(() => host.querySelectorAll<HTMLButtonElement>('[aria-label="预约日期"] button')[6].click());
  select(input, six + 48 + 335);
  expect(host.querySelector<HTMLButtonElement>('#reservation-form [type=submit]')!.disabled).toBe(true);
});

const bookedForEdit: Reservation = {
  id: 'booked', creator: 'm1', title: 'Apex', game: 'apex', state: 'pending',
  from_slot: six + 22, to_slot: six + 24, r1: 1, r2: 0, r3: 0, revision: 4,
};
function renderReservations(
  reservations: Reservation[],
  write: WriteFn,
  now = (six + 19) * slotMs,
) {
  render(<ReservationPanel draft={null} onDraftConsumed={() => {}} now={now} me="m1"
    creation={null} onCreate={async () => {}} onChooseNewTime={() => {}}
    members={[]} reservations={reservations} notice="" game="apex" custom=""
    candidates={[]} busy={false} write={write}/>);
}
function reservationForm() {
  const form = host.querySelector<HTMLFormElement>('#reservation-form')!;
  const [from, duration] = form.querySelectorAll<HTMLSelectElement>('.twoColGrid select');
  return {form, from, duration, submit: form.querySelector<HTMLButtonElement>('[type=submit]')!};
}

it('预约起止没变时不提交改期，修改后再恢复也不提交', () => {
  const confirmed: Reservation = {...bookedForEdit, state:'confirmed', r2:1, r3:1};
  const write = vi.fn(async () => true);
  renderReservations([confirmed], write);
  click('改期');
  const {form, duration, submit} = reservationForm();
  expect(submit.disabled).toBe(true);
  expect(form.textContent).toContain('起止时间没有变化');
  select(duration, 3);
  expect(submit.disabled).toBe(false);
  select(duration, 2);
  expect(submit.disabled).toBe(true);
  act(() => form.dispatchEvent(new Event('submit', {bubbles:true, cancelable:true})));
  expect(write).not.toHaveBeenCalled();
});

it('改期冲突后保留起止，明确采纳最新版本才可再次提交', async () => {
  const write = vi.fn(async () => true).mockResolvedValueOnce(false);
  renderReservations([bookedForEdit], write);
  click('改期');
  const {form, from, duration, submit} = reservationForm();
  const wanted = bookedForEdit.from_slot + 4;
  select(from, wanted);
  select(duration, 3);
  await act(async () => submit.click());
  expect(write).toHaveBeenLastCalledWith('/api/reservations/booked/change',
    {revision:4, from:wanted, to:wanted + 3}, true, 'res-edit-booked');

  // A teammate confirmed the previous time while this edit was in progress.
  const latest = {...bookedForEdit, r2:1, revision:5};
  renderReservations([latest], write);
  expect(form.textContent).toContain('预约已有更新');
  expect(form.textContent).toContain('2 人已确认');
  expect(from.value).toBe(String(wanted));
  expect(duration.value).toBe('3');
  expect(submit.disabled).toBe(true);
  act(() => form.dispatchEvent(new Event('submit', {bubbles:true, cancelable:true})));
  expect(write).toHaveBeenCalledTimes(1);
  click('按最新状态继续改期');
  expect(write).toHaveBeenCalledTimes(1);
  expect(from.value).toBe(String(wanted));
  expect(duration.value).toBe('3');
  expect(submit.disabled).toBe(false);
  await act(async () => submit.click());
  expect(write).toHaveBeenLastCalledWith('/api/reservations/booked/change',
    {revision:5, from:wanted, to:wanted + 3}, true, 'res-edit-booked');
});

it('最新预约时间已与草稿相同时，不再次重置确认', () => {
  const write = vi.fn(async () => true);
  renderReservations([bookedForEdit], write);
  click('改期');
  const {form, from, submit} = reservationForm();
  const wanted = bookedForEdit.from_slot + 6;
  select(from, wanted);
  renderReservations([{...bookedForEdit, from_slot:wanted, to_slot:wanted + 2, revision:5}], write);
  expect(submit.disabled).toBe(true);
  click('按最新状态继续改期');
  expect(form.textContent).toContain('起止时间没有变化');
  expect(submit.disabled).toBe(true);
  expect(write).not.toHaveBeenCalled();
});

it.each(['已取消', '已开始', '暂未取得'] as const)('原预约%s时不能提交已选的未来时段', condition => {
  const write = vi.fn(async () => true);
  renderReservations([bookedForEdit], write);
  click('改期');
  const {form, from, submit} = reservationForm();
  const wanted = bookedForEdit.from_slot + 4;
  select(from, wanted);
  if (condition === '已取消') {
    renderReservations([{...bookedForEdit, state:'cancelled', revision:5}], write);
  } else if (condition === '已开始') {
    renderReservations([bookedForEdit], write, bookedForEdit.from_slot * slotMs);
  } else {
    renderReservations([], write);
  }
  expect(form.textContent).toContain(condition);
  expect(form.textContent).not.toContain('按最新状态继续改期');
  expect(from.value).toBe(String(wanted));
  expect(submit.disabled).toBe(true);
  expect(write).not.toHaveBeenCalled();
});

it('预约确认和取消都启用写入回执', async () => {
  const write = vi.fn(async () => true);
  renderReservations([{...bookedForEdit, creator:'m2', r1:0, r2:1}], write);
  await act(async () => button('确认参加').click());
  expect(write).toHaveBeenLastCalledWith('/api/reservations/booked/confirm',
    {revision:4}, true, 'res-confirm-booked');
  click('取消预约');
  await act(async () => button('确认取消预约').click());
  expect(write).toHaveBeenLastCalledWith('/api/reservations/booked/cancel',
    {revision:4}, true, 'res-cancel-booked');
});

function schedule(day: number, revision: number): RoomSnapshot {
  const nights = Array.from({length:7}, (_, i) => {
    const from = day + i * 48;
    const dateKey = slotToShanghaiParts(from).dateKey;
    return { id:dateKey, dateKey, from, to:from + 48 };
  });
  return { id:nights[0].id, title:'日程', tzid:'Asia/Shanghai', nights, targetPlayers:3, durationSlots:2,
    roomRevision:revision, closedAt:null, syncedAt:new Date(day * slotMs).toISOString(),
    viewer:{memberId:'m1', canClose:false, mineRevision:revision}, submissions:[] };
}

it('查看和编辑日程都用表盘选时，连续按方向键可跨午夜查看下一格', () => {
  const snapshot = schedule(six, 1);
  const mine = {
    memberId: 'm1', nickname: '我', updatedAt: snapshot.syncedAt,
    answer: {kind: 'available' as const, picks: [{nightId: snapshot.nights[0].id, from: six + 35, to: six + 38}]},
  };
  render(<ScheduleEditor visible isDirty={false} setIsDirty={vi.fn()} snapshot={{...snapshot, submissions:[mine]}}
    explicitlyUnavailable={false} earliestStart={six} isSaving={false} saveError={null}
    onSave={vi.fn()} onClearError={vi.fn()} onRefreshLatest={async () => false}/>);
  const selected = () => host.querySelector<SVGPathElement>('.dialHit[aria-pressed="true"]')!;
  for (const editing of [false, true]) {
    if (editing) click('修改时间');
    expect(host.textContent).not.toContain('展开完整剩余时间轴');
    click('日间');
    expect(host.querySelectorAll('.dialHit')).toHaveLength(24);
    expect(host.querySelector('.orbitDial')?.getAttribute('aria-label')).toContain('日间');
    click('晚间');
    const beforeMidnight = host.querySelectorAll<SVGPathElement>('.dialHit')[11];
    act(() => beforeMidnight.dispatchEvent(new MouseEvent('click', {bubbles:true})));
    beforeMidnight.focus();
    for (const start of ['00:00', '00:30']) {
      act(() => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowRight', bubbles:true})));
      expect(selected()).toBe(document.activeElement);
      expect(selected().getAttribute('aria-label')).toContain('次日 ' + start);
    }
  }
});

it('连续空闲读到真实终点，跨半日和午夜，遇到空档即停止', () => {
  const night = schedule(six, 1).nights[0];
  const tracks = ['我', '小王', '阿杰'].map((nickname, i) => ({
    id: String(i), nickname, isMe: i === 0,
    slots48: Array.from({ length:48 }, (_, k) => i < 2 || (k >= 23 && k < 26) || (k >= 35 && k < 38)),
  }));
  render(<WatchScheduleDial tracks={tracks} night={night} earliestStart={six} targetPlayers={3}/>);
  const read = () => host.querySelector('.readingOverlap')!.textContent;
  const pick = (i: number) => act(() => host.querySelectorAll('.dialHit')[i].dispatchEvent(new MouseEvent('click', {bubbles:true})));
  click('日间');
  pick(23);
  expect(read()).toContain('至 19:00连续 1 小时 30 分钟');
  click('晚间');
  pick(11);
  expect(read()).toContain('至 次日 01:00连续 1 小时 30 分钟');
  pick(12);
  expect(read()).toContain('连续 1 小时');
  pick(14);
  expect(read()).toContain('2 / 3 人有空');
  expect(host.querySelector('.linkedArc')).toBeNull();
});

it('快捷填充确认、切页、窗口滚动和异设备更新均保留仍有效的草稿及原 revision', async () => {
  const save = vi.fn(async () => false);
  function Editor({day, revision, visible}: {day: number; revision: number; visible: boolean}) {
    const [dirty, setDirty] = useState(false);
    return <ScheduleEditor visible={visible} isDirty={dirty} setIsDirty={setDirty} snapshot={schedule(day, revision)}
      explicitlyUnavailable={false} earliestStart={day + 1} isSaving={false} saveError={null}
      onSave={save} onClearError={() => {}} onRefreshLatest={async () => false}/>;
  }
  const panel = (day = six, revision = 1, visible = true) => <Editor day={day} revision={revision} visible={visible}/>;
  render(panel());
  const tabs = () => host.querySelectorAll<HTMLButtonElement>('[aria-label="选择日期"] button');
  const starts = () => [...host.querySelectorAll<HTMLSelectElement>('select[id^="from-"]')];
  select(starts()[0], six + 5);
  act(() => tabs()[1].click());
  select(starts()[0], six + 52);
  click('加第二段');
  select(starts()[1], six + 58);
  click('全天都有空');
  expect(host.querySelector('dialog[open]')).toBeTruthy();
  click('保留原时段');
  expect(starts().map(s => s.value)).toEqual([six + 52, six + 58].map(String));
  click('全天都有空');
  click('替换时段');
  expect(starts().map(s => s.value)).toEqual([String(six + 48)]);
  click('全天都有空');
  expect(host.querySelector('dialog[open]')).toBeNull();
  act(() => tabs()[0].click());
  expect(starts()[0].value).toBe(String(six + 5));
  render(panel(six, 1, false));
  expect(starts()).toHaveLength(0);
  render(panel(six + 48, 2));
  expect(starts()[0].value).toBe(String(six + 48));
  expect(host.textContent).toContain('其他设备已更新');
  await act(async () => button('保存我的时间').click());
  expect(save).toHaveBeenCalledWith({kind:'available', picks:[{nightId:slotToShanghaiParts(six + 48).dateKey,
    from:six + 49, to:six + 96}]}, 1, false, six + 48);
});

it('整周没空的草稿跨日后须确认扩展进来的日期', async () => {
  const save = vi.fn(async () => true);
  function Editor({ day }: { day: number }) {
    const [dirty, setDirty] = useState(false);
    return <ScheduleEditor visible isDirty={dirty} setIsDirty={setDirty} snapshot={schedule(day, 3)}
      explicitlyUnavailable={false} earliestStart={day} isSaving={false} saveError={null}
      onSave={save} onClearError={() => {}} onRefreshLatest={async () => ({revision:3})}/>;
  }
  render(<Editor day={six}/>);
  click('都没空');
  render(<Editor day={six + 48}/>);
  const submit = button('确认都没空');
  expect(submit.disabled).toBe(true);
  click('确认新范围');
  await act(async () => submit.click());
  expect(save).toHaveBeenCalledWith({kind:'unavailable'}, 3, true, six + 48);
});

const homeSnap: Snapshot = { now:six * slotMs, clientClock:0, me:{id:'m1',nickname:'A'},
  members:[{id:'m1',nickname:'A',last_seen:null,schedule:[],schedule_revision:1}],
  invites:[], reservations:[], nudges:[], messages:[], reservationMessages:[] };
it('首页标出并列先结束的成员，只有已集结的有效车票盖章', () => {
  const until = homeSnap.now + 3600000;
  const members = ['我', '小王', '阿杰'].map((nickname, i) => ({
    ...homeSnap.members[0], id: 'm' + (i + 1), nickname, available_until: i === 0 ? until + 3600000 : until,
  }));
  const invite = {id:'ride', creator:'m1', game:'apex' as const, title:'Apex', created_at:homeSnap.now,
    expires_at:until, revision:1, r1:'ready', r2:'ready', r3:'5', status:'pending' as const};
  const pane = (snap: Snapshot) => <HomeView snap={snap} active={false} reconnecting={false} game="apex" custom=""
    busy={false} busyKey={null} onGameChange={vi.fn()} onCustomChange={vi.fn()} candidates={[]} onRebook={vi.fn()} write={vi.fn()}/>;
  const snap = {...homeSnap, clientClock:undefined, members, invites:[invite]};
  render(pane(snap));
  expect(host.textContent).toContain('小王、阿杰 07:00 先结束');
  expect(host.querySelectorAll('.availabilityStatus[data-first="true"]')).toHaveLength(2);
  expect(host.querySelector('.ticketSeal')).toBeNull();
  const ready = {...invite, r3:'ready', status:'assembled' as const};
  render(pane({...snap, invites:[ready]}));
  expect(host.querySelector('.ticketSeal')?.textContent).toContain('三人到齐');
  render(pane({...snap, now:until, invites:[ready]}));
  expect(host.querySelector('.ticketSeal')).toBeNull();
  expect(host.querySelectorAll('.availabilityStatus[data-first="true"]')).toHaveLength(0);
});

it('空闲首页一分钟只更新一次，同步年龄、到期边界和前后台状态正确', () => {
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout','setInterval','clearInterval','performance']});
  const commits = vi.fn();
  const pane = (snap: Snapshot, active = true) => <Profiler id="home" onRender={commits}><HomeView snap={snap}
    active={active} reconnecting game="apex" custom="" busy={false} busyKey={null}
    onGameChange={() => {}} onCustomChange={() => {}} candidates={[]} onRebook={() => {}} write={vi.fn()}/></Profiler>;
  render(pane(homeSnap));
  commits.mockClear();
  for (let i = 0; i < 120; i++) act(() => vi.advanceTimersByTime(500));
  expect(commits).toHaveBeenCalledTimes(1);
  expect(host.textContent).toContain('1 分钟前同步');
  const snap = {...homeSnap, members:[{...homeSnap.members[0], available_until:homeSnap.now+61123, last_seen:homeSnap.now}],
    invites:[{id:'demo',creator:'m1',game:'apex' as const,title:'Apex',created_at:homeSnap.now,expires_at:homeSnap.now+65000,
      revision:1,r1:'5',r1_eta:homeSnap.now+63000,r2:'pending',r3:'pending',status:'pending' as const}]};
  render(pane(snap));
  act(() => vi.advanceTimersByTime(1123));
  expect(host.textContent).toContain('未表态');
  act(() => vi.advanceTimersByTime(1877));
  expect(host.textContent).toContain('待本人确认');
  act(() => vi.advanceTimersByTime(2000));
  expect(host.textContent).toContain('历史已过期车票');
  render(pane(snap, false));
  commits.mockClear();
  act(() => vi.advanceTimersByTime(30000));
  expect(commits).not.toHaveBeenCalled();
  render(pane(snap));
  expect(host.textContent).toContain('未近期活跃');
});

it('本机测量仅用重连后的新请求计时，读取与写入样本各自有界', () => {
  vi.useFakeTimers({toFake:['performance']});
  const run = new NetworkMeasurement();
  run.connectivity(false);
  vi.advanceTimersByTime(40);
  run.connectivity(true);
  vi.advanceTimersByTime(5);
  run.connectivity(true);
  run.finish('read', 0, true);
  expect(run.reconnects).toEqual([]);
  vi.advanceTimersByTime(10);
  run.finish('read',45,true,true);
  run.finish('save',45,false,false,new DOMException('Timeout','AbortError'));
  expect(run.reconnects).toEqual([15]);
  expect(run.samples.save[0]).toMatchObject({ms:10,timeout:true,ok:false});
  expect(run.samples.read[1].backup).toBe(true);
  for (let i = 0; i < 105; i++) run.finish('read',50,true);
  expect(run.samples.read).toHaveLength(100);
});

it('免打扰时段未开启时显示占位文案，校验相同时段并保留旧非整半点配置', async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ bound: true, keyConfigured: true, quietStart: null, quietEnd: null, test: null }))
    .mockResolvedValueOnce(Response.json({ ok: true }));
  vi.stubGlobal('fetch', fetcher);
  await act(async () => {
    root.render(<PushSettings token="tok" apiBase="https://api.test" />);
  });
  const startSel = host.querySelector<HTMLSelectElement>('#quiet-start-select')!;
  const endSel = host.querySelector<HTMLSelectElement>('#quiet-end-select')!;
  expect(startSel.value).toBe('');
  expect(endSel.value).toBe('');
  expect(startSel.options[0].textContent).toBe('选开始');
  expect(endSel.options[0].textContent).toBe('选结束');
  expect(button('保存免打扰').disabled).toBe(true);

  const setVal = (el: HTMLSelectElement, val: string) =>
    act(() => { el.value = val; el.dispatchEvent(new Event('change', { bubbles: true })); });
  setVal(startSel, '23:00');
  setVal(endSel, '23:00');
  expect(startSel.getAttribute('aria-invalid')).toBe('true');
  expect(host.querySelector('#quiet-hours-error')?.getAttribute('role')).toBe('alert');
  expect(button('保存免打扰').disabled).toBe(true);

  setVal(endSel, '08:00');
  expect(startSel.getAttribute('aria-invalid')).toBeNull();
  expect(button('保存免打扰').disabled).toBe(false);
  await act(async () => { button('保存免打扰').click(); });
  expect(fetcher).toHaveBeenLastCalledWith(
    'https://api.test/api/push/preferences',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ quietStart: 1380, quietEnd: 480 }),
    }),
  );

  // Legacy non-half-hour server preference (e.g. 23:15 -> 08:15) remains selectable and displayed.
  const legacyFetcher = vi.fn().mockResolvedValueOnce(
    Response.json({ bound: true, keyConfigured: true, quietStart: 1395, quietEnd: 495, test: null }),
  );
  vi.stubGlobal('fetch', legacyFetcher);
  await act(async () => {
    root.render(<PushSettings key="legacy" token="tok2" apiBase="https://api.test" />);
  });
  expect(host.querySelector<HTMLSelectElement>('#quiet-start-select')!.value).toBe('23:15');
  expect(host.querySelector<HTMLSelectElement>('#quiet-end-select')!.value).toBe('08:15');
});

const scheduleAppCallbacks = vi.hoisted(() => ({
  urlOpen: undefined as ((event: { url: string }) => void) | undefined,
}));

// jsdom has no native lifecycle; exercise the real app, fetch transport and
// single-flight gate with controlled HTTP replies and notification events.
vi.mock('@capacitor/app', () => ({
  App: {
    addListener: async (name: string, listener: (event: { url: string }) => void) => {
      if (name === 'appUrlOpen') scheduleAppCallbacks.urlOpen = listener;
      return { remove: async () => {
        if (scheduleAppCallbacks.urlOpen === listener) scheduleAppCallbacks.urlOpen = undefined;
      } };
    },
    getLaunchUrl: async () => undefined,
  },
}));
vi.mock('@capacitor/network', () => ({
  Network: { addListener: async () => ({ remove: async () => {} }) },
}));

function scheduledResponse() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((done) => { resolve = done; });
  return { promise, resolve };
}

function scheduleAppState(memberId = 'm1', fields: Partial<Snapshot['members'][number]> = {}): Snapshot {
  return {
    me: { id: memberId, nickname: memberId },
    members: ['m1', 'm2', 'm3'].map(id => ({
      id, nickname: id, schedule_revision: 1, schedule: [], last_seen: null, template: [],
      ...(id === memberId ? fields : {}),
    })),
    invites: [], messages: [], nudges: [], reservations: [], reservationMessages: [],
    now: six * slotMs,
  };
}

async function openScheduleApp(onCommit?: () => void) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.stubGlobal('scrollTo', vi.fn());
  const { AppMain } = await import('../main');
  await act(async () => root.render(onCommit
    ? <Profiler id="schedule-reload" onRender={onCommit}><AppMain /></Profiler>
    : <AppMain />));
}

async function logIntoScheduleApp(member: '成员一' | '成员二' = '成员一') {
  click(member);
  const field = host.querySelector<HTMLInputElement>('#activation-code')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, 'fixture-use-only');
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => host.querySelector<HTMLButtonElement>('.loginCard button[type=submit]')!.click());
  click('日程');
}

function changeScheduleSelect(field: HTMLSelectElement, value: string) {
  act(() => {
    field.value = value;
    field.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

it.each(['newer', 'same', 'older', 'network error'])('日程冲突后只在读到较新版本时重置草稿（%s）', async (freshOutcome) => {
  const stale = scheduledResponse();
  const fresh = scheduledResponse();
  const oldState = scheduleAppState('m1', { schedule_revision: 2 });
  const freshRevision = freshOutcome === 'newer' ? 3 : freshOutcome === 'older' ? 1 : 2;
  const newState = scheduleAppState('m1', {
    schedule_revision: freshRevision,
    schedule: [{ from: six + 16, to: six + 18 }],
  });
  let reads = 0;
  const writes: unknown[] = [];
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith('/login')) return Response.json({ token: 'fixture-token' });
    if (url.endsWith('/schedule')) {
      writes.push(JSON.parse(String(init.body)));
      return Response.json({ error: 'revision_conflict' }, { status: 409 });
    }
    if (!url.endsWith('/state')) throw Error('Unexpected request in schedule test');
    reads++;
    if (reads === 1) return Response.json(oldState);
    if (reads === 2) return stale.promise;
    if (reads === 3) return fresh.promise;
    return Response.json({ error: 'request_failed' }, { status: 503 }); // fallback on failed fresh read
  });
  vi.stubGlobal('fetch', fetcher);
  const draftStart = () => host.querySelector<HTMLSelectElement>('select[id^="from-"]')?.value;
  const unlockedStaleDrafts: string[] = [];
  let checkReloadCommits = false;
  await openScheduleApp(() => {
    if (!checkReloadCommits || draftStart() !== String(six)) return;
    const submit = [...host.querySelectorAll('button')].find(el => el.textContent?.includes('保存我的时间'));
    if (!submit || submit.disabled) return;
    unlockedStaleDrafts.push(String(six));
    if (unlockedStaleDrafts.length === 1) submit.click();
  });
  await logIntoScheduleApp();

  click('全天都有空');
  expect(draftStart()).toBe(String(six));
  await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="刷新数据"]')!.click());
  expect(reads).toBe(2);
  await act(async () => button('保存我的时间').click());
  // Connectivity wakes the general refresh first; the editor may join that read.
  act(() => window.dispatchEvent(new Event('online')));
  click('拉取最新日程');
  click('拉取并重新编辑');

  await act(async () => stale.resolve(Response.json(oldState)));
  expect(reads).toBe(3);
  expect(draftStart()).toBe(String(six));
  expect(button('保存我的时间').disabled).toBe(true);

  checkReloadCommits = freshOutcome === 'newer';
  await act(async () => fresh.resolve(freshOutcome === 'network error'
    ? Response.json({ error: 'request_failed' }, { status: 503 })
    : Response.json(newState)));
  checkReloadCommits = false;
  expect(unlockedStaleDrafts).toEqual([]);
  expect(writes).toEqual([expect.objectContaining({ revision: 2 })]);
  if (freshOutcome === 'newer') {
    expect(draftStart()).toBe(String(six + 16));
    expect(host.textContent).not.toContain('请拉取最新日程');
  } else {
    expect(draftStart()).toBe(String(six));
    expect(host.textContent).toContain('草稿仍保留');
  }
  expect(button('保存我的时间').disabled).toBe(false);
});

it('没有保存冲突时仍可重新载入同一版本的最新日程', async () => {
  let serverState = scheduleAppState();
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.endsWith('/login')) return Response.json({ token: 'fixture-token' });
    if (url.endsWith('/state')) return Response.json(serverState);
    throw Error('Unexpected request in schedule reload test');
  }));
  await openScheduleApp();
  await logIntoScheduleApp();
  click('全天都有空');

  serverState = scheduleAppState('m1', {
    schedule_revision: 2, schedule: [{ from: six + 16, to: six + 18 }],
  });
  await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="刷新数据"]')!.click());
  const draftStart = () => host.querySelector<HTMLSelectElement>('select[id^="from-"]')?.value;
  expect(draftStart()).toBe(String(six));
  click('查看最新日程');
  await act(async () => button('拉取并重新编辑').click());
  expect(draftStart()).toBe(String(six + 16));
  expect(host.textContent).not.toContain('草稿仍保留');
  expect(button('保存我的时间').disabled).toBe(false);
});

function windowState(now: number, revision: number, schedule: {from: number; to: number}[], unavailable = false): Snapshot {
  return { ...scheduleAppState('m1', {
    schedule_revision: revision, schedule, scheduleStatus: unavailable ? 'unavailable' : 'available',
  }), now };
}
const dateTabs = () => host.querySelectorAll<HTMLButtonElement>('#time-picker [aria-label="选择日期"] button');
const firstStart = () => host.querySelector<HTMLSelectElement>('#time-picker select[id^="from-"]')!;
const firstEnd = () => host.querySelector<HTMLSelectElement>('#time-picker select[id^="to-"]')!;
const turnDay = (index: number) => act(() => dateTabs()[index].click());
const refreshSchedule = async () => act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="刷新数据"]')!.click());

it.each([
  {pollBeforeRejection: false, unavailable: false},
  {pollBeforeRejection: true, unavailable: false},
  {pollBeforeRejection: false, unavailable: true},
])('旧日期窗口保存失败后同版本复核并保留草稿 %j', async ({pollBeforeRejection, unavailable}) => {
  const next = six + 48;
  const shownBefore = {from: next + 28, to: next + 30};
  const overlapEdit = {from: next + 30, to: next + 32};
  const incoming = {from: six + 336 + 30, to: six + 336 + 34};
  const rejection = scheduledResponse();
  let state = windowState(next * slotMs - 1000, 2, [shownBefore]);
  const writes: Array<{ revision: number; windowStart: number; unavailable: boolean; picks: unknown; mutation: string }> = [];
  const saveLabel = unavailable ? '确认都没空' : '保存我的时间';
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith('/login')) return Response.json({ token: 'fixture-token' });
    if (url.endsWith('/state')) return Response.json(state);
    if (!url.endsWith('/schedule')) throw Error('Unexpected request in date range test');
    writes.push(JSON.parse(String(init.body)));
    if (writes.length === 1) return rejection.promise;
    state = windowState(next * slotMs + 1000, 3, unavailable ? [] : [overlapEdit, incoming], unavailable);
    return Response.json(state.members[0]);
  });
  vi.stubGlobal('fetch', fetcher);
  await openScheduleApp();
  await logIntoScheduleApp();
  click('修改时间');
  turnDay(1);
  changeScheduleSelect(firstStart(), String(overlapEdit.from));
  if (unavailable) click('都没空');
  await act(async () => button(saveLabel).click());
  expect(writes).toEqual([expect.objectContaining({
    revision: 2, windowStart: six, unavailable, picks: unavailable ? [] : [overlapEdit],
  })]);
  if (pollBeforeRejection) {
    state = windowState(next * slotMs + 1000, 2, [shownBefore, incoming]);
    await refreshSchedule();
    expect(button('正在保存').disabled).toBe(true);
    expect(writes).toHaveLength(1);
  }
  await act(async () => rejection.resolve(Response.json({ error: 'schedule_window_conflict' }, { status: 409 })));
  if (!pollBeforeRejection) {
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('七天日期范围已变化');
    expect(button(saveLabel).disabled).toBe(true);
    expect(button('拉取新日期范围').closest('[inert]')).toBeNull();
    await act(async () => button('拉取新日期范围').click()); // same old date: still blocked
    expect(button(saveLabel).disabled).toBe(true);
    if (!unavailable) {
      changeScheduleSelect(firstStart(), String(overlapEdit.from)); // edits cannot clear the date rejection
      expect(button(saveLabel).disabled).toBe(true);
    }
    state = windowState(next * slotMs + 1000, 2, [shownBefore, incoming]);
    await act(async () => button('拉取新日期范围').click());
  }
  expect(host.textContent).toContain('请核对后再保存');
  expect(button(saveLabel).disabled).toBe(true);
  expect(writes).toHaveLength(1);
  if (!unavailable) {
    turnDay(0);
    expect([firstStart().value, firstEnd().value]).toEqual([overlapEdit.from, overlapEdit.to].map(String));
    turnDay(6);
    expect([firstStart().value, firstEnd().value]).toEqual([incoming.from, incoming.to].map(String));
  }
  click(unavailable ? '确认新范围' : '已核对新日期范围');
  expect(writes).toHaveLength(1); // review never posts
  await act(async () => button(saveLabel).click());
  expect(writes).toHaveLength(2);
  expect(writes[1]).toMatchObject({
    revision: 2, windowStart: next, unavailable, picks: unavailable ? [] : [overlapEdit, incoming],
  });
  expect(writes[1].mutation).not.toBe(writes[0].mutation);
  expect(host.querySelector('[aria-label="我的未来七天空闲"]')).toBeTruthy();
});

it('不从新日期的旧版本快照补入空白天，当前版本读到后才解锁', async () => {
  const next = six + 48;
  const base = {from: next + 28, to: next + 30};
  const draft = {from: next + 30, to: next + 32};
  const incoming = {from: six + 336 + 30, to: six + 336 + 32};
  let state = windowState(next * slotMs - 1000, 4, [base]);
  const writes: unknown[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith('/login')) return Response.json({ token: 'fixture-token' });
    if (url.endsWith('/state')) return Response.json(state);
    if (!url.endsWith('/schedule')) throw Error('Unexpected request in date range test');
    writes.push(JSON.parse(String(init.body)));
    state = windowState(next * slotMs + 1000, 5, [draft, incoming]);
    return Response.json(state.members[0]);
  }));
  await openScheduleApp();
  await logIntoScheduleApp();
  click('修改时间');
  turnDay(1);
  changeScheduleSelect(firstStart(), String(draft.from));
  state = windowState(next * slotMs + 1000, 3, []);
  await refreshSchedule();
  expect(host.textContent).toContain('正在核对新日期范围');
  expect(button('保存我的时间').disabled).toBe(true);
  expect(button('拉取新日期范围').closest('[inert]')).toBeNull();
  click('保存我的时间');
  await refreshSchedule(); // another stale read of the new dates still cannot unlock
  expect(button('保存我的时间').disabled).toBe(true);
  expect(writes).toHaveLength(0);
  state = windowState(next * slotMs + 1000, 4, [base, incoming]);
  await act(async () => button('拉取新日期范围').click());
  turnDay(6);
  expect([firstStart().value, firstEnd().value]).toEqual([incoming.from, incoming.to].map(String));
  expect(button('保存我的时间').disabled).toBe(false);
  await act(async () => button('保存我的时间').click());
  expect(writes).toEqual([expect.objectContaining({revision: 4, windowStart: next, picks: [draft, incoming]})]);
});

it('复核新日期不替代真实的异设备版本冲突确认', async () => {
  const next = six + 48;
  const shown = {from: next + 28, to: next + 30};
  const local = {from: next + 30, to: next + 32};
  const peer = {from: next + 36, to: next + 38};
  let state = windowState(next * slotMs - 1000, 2, [shown]);
  const writes: unknown[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith('/login')) return Response.json({ token: 'fixture-token' });
    if (url.endsWith('/state')) return Response.json(state);
    if (!url.endsWith('/schedule')) throw Error('Unexpected request in date and revision test');
    writes.push(JSON.parse(String(init.body)));
    return Response.json({ error: 'schedule_window_conflict' }, { status: 409 });
  }));
  await openScheduleApp();
  await logIntoScheduleApp();
  click('修改时间');
  turnDay(1);
  changeScheduleSelect(firstStart(), String(local.from));
  await act(async () => button('保存我的时间').click());
  expect(writes).toEqual([expect.objectContaining({revision: 2, windowStart: six, picks: [local]})]);
  state = windowState(next * slotMs + 1000, 3, [peer]);
  await act(async () => button('拉取新日期范围').click());
  turnDay(0);
  expect(firstStart().value).toBe(String(local.from));
  expect(host.textContent).toContain('其他设备已更新日程');
  expect(button('已核对新日期范围').disabled).toBe(true);
  expect(button('保存我的时间').disabled).toBe(true);
  click('查看最新日程');
  await act(async () => button('拉取并重新编辑').click());
  expect(firstStart().value).toBe(String(peer.from));
  expect(writes).toHaveLength(1);
});

it('切入新日期后迟到的旧范围成功回执不会盖掉已读到的新一天', async () => {
  const next = six + 48;
  const before = {from: next + 28, to: next + 30};
  const edit = {from: next + 30, to: next + 32};
  const incoming = {from: six + 336 + 30, to: six + 336 + 34};
  const receipt = scheduledResponse();
  const afterReceipt = scheduledResponse();
  let state = windowState(next * slotMs - 1000, 2, [before]);
  let holdRefresh = false;
  const writes: unknown[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith('/login')) return Response.json({ token: 'fixture-token' });
    if (url.endsWith('/state')) return holdRefresh ? afterReceipt.promise : Response.json(state);
    if (!url.endsWith('/schedule')) throw Error('Unexpected request in late schedule receipt test');
    writes.push(JSON.parse(String(init.body)));
    return receipt.promise;
  }));
  await openScheduleApp();
  await logIntoScheduleApp();
  click('修改时间');
  turnDay(1);
  changeScheduleSelect(firstStart(), String(edit.from));
  await act(async () => button('保存我的时间').click());
  state = windowState(next * slotMs + 1000, 3, [edit, incoming]);
  await refreshSchedule();
  holdRefresh = true;
  await act(async () => receipt.resolve(Response.json(windowState(next * slotMs - 1000, 3, [edit]).members[0])));
  expect(host.querySelector('[aria-label="我的未来七天空闲"]')?.textContent).toContain('21:00–23:00');
  expect(writes).toHaveLength(1);
  await act(async () => afterReceipt.resolve(Response.json(state)));
});

it('都没空的文案区别未保存可改回草稿和已覆盖不可找回手填时段', async () => {
  const active = {from: six + 30, to: six + 34};
  const template = [{day: 5, from: 36, to: 38}];
  let state = windowState(six * slotMs, 2, [active]);
  state.members[0].template = template;
  const writes: unknown[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith('/login')) return Response.json({ token: 'fixture-token' });
    if (url.endsWith('/state')) return Response.json(state);
    if (!url.endsWith('/schedule')) throw Error('Unexpected request in unavailable copy test');
    writes.push(JSON.parse(String(init.body)));
    state = windowState(six * slotMs, 3, [], true);
    state.members[0].template = template;
    return Response.json(state.members[0]);
  }));
  await openScheduleApp();
  await logIntoScheduleApp();
  click('修改时间');
  turnDay(0);
  click('都没空');
  expect(host.textContent).toContain('本次还没保存');
  expect(host.textContent).toContain('确认保存会覆盖未来七天的个人空闲');
  click('改回填时间');
  expect([firstStart().value, firstEnd().value]).toEqual([active.from, active.to].map(String));
  expect(writes).toHaveLength(0);
  click('都没空');
  await act(async () => button('确认都没空').click());
  expect(host.textContent).toContain('已确认未来七天都没空');
  expect(writes).toEqual([expect.objectContaining({windowStart: six, revision: 2, unavailable: true, picks: []})]);
  click('修改时间');
  expect(host.textContent).toContain('已覆盖未来七天的个人空闲');
  expect(host.textContent).toContain('改回填时间不会找回被覆盖的手填时段');
  expect(host.textContent).not.toContain('随时恢复');
  expect(host.textContent).toContain('已设 1 段');
  click('改回填时间');
  expect([firstStart().value, firstEnd().value]).toEqual(['', '']);
  expect(writes).toHaveLength(1);
});

it('每周模板切页和通知跳转保留草稿，保存时锁定修改，重新登录其他成员不串草稿', async () => {
  const reply = scheduledResponse();
  let memberId = 'm1';
  let expireSession = false;
  let memberFields: Partial<Snapshot['members'][number]> = {};
  const fieldsFor = (to: number) => ({ template: [{ day: 1, from: 28, to }] });
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith('/login')) {
      memberId = JSON.parse(String(init.body)).memberId;
      expireSession = false;
      return Response.json({ token: 'fixture-' + memberId });
    }
    if (url.endsWith('/schedule/template')) return reply.promise;
    if (!url.endsWith('/state')) throw Error('Unexpected request in weekly template test');
    if (expireSession) return Response.json({ error: 'unauthorized' }, { status: 401 });
    return Response.json(scheduleAppState(memberId, memberId === 'm1'
      ? { ...fieldsFor(32), ...memberFields }
      : fieldsFor(34)));
  });
  vi.stubGlobal('fetch', fetcher);
  await openScheduleApp();
  await logIntoScheduleApp();

  const endTime = () => host.querySelector<HTMLSelectElement>('.templateSpanRow select:last-of-type');
  changeScheduleSelect(endTime()!, '33');
  click('消息');
  expect(endTime()).toBeNull();
  await act(async () => scheduleAppCallbacks.urlOpen!({ url: 'qidongapp://game/schedule' }));
  expect(endTime()?.value).toBe('33');

  click('保存周模板');
  expect(endTime()?.disabled).toBe(true);
  expect(button('添加时段').disabled).toBe(true);
  expect(button('删除').disabled).toBe(true);
  expect(button('放弃草稿').disabled).toBe(true);
  const saved = fetcher.mock.calls.find(([url]) => url.endsWith('/schedule/template'))!;
  expect(JSON.parse(String(saved[1].body))).toMatchObject({ revision: 1, ...fieldsFor(33) });
  click('消息');
  memberFields = { schedule_revision: 2, ...fieldsFor(33) };
  await act(async () => reply.resolve(Response.json({ ...memberFields, schedule: [], overrideDays: [] })));
  click('日程');
  expect(endTime()?.value).toBe('33');
  expect(endTime()?.disabled).toBe(false);
  expect(host.textContent).toContain('周模板已保存');

  changeScheduleSelect(endTime()!, '37');
  expireSession = true;
  await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="刷新数据"]')!.click());
  await logIntoScheduleApp('成员二');
  expect(endTime()?.value).toBe('34');
  expect(host.textContent).not.toContain('周模板已保存');
  expect(button('保存周模板').disabled).toBe(true);
});
