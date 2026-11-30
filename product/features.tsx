import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Bell, CalendarCheck2, Check, ChevronDown, Download, Eye, EyeOff, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { formatNightShort, formatSlotInNight, slotToShanghaiParts } from '../src/original/domain/time';
import type { Candidate, GameTag } from '../src/original/domain/types';
import { ConfirmDialog } from './components/ConfirmDialog';
import { FeedbackReceipt } from './components/SuggestionBox';
import type { ReservationCreation, ReservationCreateRequest } from './reservation-create';
import { appVersion, errorDetails, queueFeedback } from './feedback';
import {
  apiRequest,
  formatErrorMessage,
  GAME_LABELS,
  formatSlotStamp,
  type Reservation,
  type ReservationDraft,
  type WeekSpan,
  type WriteFn,
} from './types';

type PushState = {
  bound: boolean;
  keyConfigured: boolean;
  quietStart: number | null;
  quietEnd: number | null;
  test: { id: string; status: string } | null;
};

const formatMinute = (n: number | null) =>
  n === null ? '' : `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;

const parseMinute = (s: string) =>
  s ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3)) : null;

const QUIET_TIME_OPTIONS: readonly string[] = Array.from({ length: 48 }, (_, i) => {
  const h = Math.floor(i / 2);
  const m = (i % 2) * 30;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
});

function quietTimeOptionsFor(value: string): readonly string[] {
  if (!value || QUIET_TIME_OPTIONS.includes(value)) return QUIET_TIME_OPTIONS;
  return [...QUIET_TIME_OPTIONS, value].sort();
}

const PUSH_STATUS_LABELS: Record<string, string> = {
  queued: '已排队，尚未发送',
  sending: '发送中…',
  accepted: 'WxPusher 已受理，尚未确认手机收到',
  confirmed: '你已确认收到',
  unknown: '发送结果未知',
  rejected: '发送被拒绝',
  expired: '已过期',
  muted: '免打扰时段内未发送',
  unbound: '未绑定',
};

const SPT_REGEX = /^SPT_[A-Za-z0-9_-]{16,128}$/;

export function PushSettings({ token, apiBase }: { token: string; apiBase: string }) {
  const [state, setState] = useState<PushState | null>(null);
  const [spt, setSpt] = useState('');
  const [showSpt, setShowSpt] = useState(false);
  const [quietStart, setStart] = useState('');
  const [quietEnd, setEnd] = useState('');
  const [notice, setNotice] = useState('');
  const [noticeTone, setNoticeTone] = useState<'info' | 'error'>('info');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [unbindDialogOpen, setUnbindDialogOpen] = useState(false);
  const loadSeqRef = useRef(0);
  const loadAbortRef = useRef<AbortController | null>(null);

  const loadPush = useCallback(async () => {
    loadAbortRef.current?.abort();
    const ctl = new AbortController();
    loadAbortRef.current = ctl;
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setNotice('');
    try {
      const s = await apiRequest<PushState>(apiBase, '/api/push', token, undefined, ctl.signal);
      if (ctl.signal.aborted || loadSeqRef.current !== seq) return;
      setState(s);
      setStart(formatMinute(s.quietStart));
      setEnd(formatMinute(s.quietEnd));
      setLoadFailed(false);
    } catch {
      if (ctl.signal.aborted || loadSeqRef.current !== seq) return;
      setLoadFailed(true);
      setNoticeTone('error');
      setNotice('读取推送设置失败');
    } finally {
      if (loadAbortRef.current === ctl) {
        loadAbortRef.current = null;
        setLoading(false);
      }
    }
  }, [token, apiBase]);

  useEffect(() => {
    setLoadFailed(false);
    void loadPush();
    return () => {
      loadSeqRef.current += 1;
      loadAbortRef.current?.abort();
      loadAbortRef.current = null;
    };
  }, [loadPush]);

  useEffect(() => {
    if (busy || loading || !state?.test || !['queued', 'sending'].includes(state.test.status)) return;
    const ctl = new AbortController();
    let timer = setTimeout(poll, 3000);
    async function poll() {
      const seq = loadSeqRef.current;
      try {
        if (!document.hidden) {
          const latest = await apiRequest<PushState>(apiBase, '/api/push', token, undefined, ctl.signal);
          if (!ctl.signal.aborted && seq === loadSeqRef.current) setState(latest);
        }
      } catch { /* Retry a pending delivery on the next poll. */ }
      if (!ctl.signal.aborted) timer = setTimeout(poll, 3000);
    }
    return () => { ctl.abort(); clearTimeout(timer); };
  }, [state?.test?.id, state?.test?.status, token, apiBase, busy, loading]);

  async function action(
    path: string,
    body: { spt?: string; id?: string; quietStart?: number | null; quietEnd?: number | null },
    success: string,
  ) {
    if (busy || loading || !state) return;
    loadSeqRef.current += 1;
    setBusy(true);
    setNotice('');
    try {
      const result = await apiRequest<{bound?: boolean; id?: string}>(apiBase, path, token, body);
      loadSeqRef.current += 1;
      setState(old => {
        if (!old) return old;
        if (typeof result.bound === 'boolean') return {...old, bound: result.bound};
        if (result.id && path === '/api/push/test') return {...old, test: {id: result.id, status: 'queued'}};
        if (old.test && path === '/api/push/confirm') return {...old, test: {...old.test, status: 'confirmed'}};
        if (path === '/api/push/preferences') {
          return {
            ...old,
            quietStart: body.quietStart ?? null,
            quietEnd: body.quietEnd ?? null,
          };
        }
        return old;
      });
      if (path === '/api/push/preferences') {
        setStart(formatMinute(body.quietStart ?? null));
        setEnd(formatMinute(body.quietEnd ?? null));
      }
      setNoticeTone('info');
      setNotice(success);
      if (path.endsWith('/bind')) {
        setSpt('');
        setShowSpt(false);
      }
    } catch (e) {
      setNoticeTone('error');
      setNotice(
        e instanceof Error && e.message === 'push_key_not_configured'
          ? '管理员尚未配置加密密钥'
          : e instanceof Error && e.message === 'rate_limited'
            ? '一分钟内仅允许一次测试'
            : '操作未确认，请检查网络或配置',
      );
    } finally {
      setBusy(false);
    }
  }

  const trimmedSpt = spt.trim();
  const sptValid = SPT_REGEX.test(trimmedSpt);
  const quietSame = Boolean(quietStart && quietEnd && quietStart === quietEnd);
  const quietEnabled = state !== null && state.quietStart !== null && state.quietEnd !== null;

  function handleBindSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy || loading || !state?.keyConfigured || !sptValid) return;
    void action('/api/push/bind', { spt: trimmedSpt }, '绑定已保存');
  }

  const sptField = (
    <div className="fieldGroup">
      <label className="fieldLabel" htmlFor="push-spt-input">
        个人 SPT 凭证
      </label>
      <div className="passwordWrap">
        <input
          id="push-spt-input"
          className="fieldInput passwordInput"
          type={showSpt ? 'text' : 'password'}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="粘贴以 SPT_ 开头的个人凭证"
          value={spt}
          onChange={(e) => setSpt(e.target.value)}
        />
        <button
          type="button"
          className="passwordToggleBtn"
          aria-label={showSpt ? '隐藏 SPT 凭证' : '显示 SPT 凭证'}
          aria-pressed={showSpt}
          onClick={() => setShowSpt((v) => !v)}
        >
          {showSpt ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      </div>
      {trimmedSpt.length > 0 && !sptValid && (
        <p className="fieldError">SPT 格式不正确：需以 SPT_ 开头，后接 16–128 位字母、数字、下划线或连字符。</p>
      )}
    </div>
  );

  return (
    <section className="paper">
      <div className="cardHeaderRow">
        <h2 className="sectionHeading">WxPusher 通知</h2>
        {state && (
          <span className={state.bound ? 'badgeSuccess' : 'badgeSoft'}>
            <Bell size={13} aria-hidden="true" />
            {state.bound ? '已绑定' : '未绑定'}
          </span>
        )}
      </div>

      <p className="helperText">
        {state
          ? state.bound
            ? '推送凭证已加密保存（出于安全原因不回显）。'
            : '绑定个人 WxPusher SPT 后，队友发车、催促或预约前 10 分钟会收到提醒。'
          : loadFailed && !loading
            ? '推送配置读取失败，请检查网络后重试。'
            : '正在读取推送配置…'}
      </p>

      {!state && loadFailed && (
        <div className="actionRow">
          <button
            type="button"
            className="btnGhostSm"
            disabled={loading}
            onClick={() => void loadPush()}
          >
            <RefreshCw size={14} className={loading ? 'iconSpin' : undefined} aria-hidden="true" />
            <span>{loading ? '加载中…' : '重新加载配置'}</span>
          </button>
        </div>
      )}

      {state && !state.keyConfigured && (
        <p className="warning">正式服务尚未配置加密密钥，暂不能绑定。</p>
      )}

      {state?.bound ? (
        <>
          <div className="actionRow">
            <button
              type="button"
              className="btnSecondary"
              disabled={busy || loading}
              onClick={() => void action('/api/push/test', {}, '测试任务已排队，等待接口受理')}
            >
              发送测试通知
            </button>
            <button
              type="button"
              className="btnDangerOutline"
              disabled={busy || loading}
              onClick={() => setUnbindDialogOpen(true)}
            >
              解除绑定
            </button>
          </div>

          <details className="disclosureInner">
            <summary className="disclosureSummaryInner">
              <span>更换 SPT 凭证</span>
              <ChevronDown size={17} className="disclosureChevron" aria-hidden="true" />
            </summary>
            <form className="stackForm disclosureContentInner" onSubmit={handleBindSubmit}>
              {sptField}
              <div className="actionRow">
                <button
                  type="submit"
                  className="btnPrimary"
                  disabled={busy || loading || !state.keyConfigured || !sptValid}
                >
                  更换 SPT
                </button>
              </div>
            </form>
          </details>
        </>
      ) : (
        <form className="stackForm" onSubmit={handleBindSubmit}>
          {sptField}
          <div className="actionRow">
            <button
              type="submit"
              className="btnPrimary"
              disabled={busy || loading || !state?.keyConfigured || !sptValid}
            >
              绑定 SPT
            </button>
            <button
              type="button"
              className="btnSecondary"
              disabled={busy || loading || !state?.bound}
              onClick={() => void action('/api/push/test', {}, '测试任务已排队，等待接口受理')}
            >
              发送测试通知
            </button>
          </div>
        </form>
      )}

      {state?.test && (
        <div className="subCard">
          <p className="subCardTitle">最近一次测试推送</p>
          <p className="helperText">{PUSH_STATUS_LABELS[state.test.status] || state.test.status}</p>
          {state.test.status === 'accepted' && (
            <button
              type="button"
              className="btnPrimary"
              disabled={busy || loading}
              onClick={() => void action('/api/push/confirm', { id: state.test!.id }, '已记录实际收到')}
            >
              <Check size={15} aria-hidden="true" />
              <span>我确认手机已收到</span>
            </button>
          )}
        </div>
      )}

      <div className="sectionDivider" />

      <div className="stackForm">
        <div className="cardHeaderRow">
          <h3 className="subHeading">免打扰时段（北京时间）</h3>
          {state && (
            <span className={quietEnabled ? 'badgeSuccess tabular' : 'badgeSoft'}>
              {quietEnabled
                ? `已开启 ${formatMinute(state.quietStart)}–${formatMinute(state.quietEnd)}`
                : '未开启'}
            </span>
          )}
        </div>
        <div className="twoColGrid">
          <div className="fieldGroup">
            <label className="fieldLabel" htmlFor="quiet-start-select">开始时间</label>
            <select
              id="quiet-start-select"
              name="quietStart"
              className={`fieldSelect tabular${quietStart ? '' : ' isPlaceholder'}`}
              disabled={busy || loading || !state}
              value={quietStart}
              aria-invalid={quietSame || undefined}
              aria-describedby={quietSame ? 'quiet-hours-error' : undefined}
              onChange={(e) => setStart(e.target.value)}
            >
              <option value="">选开始</option>
              {quietTimeOptionsFor(quietStart).map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div className="fieldGroup">
            <label className="fieldLabel" htmlFor="quiet-end-select">结束时间</label>
            <select
              id="quiet-end-select"
              name="quietEnd"
              className={`fieldSelect tabular${quietEnd ? '' : ' isPlaceholder'}`}
              disabled={busy || loading || !state}
              value={quietEnd}
              aria-invalid={quietSame || undefined}
              aria-describedby={quietSame ? 'quiet-hours-error' : undefined}
              onChange={(e) => setEnd(e.target.value)}
            >
              <option value="">选结束</option>
              {quietTimeOptionsFor(quietEnd).map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>
        {quietSame && (
          <p id="quiet-hours-error" role="alert" className="fieldError">
            免打扰开始时间与结束时间不能相同。
          </p>
        )}
        <div className="actionRow">
          <button
            type="button"
            className="btnSecondary"
            disabled={busy || loading || !state || !quietStart || !quietEnd || quietSame}
            onClick={() =>
              void action(
                '/api/push/preferences',
                { quietStart: parseMinute(quietStart), quietEnd: parseMinute(quietEnd) },
                '免打扰已保存',
              )
            }
          >
            保存免打扰
          </button>
          <button
            type="button"
            className="btnGhost"
            disabled={busy || loading || !state || !quietEnabled}
            onClick={() =>
              void action(
                '/api/push/preferences',
                { quietStart: null, quietEnd: null },
                '免打扰已关闭',
              )
            }
          >
            关闭免打扰
          </button>
        </div>
      </div>

      {notice && (
        <p role="status" className={noticeTone === 'error' ? 'fieldError' : 'statusBanner'}>
          {notice}
        </p>
      )}

      <ConfirmDialog
        open={unbindDialogOpen}
        title="解除 WxPusher 通知绑定？"
        body="解除后你将不再收到发车、催促及预约提醒推送，后续可随时重新绑定 SPT。"
        confirmLabel="确认解除绑定"
        busy={busy || loading}
        onCancel={() => setUnbindDialogOpen(false)}
        onConfirm={() => {
          setUnbindDialogOpen(false);
          void action('/api/push/unbind', {}, '已解除绑定');
        }}
      />
    </section>
  );
}

type ReservationProps = {
  draft: ReservationDraft | null;
  onDraftConsumed: () => void;
  creation: ReservationCreation | null;
  onCreate: (request: ReservationCreateRequest | null) => Promise<void>;
  onChooseNewTime: () => void;
  now: number;
  clientClock?: number;
  me: string;
  members: { id: string; nickname: string }[];
  reservations: Reservation[];
  notice: string;
  game: GameTag;
  custom: string;
  candidates: Candidate[];
  busy: boolean;
  write: WriteFn;
};

export function ReservationPanel({
  draft,
  onDraftConsumed,
  creation,
  onCreate,
  onChooseNewTime,
  now: serverNow,
  clientClock,
  me,
  members,
  reservations,
  notice,
  game,
  custom,
  candidates,
  busy,
  write,
}: ReservationProps) {
  // If the panel unmounted, return to the exact outstanding request rather than a new default time.
  const carried = creation?.kind !== 'saved' ? creation?.attempt.request : undefined;
  const [from, setFrom] = useState<number | null>(carried?.from ?? null);
  const [duration, setDuration] = useState(carried ? carried.to - carried.from : 2);
  const [edit, setEdit] = useState<Reservation | null>(null);
  const [selectedGame, setGame] = useState<GameTag>(carried?.game ?? game);
  const [title, setTitle] = useState(carried?.title ?? custom);
  const [cancelTarget, setCancelTarget] = useState<Reservation | null>(null);
  const [conflictNotice, setConflictNotice] = useState(false);
  useEffect(() => {
    if (!draft) return;
    setEdit(null);
    setGame(draft.game);
    setTitle(draft.title);
    setFrom(draft.from);
    setDuration(2);
    setConflictNotice(false);
    onDraftConsumed();
  }, [draft, onDraftConsumed]);

  const [, setSlotTick] = useState(0);
  const currentTime = () => serverNow + (clientClock === undefined ? 0 : Math.max(0, performance.now() - clientClock));
  const now = currentTime();
  const start = Math.floor(now / 1800000) + 1;
  useEffect(() => {
    if (clientClock === undefined) return;
    const tick = () => setSlotTick(value => value + 1);
    const delay = start * 1800000 - (serverNow + Math.max(0, performance.now() - clientClock));
    const timer = setTimeout(tick, Math.max(1, Math.ceil(delay)));
    document.addEventListener('visibilitychange', tick);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', tick); };
  }, [start, serverNow, clientClock]);
  const firstDayStart = Math.floor((now + 7200000) / 86400000) * 48 - 4;
  const end = firstDayStart + 336;

  // Group available slots into 7 logical days (06:00–next day 06:00)
  const dayGroups = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const dayFrom = firstDayStart + i * 48;
      const dayTo = dayFrom + 48;
      const dateKey = slotToShanghaiParts(dayFrom).dateKey;
      const validSlots: number[] = [];
      for (let s = Math.max(start, dayFrom); s < Math.min(end, dayTo); s++) {
        validSlots.push(s);
      }
      return { dateKey, dayFrom, dayTo, slots: validSlots };
    }).filter((d) => d.slots.length > 0);
  }, [firstDayStart, start, end]);

  const effectiveFrom = from ?? start;
  const effectiveTo = effectiveFrom + duration;
  const staleStart = from !== null && (from < start || from >= end);

  const selectedDay =
    dayGroups.find((d) => effectiveFrom >= d.dayFrom && effectiveFrom < d.dayTo) ?? dayGroups[0];

  const latestEdit = edit && reservations.find(r => r.id === edit.id);
  const editUnavailable = !edit ? '' :
    !latestEdit || latestEdit.revision < edit.revision ? '暂未取得这条预约的最新状态。已保留你选的时间，请刷新后再试。' :
    latestEdit.state === 'cancelled' ? '这条预约已取消，不能继续改期。' :
    latestEdit.from_slot * 1800000 <= now ? '这条预约已开始，不能继续改期。' : '';
  // Polling can report a teammate's update. Keep the chosen time and require an
  // explicit decision before adopting the new version as the edit baseline.
  const newerEdit = edit && latestEdit && !editUnavailable && latestEdit.revision > edit.revision
    ? latestEdit : null;
  const unchangedEdit = edit && edit.from_slot === effectiveFrom && edit.to_slot === effectiveTo;
  const customMissing = !edit && selectedGame === 'custom' && !title.trim();
  const exceedsRange = effectiveTo > end;
  const conflict = reservations.find(r => r.id !== edit?.id && r.state !== 'cancelled' && r.from_slot < effectiveTo && r.to_slot > effectiveFrom);
  const createState = edit ? null : creation;
  const waitingForCreate = createState?.kind === 'sending' || createState?.kind === 'unknown';
  const createUnknown = createState?.kind === 'unknown' ? createState : null;
  const chooseNewTime = createState?.kind === 'choose-new';
  const needNewStart = chooseNewTime && (from === null || effectiveFrom === createState.attempt.request.from);
  const original = createState?.attempt.request;
  const canRetryOriginal = createUnknown && !createUnknown.retryUnavailable &&
    createUnknown.attempt.request.from * 1800000 > now && createUnknown.attempt.request.to <= end;
  const saved = createState?.kind === 'saved' ? createState : null;
  const savedRow = saved && reservations.find(r => r.id === saved.reservation.id);
  const currentSavedRow = saved && (savedRow && savedRow.revision >= saved.reservation.revision ? savedRow : saved.reservation);
  const selfConflict = Boolean(saved && conflict?.id === saved.reservation.id &&
    saved.attempt.request.from === effectiveFrom && saved.attempt.request.to === effectiveTo &&
    selectedGame === saved.attempt.request.game &&
    (selectedGame !== 'custom' || title.trim() === saved.attempt.request.title));
  const nextFreeStart = staleStart ? dayGroups.flatMap(day => day.slots).find(slot =>
    slot + duration <= end && !reservations.some(r => r.id !== edit?.id && r.state !== 'cancelled'
      && r.from_slot < slot + duration && r.to_slot > slot)) : undefined;
  const valid = !staleStart && !exceedsRange && !customMissing && !conflict &&
    !editUnavailable && !newerEdit && !unchangedEdit && !waitingForCreate && !needNewStart;

  function viewReservation(id: string) {
    const element = document.getElementById('reservation-' + id);
    element?.focus({ preventScroll: true });
    element?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    const submittedAt = currentTime();
    if (effectiveFrom * 1800000 <= submittedAt ||
        (latestEdit && latestEdit.from_slot * 1800000 <= submittedAt)) {
      setSlotTick(value => value + 1);
      return;
    }
    if (!edit) {
      setConflictNotice(false);
      if (from === null) setFrom(effectiveFrom);
      await onCreate({ game: selectedGame, title: title.trim(), from: effectiveFrom, to: effectiveTo });
      return;
    }
    const ok = await write(
      `/api/reservations/${edit.id}/change`,
      { revision: edit.revision, from: effectiveFrom, to: effectiveTo },
      true,
      `res-edit-${edit.id}`,
    );
    if (ok) { setEdit(null); setConflictNotice(false); }
    else setConflictNotice(true);
  }

  return (
    <section id="reservations" className="paper">
      <div className="cardHeaderRow">
        <h2 className="sectionHeading">提前预约</h2>
        <span className="badgeSoft">
          <CalendarCheck2 size={13} aria-hidden="true" />
          提前10分钟提醒
        </span>
      </div>
      <p className="helperText">三人均须确认，未取消的预约时间不可重叠。</p>
      {notice && <p role="status" className="helperText">{notice}</p>}

      {candidates.length > 0 && (
        <div className="quickChipRow">
          {candidates.slice(0, 3).map((c) => (
            <button
              key={`${c.nightId}:${c.firstStart}`}
              type="button"
              className="btnChipAccent tabular"
              onClick={() => {
                setFrom(c.firstStart);
                setDuration(Math.min(8, Math.max(1, c.availableUntil - c.firstStart)));
              }}
            >
              填入共同空闲：{formatSlotStamp(c.firstStart)}
            </button>
          ))}
        </div>
      )}

      <form id="reservation-form" className="subCard stackForm" onSubmit={(e) => void submit(e)}>
        <div className="cardHeaderRow">
          <h3 className="subHeading">{edit ? `变更预约 · ${edit.title}` : '发起新预约'}</h3>
          {edit && (
            <button type="button" className="btnGhostSm" disabled={busy} onClick={() => {
              setEdit(null);
              setConflictNotice(false);
            }}>
              取消编辑
            </button>
          )}
        </div>

        {!edit && (
          <div className="fieldGroup">
            <label className="fieldLabel" htmlFor="res-game-select">
              游戏
            </label>
            <select
              id="res-game-select"
              className="fieldSelect"
              value={selectedGame}
              onChange={(e) => setGame(e.target.value as GameTag)}
            >
              {Object.entries(GAME_LABELS).map(([g, label]) => (
                <option key={g} value={g}>
                  {label}
                </option>
              ))}
            </select>
            {selectedGame === 'custom' && (
              <>
                <input
                  aria-label="自定义游戏"
                  className="fieldInput"
                  placeholder="输入游戏名称"
                  maxLength={32}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
                {customMissing && <p className="fieldHint">请输入自定义游戏名称。</p>}
              </>
            )}
          </div>
        )}

        <div className="fieldGroup">
          <span className="fieldLabel">选择日期</span>
          <div className="pillTabs" role="group" aria-label="预约日期">
            {dayGroups.map((d) => {
              const active = selectedDay?.dateKey === d.dateKey;
              return (
                <button
                  key={d.dateKey}
                  type="button"
                  aria-pressed={active}
                  className={`pillTab tabular ${active ? 'isSelected' : ''}`}
                  onClick={() => setFrom(d.slots[0])}
                >
                  {formatNightShort(d.dateKey)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="twoColGrid">
          <label className="fieldGroup">
            <span className="fieldLabel">开始时间</span>
            <select
              className="fieldSelect tabular"
              value={effectiveFrom}
              onChange={(e) => setFrom(Number(e.target.value))}
            >
              {staleStart && <option value={effectiveFrom} disabled>{formatSlotStamp(effectiveFrom)}（已失效）</option>}
              {(selectedDay?.slots ?? []).map((s) => (
                <option key={s} value={s}>
                  {formatSlotInNight(s, selectedDay.dateKey)}
                </option>
              ))}
            </select>
          </label>

          <label className="fieldGroup">
            <span className="fieldLabel">预计时长</span>
            <select
              className="fieldSelect tabular"
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
            >
              {Array.from({ length: 16 }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  {(i + 1) / 2} 小时
                </option>
              ))}
            </select>
          </label>
        </div>

        {from === null && <p className="fieldHint">默认从下一个半小时开始，可自行选择时间。</p>}
        {staleStart && !waitingForCreate && <div role="status" className="stackForm">
          <p className="fieldError">原选时间 {formatSlotStamp(effectiveFrom)} 已失效，请重新选择。</p>
          {nextFreeStart !== undefined && <button type="button" className="btnGhostSm" onClick={() => setFrom(nextFreeStart)}>
            改选 {formatSlotStamp(nextFreeStart)}
          </button>}
        </div>}
        {!staleStart && conflict && !selfConflict && <div className="stackForm"><p role="alert" className="fieldError">这个时间已有预约</p><button type="button" className="btnGhostSm" onClick={() => viewReservation(conflict.id)}>查看该预约</button></div>}
        {createState?.kind === 'sending' && original && <p role="status" className="helperText">
          正在提交预约：{formatSlotStamp(original.from)} 至 {formatSlotStamp(original.to)}。
        </p>}
        {createUnknown && original && <div className="stackForm">
          <p role="status" className="helperText">
            尚未收到原预约回执，结果未知：{formatSlotStamp(original.from)} 至 {formatSlotStamp(original.to)}。
            {original.from * 1800000 <= now ? '原开始时间已到，不能重试创建。' :
              !canRetryOriginal ? '当前不能继续重试原预约。' : '可以重试同一个预约请求，不会改用其他时间。'}
            请先核对下方预约列表。
          </p>
          <div className="actionRow">
            {canRetryOriginal && <button type="button" className="btnSecondary" disabled={busy} onClick={() => {
              if (original.from * 1800000 <= currentTime()) {
                setSlotTick(value => value + 1);
                return;
              }
              void onCreate(null);
            }}>重试原预约</button>}
            <button type="button" className="btnGhostSm" disabled={busy} onClick={onChooseNewTime}>核对后另选时间</button>
          </div>
        </div>}
        {chooseNewTime && original && <p role="status" className="helperText">
          原预约（{formatSlotStamp(original.from)} 至 {formatSlotStamp(original.to)}）结果仍未知。
          请选择不同的开始时间，再发起新预约；这不会取消原请求。
        </p>}
        {currentSavedRow && <div className="stackForm">
          <p role="status" className="statusBanner">
            {currentSavedRow.state === 'cancelled' ? '原预约已发起，现已取消' :
              currentSavedRow.state === 'confirmed' ? '已发起预约，三人已确认' :
              currentSavedRow.from_slot * 1800000 > now ? '已发起预约，待队友确认' : '已发起预约'}：
            {currentSavedRow.title}，{formatSlotStamp(currentSavedRow.from_slot)} 至 {formatSlotStamp(currentSavedRow.to_slot)}。
          </p>
          {savedRow && <div className="actionRow">
            <button type="button" className="btnGhostSm" onClick={() => viewReservation(savedRow.id)}>查看预约</button>
          </div>}
        </div>}
        {editUnavailable && <p role="status" className="fieldError">{editUnavailable}</p>}
        {newerEdit && (
          <div className="stackForm">
            <p role="status" className="fieldHint">
              预约已有更新。最新时间：{formatSlotStamp(newerEdit.from_slot)} 至 {formatSlotStamp(newerEdit.to_slot)}，
              {newerEdit.r1 + newerEdit.r2 + newerEdit.r3} 人已确认。你选的改期时段已保留。
            </p>
            <button type="button" className="btnGhostSm" disabled={busy} onClick={() => {
              setEdit(newerEdit);
              setConflictNotice(false);
            }}>
              按最新状态继续改期
            </button>
          </div>
        )}
        {!editUnavailable && !newerEdit && unchangedEdit && !staleStart &&
          <p className="fieldHint">起止时间没有变化，无需提交改期。</p>}
        {edit && conflictNotice && !conflict && !newerEdit && !editUnavailable && (
          <p role="status" className="helperText">提交未成功，已保留你选的时间。可刷新小队数据后重试。</p>
        )}
        {exceedsRange && <p className="fieldError">结束时间超出了未来 7 天范围，请缩短时长或提前开始时间。</p>}

        <button type="submit" className="btnPrimary btnFull" disabled={busy || !valid}>
          {edit ? '提交改期（其他两人需重新确认）' : chooseNewTime ? '发起新预约' : '发起预约'}
        </button>
      </form>

      {reservations.length > 0 && (
        <div className="stackGroup">
          {reservations.map((r) => {
            const myConfirmed = Boolean(me === 'm1' ? r.r1 : me === 'm2' ? r.r2 : r.r3);
            const canAct = r.state !== 'cancelled' && r.from_slot * 1800000 > now;
            return (
              <div id={`reservation-${r.id}`} className="subCard reservationCard" key={r.id} tabIndex={-1}>
                <div className="cardHeaderRow">
                  <strong className="subCardTitle">{r.title}</strong>
                  <span
                    className={
                      r.state === 'confirmed'
                        ? 'badgeSuccess'
                        : r.state === 'cancelled'
                          ? 'badgeMuted'
                          : 'badgeAmber'
                    }
                  >
                    {r.state === 'confirmed'
                      ? '三人已确认'
                      : r.state === 'cancelled'
                        ? '已取消'
                        : '待确认'}
                  </span>
                </div>
                <p className="subCardTime tabular">
                  {formatSlotStamp(r.from_slot)} – {formatSlotStamp(r.to_slot)}
                </p>
                <div className="memberConfirmRow">
                  {members.map((m) => {
                    const ok = Boolean(m.id === 'm1' ? r.r1 : m.id === 'm2' ? r.r2 : r.r3);
                    return (
                      <span key={m.id} className={`confirmPill ${ok ? 'isConfirmed' : ''}`}>
                        {m.nickname} · {ok ? '已确认' : '待确认'}
                      </span>
                    );
                  })}
                </div>
                {canAct && (
                  <div className="actionRow">
                    {r.state === 'pending' && !myConfirmed && (
                      <button
                        type="button"
                        className="btnPrimary"
                        disabled={busy}
                        onClick={() =>
                          void write(
                            `/api/reservations/${r.id}/confirm`,
                            { revision: r.revision },
                            true,
                            `res-confirm-${r.id}`,
                          )
                        }
                      >
                        确认参加
                      </button>
                    )}
                    <button
                      type="button"
                      className="btnSecondary"
                        disabled={busy || edit?.id === r.id}
                      onClick={() => {
                        setEdit(r);
                        setFrom(r.from_slot);
                        setDuration(r.to_slot - r.from_slot);
                        setConflictNotice(false);
                        document.getElementById('reservation-form')?.scrollIntoView?.({
                          behavior: 'smooth',
                          block: 'start',
                        });
                      }}
                    >
                      改期
                    </button>
                    <button
                      type="button"
                      className="btnDangerOutline"
                      disabled={busy}
                      onClick={() => setCancelTarget(r)}
                    >
                      取消预约
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="取消此次预约？"
        body={
          cancelTarget
            ? `取消「${cancelTarget.title}」（${formatSlotStamp(cancelTarget.from_slot)}）后会通知全部三位成员。`
            : ''
        }
        confirmLabel="确认取消预约"
        busy={busy}
        onCancel={() => setCancelTarget(null)}
        onConfirm={() => {
          const target = cancelTarget;
          setCancelTarget(null);
          if (target) {
            void write(
              `/api/reservations/${target.id}/cancel`,
              { revision: target.revision },
                true,
              `res-cancel-${target.id}`,
            );
          }
        }}
      />
    </section>
  );
}

const DAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const ORDERED_DAYS = [1, 2, 3, 4, 5, 6, 0];

function formatTemplateClock(slot: number) {
  const h = 6 + Math.floor(slot / 2);
  return `${h >= 24 ? '次日 ' : ''}${String(h % 24).padStart(2, '0')}:${slot % 2 ? '30' : '00'}`;
}

export function WeeklyTemplate({
  member,
  now,
  busy,
  visible,
  write,
}: {
  member: { schedule_revision: number; template?: WeekSpan[]; overrideDays?: number[] };
  now: number;
  busy: boolean;
  visible: boolean;
  write: WriteFn;
}) {
  const [localDraft, setLocalDraft] = useState<{ base: number; spans: WeekSpan[] } | null>(null);
  const [activeDay, setActiveDay] = useState<number>(1);
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  // Clean controls show the confirmed template directly. Mirroring it via
  // an effect would unlock stale, unnormalized spans for one commit on save.
  const draft = localDraft?.spans ?? member.template ?? [];
  const base = localDraft?.base ?? member.schedule_revision;
  const dirty = localDraft !== null;

  function changeDraft(update: (old: WeekSpan[]) => WeekSpan[]) {
    if (savingRef.current) return;
    setNotice('');
    setLocalDraft(old => ({
      base: old?.base ?? member.schedule_revision,
      spans: update(old?.spans ?? member.template ?? []),
    }));
  }

  function editSpan(i: number, key: 'from' | 'to', value: number) {
    changeDraft((old) => old.map((x, j) => (i === j ? { ...x, [key]: value } : x)));
  }

  function discardDraft() {
    if (savingRef.current) return;
    setLocalDraft(null);
    setNotice('');
  }

  const conflict = dirty && base !== member.schedule_revision;
  const hasInvalidSpan = draft.some((x) => x.to <= x.from);

  async function save() {
    if (!dirty || conflict || hasInvalidSpan || busy || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      if (await write('/api/schedule/template', { revision: base, template: draft }, true, 'save-weekly')) {
        setLocalDraft(null);
        setNotice('周模板已保存；已有单日临时修改保持不变。');
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  if (!visible) return null;

  const start = Math.floor((now + 7200000) / 86400000) * 48 - 4;
  const activeOverrides = (member.overrideDays || []).filter(
    (day) => day >= start && day < start + 336,
  );

  const activeDaySpans = draft
    .map((span, idx) => ({ span, idx }))
    .filter((item) => item.span.day === activeDay);

  return (
    <section className="paper">
      <div className="cardHeaderRow">
        <h2 className="sectionHeading">每周空闲模板</h2>
        <span className="badgeSoft tabular">已设 {draft.length} 段</span>
      </div>
      <p className="helperText">按周自动填充未来七天；单日临时修改优先于模板。</p>

      {conflict && <p className="warning">日程或模板版本已更新（可能因刚保存上方单日日程或其他设备修改），请先放弃本地草稿再重新编辑。</p>}

      <details className="disclosureInner">
        <summary className="disclosureSummaryInner">
          <span>展开编辑每周模板</span>
          <ChevronDown size={17} className="disclosureChevron" aria-hidden="true" />
        </summary>

        <div className="stackForm disclosureContentInner">
          <div className="pillTabs" role="group" aria-label="选择星期">
            {ORDERED_DAYS.map((day) => {
              const count = draft.filter((x) => x.day === day).length;
              const active = activeDay === day;
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={active}
                  className={`pillTab ${active ? 'isSelected' : ''}`}
                  onClick={() => setActiveDay(day)}
                >
                  <span>{DAY_LABELS[day]}</span>
                  {count > 0 && <span className="pillDot" aria-hidden="true" />}
                </button>
              );
            })}
          </div>

          <div className="templateDayBox stackForm">
            <div className="cardHeaderRow">
              <strong className="subCardTitle">{DAY_LABELS[activeDay]}固定空闲</strong>
              <button
                type="button"
                className="btnGhostSm"
                disabled={saving || draft.length >= 56}
                onClick={() => changeDraft((old) => [...old, { day: activeDay, from: 28, to: 32 }])}
              >
                <Plus size={14} aria-hidden="true" />
                <span>添加时段</span>
              </button>
            </div>

            {activeDaySpans.length === 0 ? (
              <p className="helperText">{DAY_LABELS[activeDay]}暂未配置固定空闲时段。</p>
            ) : (
              activeDaySpans.map(({ span, idx }, pos) => (
                <div key={idx} className="templateSpanCard">
                  <div className="templateSpanHead">
                    <span className="fieldHint">时段 {pos + 1}</span>
                    <button
                      type="button"
                      className="btnGhostSm"
                      aria-label="删除该时段"
                      disabled={saving}
                      onClick={() => changeDraft((old) => old.filter((_, j) => j !== idx))}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      <span>删除</span>
                    </button>
                  </div>
                  <div className="templateSpanRow">
                    <select
                      aria-label={`${DAY_LABELS[activeDay]}开始时间`}
                      className="fieldSelect tabular"
                      value={span.from}
                      disabled={saving}
                      onChange={(e) => editSpan(idx, 'from', Number(e.target.value))}
                    >
                      {Array.from({ length: 48 }, (_, n) => (
                        <option key={n} value={n}>
                          {formatTemplateClock(n)}
                        </option>
                      ))}
                    </select>
                    <span className="rangeDash" aria-hidden="true">
                      至
                    </span>
                    <select
                      aria-label={`${DAY_LABELS[activeDay]}结束时间`}
                      className="fieldSelect tabular"
                      value={span.to}
                      disabled={saving}
                      onChange={(e) => editSpan(idx, 'to', Number(e.target.value))}
                    >
                      {Array.from({ length: 48 }, (_, n) => (
                        <option key={n + 1} value={n + 1}>
                          {formatTemplateClock(n + 1)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))
            )}
          </div>

          {hasInvalidSpan && <p className="fieldError">存在结束时间早于或等于开始时间的时段，请先修正。</p>}

          <div className="actionRow">
            <button
              type="button"
              className="btnPrimary"
              disabled={busy || saving || !dirty || conflict || hasInvalidSpan}
              onClick={() => void save()}
            >
              {saving ? '正在保存周模板…' : '保存周模板'}
            </button>
            {dirty && (
              <button
                type="button"
                className="btnGhost"
                disabled={saving}
                onClick={discardDraft}
              >
                放弃草稿
              </button>
            )}
          </div>
        </div>
      </details>

      {activeOverrides.length > 0 && (
        <div className="overrideGroup">
          <p className="fieldLabel">单日临时修改（点击恢复周模板）</p>
          <div className="quickChipRow">
            {activeOverrides.map((day) => (
              <button
                key={day}
                type="button"
                className="btnChip tabular"
                disabled={busy}
                onClick={() =>
                  void write(
                    '/api/schedule/reset-day',
                    { day, revision: member.schedule_revision },
                    true,
                    `reset-day-${day}`,
                  )
                }
              >
                {formatNightShort(slotToShanghaiParts(day).dateKey)} 恢复模板
              </button>
            ))}
          </div>
        </div>
      )}

      {notice && (
        <p role="status" className="statusBanner">
          {notice}
        </p>
      )}
    </section>
  );
}

export function VersionSettings({ token, apiBase, memberId }: { token: string; apiBase: string; memberId: string }) {
  const current = appVersion;
  const [reportId, setReportId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);

  async function check() {
    const started = performance.now();
    setBusy(true);
    setUrl('');
    setNotice('');
    setReportId(null);
    try {
      const d = await apiRequest<{available: boolean; versionCode: number; version: string; url?: string}>(
        apiBase, '/api/version', token,
      );
      const parts = current.split('.').map(Number);
      const code = parts[0] * 1000000 + parts[1] * 1000 + parts[2];
      if (d?.available === false) {
        setNotice('尚无正式签名发布版。');
      } else if (d?.available !== true || !Number.isSafeInteger(d.versionCode) ||
        typeof d.version !== 'string' || !d.version || typeof d.url !== 'string' ||
        !d.url.startsWith('https://github.com/rainy256/qidongapp/releases/download/')) {
        throw new SyntaxError('invalid_version_response');
      } else if (d.versionCode > code) {
        setNotice(`发现新版本 ${d.version}`);
        setUrl(d.url);
      } else {
        setNotice('当前已是最新版本。');
      }
    } catch (error) {
      const details = errorDetails('check_update', error, started);
      const id = queueFeedback(apiBase, token, memberId, details);
      setReportId(id);
      const detail = details.reason === 'offline' ? '设备离线'
        : details.reason.startsWith('release_') ? '暂时无法读取 GitHub 发布信息'
        : formatErrorMessage(error);
      setNotice(`检查更新失败，${detail}。${id ? '' : '反馈暂时无法保存在本机。'}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="paper">
      <div className="cardHeaderRow">
        <h2 className="sectionHeading">版本更新</h2>
        <span className="badgeSoft tabular">v{current}</span>
      </div>
      <div className="actionRow">
        <button type="button" className="btnSecondary" disabled={busy} onClick={() => void check()}>
          <RefreshCw size={15} aria-hidden="true" />
          <span>{busy ? '检查中…' : '检查更新'}</span>
        </button>
        {url && (
          <a className="btnPrimary linkBtn" href={url} target="_blank" rel="noreferrer">
            <Download size={15} aria-hidden="true" />
            <span>下载正式签名 APK</span>
          </a>
        )}
      </div>
      {notice && (
        <p role="status" className="statusBanner">
          {notice}
        </p>
      )}
      {reportId && <FeedbackReceipt memberId={memberId} id={reportId} />}
    </section>
  );
}
