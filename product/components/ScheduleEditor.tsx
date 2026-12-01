import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import {
  AlertSoftIcon,
  ArrowSoftIcon,
  BoardedTicketIcon,
  BoltQuickIcon,
  CheckSoftIcon,
  InfoSoftIcon,
  MoonDreamIcon,
  PlusPillIcon,
  StarGlintIcon,
  TrashSoftIcon,
} from '../../src/original/components/AppIcons';
import styles from '../../src/original/components/NightEditor.module.css';
import {
  computeDraftFeedback,
  computeOthersSlotAvailability,
  formatMemberAvailabilityLines,
  normalizePicks,
  recommend,
} from '../../src/original/domain/recommend';
import {
  formatDuration,
  formatNightShort,
  formatSlotInNight,
  formatSpanInNight,
} from '../../src/original/domain/time';
import type { Answer, Night, Pick, RoomSnapshot, Slot, Span } from '../../src/original/domain/types';
import { OverlapTimeline } from './OverlapTimeline';
import type { WatchMemberTrack } from './WatchScheduleDial';
import { ConfirmDialog } from './ConfirmDialog';
import { bestFutureSpan, preserveElapsedPicks } from './overlap-layout.mjs';

const DAY_WK_CHARS = ['日', '一', '二', '三', '四', '五', '六'] as const;

function parseDayBadge(dateKey: string, idx: number) {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return { wk: formatNightShort(dateKey), num: '' };
  }
  const [y, m, d] = parts;
  const wk = idx === 0 ? '今' : DAY_WK_CHARS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return { wk, num: String(d) };
}

type DraftSegment = {
  from: Slot | null;
  to: Slot | null;
};

export type ScheduleSaveError =
  | { message: string; isConflict: false; rejectedWindowStart?: number }
  | { message: string; isConflict: true; rejectedRevision: number };

type ScheduleEditorProps = Readonly<{
  visible: boolean;
  isDirty: boolean;
  setIsDirty: (dirty: boolean) => void;
  snapshot: RoomSnapshot;
  explicitlyUnavailable: boolean;
  earliestStart: Slot;
  nowMs?: number;
  squadMembers?: readonly { id: string; nickname: string }[];
  overrideDays?: readonly number[];
  windowProjectionReady?: boolean;
  isSaving: boolean;
  saveError: ScheduleSaveError | null;
  onSave: (answer: Answer, revision: number, unavailable: boolean, windowStart: Slot) => Promise<boolean>;
  onRefreshLatest: (rejectedRevision?: number) => Promise<{ revision: number } | false>;
  onClearError: () => void;
  onExitToHome?: () => void;
}>;

function buildDraftMap(nights: readonly Night[], picks: readonly Pick[]): Record<string, DraftSegment[]> {
  const map: Record<string, DraftSegment[]> = {};
  for (const n of nights) {
    const nightPicks = picks
      .filter((p) => p.nightId === n.id)
      .map((p) => ({ from: p.from, to: p.to }));
    map[n.id] = nightPicks.length > 0 ? nightPicks : [{ from: null, to: null }];
  }
  return map;
}

function flattenDraftPicks(nights: readonly Night[], draftMap: Record<string, DraftSegment[]>): Pick[] {
  const list: Pick[] = [];
  for (const night of nights) {
    const segs = draftMap[night.id] ?? [];
    for (const seg of segs) {
      if (seg.from !== null && seg.to !== null && seg.to > seg.from) {
        list.push({ nightId: night.id, from: seg.from, to: seg.to });
      }
    }
  }
  return list;
}

function pickInitialNightId(snapshot: RoomSnapshot, earliestStart: Slot): string {
  const recs = recommend({
    nights: snapshot.nights,
    targetPlayers: snapshot.targetPlayers,
    durationSlots: snapshot.durationSlots,
    earliestStart,
    submissions: snapshot.submissions,
  });
  if (recs.length > 0) return recs[0].nightId;

  const mySub = snapshot.viewer.memberId
    ? snapshot.submissions.find((s) => s.memberId === snapshot.viewer.memberId)
    : undefined;
  if (mySub?.answer.kind === 'available' && mySub.answer.picks.length > 0) {
    const myNight = snapshot.nights.find(
      (n) => mySub.answer.kind === 'available' && mySub.answer.picks.some((p) => p.nightId === n.id),
    );
    if (myNight) return myNight.id;
  }

  return snapshot.nights[0]?.id ?? '';
}

export function ScheduleEditor({
  visible,
  isDirty,
  setIsDirty,
  snapshot,
  explicitlyUnavailable,
  earliestStart,
  nowMs,
  squadMembers,
  overrideDays,
  windowProjectionReady = true,
  isSaving,
  saveError,
  onSave,
  onRefreshLatest,
  onClearError,
  onExitToHome,
}: ScheduleEditorProps) {
  const overrideDaySet = useMemo(() => new Set(overrideDays ?? []), [overrideDays]);
  const mySubmission = useMemo(
    () =>
      snapshot.viewer.memberId
        ? snapshot.submissions.find((s) => s.memberId === snapshot.viewer.memberId)
        : undefined,
    [snapshot.submissions, snapshot.viewer.memberId],
  );

  const [activeNightId, setActiveNightId] = useState<string>(() =>
    pickInitialNightId(snapshot, earliestStart),
  );
  const [isEditing, setIsEditing] = useState<boolean>(
    !mySubmission,
  );
  const [draftMode, setDraftMode] = useState<'available' | 'unavailable'>(
    explicitlyUnavailable || mySubmission?.answer.kind === 'unavailable' ? 'unavailable' : 'available',
  );
  const [draftByNight, setDraftByNight] = useState<Record<string, DraftSegment[]>>(() =>
    buildDraftMap(
      snapshot.nights,
      mySubmission?.answer.kind === 'available' ? mySubmission.answer.picks : [],
    ),
  );
  const [validationMsg, setValidationMsg] = useState<string | null>(null);
  const draftRevision = useRef<number | null>(null);
  const [confirmReload, setConfirmReload] = useState(false);
  const [pendingDiscard, setPendingDiscard] = useState<'cancel' | 'home' | null>(null);
  const [reloadTarget, setReloadTarget] = useState<number | 'reading' | null>(null);
  const reloading = reloadTarget !== null;

  const [windowNotice, setWindowNotice] = useState('');
  const [windowReview, setWindowReview] = useState<'bulk' | 'rejected' | null>(null);
  const [replacement, setReplacement] = useState<{ nightId: string; span: Span; revision: number } | null>(null);
  const windowStart = snapshot.nights[0]?.from;
  const [draftWindowStart, setDraftWindowStart] = useState(windowProjectionReady ? windowStart : undefined);
  const windowNeedsRebase = draftWindowStart !== windowStart || !windowProjectionReady;
  const rejectedWindowStart = saveError && !saveError.isConflict ? saveError.rejectedWindowStart : undefined;
  const windowRejected = rejectedWindowStart !== undefined;
  const windowSaveBlocked = windowNeedsRebase || windowRejected || windowReview !== null;
  const draftRevisionChanged = isDirty && draftRevision.current !== snapshot.viewer.mineRevision;
  const syncKey = `${snapshot.id}:${snapshot.viewer.memberId ?? 'guest'}:${snapshot.viewer.mineRevision}:${explicitlyUnavailable}`;
  const lastSyncedKey = useRef<string>(syncKey);

  useEffect(() => {
    if (!visible) {
      setReplacement(null);
      setConfirmReload(false);
      setPendingDiscard(null);
    }
  }, [visible]);

  useEffect(() => {
    if (!windowProjectionReady) return;
    const rolled = draftWindowStart !== windowStart;
    if (!isDirty || rolled) {
      const saved = buildDraftMap(snapshot.nights, mySubmission?.answer.kind === 'available' ? mySubmission.answer.picks : []);
      if (isDirty) {
        // Night IDs are absolute Shanghai dates. The incoming day starts with its server schedule.
        setDraftByNight(previous => Object.fromEntries(snapshot.nights.map(n => [n.id, previous[n.id] ?? saved[n.id]])));
        setWindowNotice('七天日期已更新。已移出范围的日期已移除，其余日期的草稿已保留。');
        setWindowReview(current => current === 'rejected' ? current : draftMode === 'unavailable' ? 'bulk' : null);
        setReplacement(null);
      } else if (rolled || syncKey !== lastSyncedKey.current) {
        lastSyncedKey.current = syncKey;
        draftRevision.current = null;
        setDraftByNight(saved);
        setDraftMode(explicitlyUnavailable || mySubmission?.answer.kind === 'unavailable' ? 'unavailable' : 'available');
        setWindowNotice('');
        setWindowReview(null);
      }
      setDraftWindowStart(windowStart);
      setActiveNightId(current => snapshot.nights.some(n => n.id === current) ? current : snapshot.nights[0]?.id ?? '');
    }
  }, [snapshot, draftWindowStart, windowStart, windowProjectionReady, mySubmission, explicitlyUnavailable, isDirty, draftMode, syncKey]);

  useEffect(() => {
    if (rejectedWindowStart === undefined || windowStart === undefined || windowStart <= rejectedWindowStart || windowNeedsRebase) return;
    // A normal poll may arrive before the rejected write does. Either order
    // needs the same explicit review, without replacing the draft's revision.
    setWindowReview('rejected');
    setWindowNotice('七天日期已更新。仍在范围内的草稿已保留，新日期按最新日程填写。请核对后再保存。');
    onClearError();
  }, [rejectedWindowStart, windowStart, windowNeedsRebase, onClearError]);

  const activeNight =
    snapshot.nights.find((n) => n.id === activeNightId) ?? snapshot.nights[0] ?? null;

  const allDraftPicks = useMemo(
    () => flattenDraftPicks(snapshot.nights, draftByNight),
    [snapshot.nights, draftByNight],
  );

  const activeSegments = activeNight
    ? (draftByNight[activeNight.id] ?? [{ from: null, to: null }])
    : [];

  const activeDraftSpans: Span[] = activeSegments
    .filter((s): s is { from: Slot; to: Slot } => s.from !== null && s.to !== null && s.to > s.from)
    .map((s) => ({ from: s.from, to: s.to }));

  const effectiveSubmissions = useMemo(() => {
    if (isEditing) {
      const others = snapshot.submissions.filter((s) => s.memberId !== snapshot.viewer.memberId);
      if (draftMode === 'available') {
        const normalized = normalizePicks(allDraftPicks, snapshot.nights);
        if (normalized.length > 0) {
          return [
            ...others,
            {
              memberId: snapshot.viewer.memberId ?? '__draft_me__',
              nickname: mySubmission?.nickname ?? '我',
              answer: { kind: 'available' as const, picks: normalized },
              updatedAt: snapshot.syncedAt,
            },
          ];
        }
      }
      return others;
    }
    return snapshot.submissions;
  }, [
    allDraftPicks,
    draftMode,
    isEditing,
    mySubmission?.nickname,
    snapshot.nights,
    snapshot.submissions,
    snapshot.syncedAt,
    snapshot.viewer.memberId,
  ]);

  const combinedCells = useMemo(() => {
    if (!activeNight) return [];
    return computeOthersSlotAvailability(activeNight, effectiveSubmissions, null);
  }, [activeNight, effectiveSubmissions]);

  const othersCells = useMemo(() => {
    if (!activeNight) return [];
    return computeOthersSlotAvailability(activeNight, snapshot.submissions, snapshot.viewer.memberId);
  }, [activeNight, snapshot.submissions, snapshot.viewer.memberId]);

  const quickJoinSpan = useMemo(() => bestFutureSpan(othersCells, earliestStart), [othersCells, earliestStart]);

  const peakByNight = useMemo(() => {
    const map = new Map<string, number>();
    for (const night of snapshot.nights) {
      const cells = computeOthersSlotAvailability(night, effectiveSubmissions, null);
      const peak = cells.filter(c => c.slot >= earliestStart).reduce((max, c) => Math.max(max, c.count), 0);
      map.set(night.id, peak);
    }
    return map;
  }, [effectiveSubmissions, snapshot.nights, earliestStart]);

  const bestActiveNightCandidate = useMemo(() => {
    if (!activeNight) return null;
    const recs = recommend({
      nights: [activeNight],
      targetPlayers: snapshot.targetPlayers,
      durationSlots: snapshot.durationSlots,
      earliestStart,
      submissions: effectiveSubmissions,
    });
    return recs[0] ?? null;
  }, [
    activeNight,
    earliestStart,
    effectiveSubmissions,
    snapshot.durationSlots,
    snapshot.targetPlayers,
  ]);

  const feedback = useMemo(() => {
    if (!isEditing) return null;
    return computeDraftFeedback(snapshot, allDraftPicks, draftMode, isDirty, earliestStart);
  }, [
    allDraftPicks,
    draftMode,
    earliestStart,
    isEditing,
    isDirty,
    snapshot,
  ]);

  const mySavedActiveSpans: Span[] = useMemo(() => {
    if (!activeNight || mySubmission?.answer.kind !== 'available') return [];
    return mySubmission.answer.picks
      .filter((p) => p.nightId === activeNight.id)
      .map((p) => ({ from: p.from, to: p.to }));
  }, [activeNight, mySubmission]);

  const watchTracks = useMemo<WatchMemberTrack[]>(() => {
    if (!activeNight) return [];
    const viewerId = snapshot.viewer.memberId ?? '__draft_me__';
    const subById = new Map(effectiveSubmissions.map((s) => [s.memberId, s]));
    const roster: { id: string; nickname: string; isMe: boolean }[] = [];

    if (squadMembers && squadMembers.length > 0) {
      const meMember = squadMembers.find((m) => m.id === viewerId);
      const others = squadMembers.filter((m) => m.id !== viewerId);
      if (meMember) roster.push({ ...meMember, isMe: true });
      for (const o of others) roster.push({ ...o, isMe: false });
    } else {
      const meSub = subById.get(viewerId);
      roster.push({ id: viewerId, nickname: meSub?.nickname ?? '我', isMe: true });
      for (const s of effectiveSubmissions) {
        if (s.memberId !== viewerId) {
          roster.push({ id: s.memberId, nickname: s.nickname, isMe: false });
        }
      }
    }

    // Order as [Me (inner rose / Hour), Member C (middle amber / Minute), Member B (outer violet / Second)]
    const ordered = roster.length >= 3 ? [roster[0], roster[2], roster[1]] : roster;

    return ordered.slice(0, 3).map((m) => {
      const sub = subById.get(m.id);
      const picks =
        sub?.answer.kind === 'available'
          ? sub.answer.picks.filter((p) => p.nightId === activeNight.id)
          : [];
      const slots48 = Array.from({ length: 48 }, (_, offset) => {
        const slot = activeNight.from + offset;
        return picks.some((p) => slot >= p.from && slot < p.to);
      });
      return { id: m.id, nickname: m.nickname, isMe: m.isMe, slots48 };
    });
  }, [activeNight, effectiveSubmissions, snapshot.viewer.memberId, squadMembers]);

  const jumpToTodayNight = useCallback(() => {
    const first = snapshot.nights[0];
    if (first) setActiveNightId(first.id);
  }, [snapshot.nights]);

  const markDirty = () => {
    if (draftRevision.current === null) draftRevision.current = snapshot.viewer.mineRevision;
    setIsDirty(true);
    setValidationMsg(null);
    if (!windowRejected) onClearError();
  };

  const updateSegment = (segIdx: number, field: 'from' | 'to', rawValue: string) => {
    if (!activeNight) return;
    markDirty();
    const parsed = rawValue === '' ? null : Number(rawValue);
    setDraftByNight((prev) => {
      const current = [...(prev[activeNight.id] ?? [{ from: null, to: null }])];
      const seg = { ...(current[segIdx] ?? { from: null, to: null }) };
      if (field === 'from') {
        seg.from = parsed;
        if (parsed !== null && (seg.to === null || seg.to <= parsed)) {
          seg.to = Math.min(activeNight.to, parsed + snapshot.durationSlots);
        }
      } else {
        seg.to = parsed;
      }
      current[segIdx] = seg;
      return { ...prev, [activeNight.id]: current };
    });
  };

  const replaceActiveDay = (span: Span) => {
    if (!activeNight) return;
    const from = Math.max(span.from, earliestStart);
    if (from >= span.to) return;
    markDirty();
    setDraftMode('available');
    setDraftByNight((prev) => ({
      ...prev,
      [activeNight.id]: [{ from, to: span.to }],
    }));
  };

  const applyQuickSpan = (span: Span) => {
    if (!activeNight) return;
    const from = Math.max(span.from, earliestStart);
    if (from >= span.to) return;
    const existing = activeSegments.filter(segment => segment.from !== null || segment.to !== null);
    if (existing.length === 1 && activeSegments.length === 1 && existing[0].from === from && existing[0].to === span.to) return;
    if (existing.length) {
      setReplacement({ nightId: activeNight.id, span: { from, to: span.to }, revision: snapshot.viewer.mineRevision });
    } else {
      replaceActiveDay(span);
    }
  };

  const addSecondSegment = () => {
    if (!activeNight) return;
    markDirty();
    setDraftByNight((prev) => {
      const current = prev[activeNight.id] ?? [];
      if (current.length >= 2) return prev;
      return { ...prev, [activeNight.id]: [...current, { from: null, to: null }] };
    });
  };

  const removeSegment = (segIdx: number) => {
    if (!activeNight) return;
    markDirty();
    setDraftByNight((prev) => {
      const current = [...(prev[activeNight.id] ?? [])];
      current.splice(segIdx, 1);
      return {
        ...prev,
        [activeNight.id]: current.length > 0 ? current : [{ from: null, to: null }],
      };
    });
  };

  const toggleUnavailable = () => {
    markDirty();
    setWindowReview(current => current === 'bulk' ? null : current);
    setDraftMode((prev) => (prev === 'unavailable' ? 'available' : 'unavailable'));
  };

  const cancelEditing = useCallback(() => {
    draftRevision.current = null;
    lastSyncedKey.current = syncKey;
    setIsEditing(false);
    setIsDirty(false);
    setWindowNotice('');
    setWindowReview(null);
    setReplacement(null);
    setValidationMsg(null);
    onClearError();
    setDraftMode(explicitlyUnavailable || mySubmission?.answer.kind === 'unavailable' ? 'unavailable' : 'available');
    setDraftByNight(
      buildDraftMap(
        snapshot.nights,
        mySubmission?.answer.kind === 'available' ? mySubmission.answer.picks : [],
      ),
    );
  }, [explicitlyUnavailable, mySubmission, onClearError, setIsDirty, snapshot.nights, syncKey]);

  const SAVING_BACK_MSG = '正在保存日程，请稍候…';

  const backStateRef = useRef({
    visible,
    isSaving,
    reloading,
    isDirty,
    isEditing,
    hasSubmission: Boolean(mySubmission),
    cancelEditing,
  });
  backStateRef.current = {
    visible,
    isSaving,
    reloading,
    isDirty,
    isEditing,
    hasSubmission: Boolean(mySubmission),
    cancelEditing,
  };

  const interceptBack = visible && (isSaving || reloading || isDirty || (isEditing && Boolean(mySubmission)));
  useEffect(() => {
    if (!interceptBack) return;
    const handleBack = (e: Event) => {
      const current = backStateRef.current;
      if (
        !current.visible ||
        (!current.isSaving &&
          !current.reloading &&
          !current.isDirty &&
          !(current.isEditing && current.hasSubmission))
      ) {
        return;
      }
      e.preventDefault();
      if (current.isSaving || current.reloading) {
        setValidationMsg(SAVING_BACK_MSG);
        return;
      }
      if (current.isDirty) {
        setPendingDiscard(current.hasSubmission ? 'cancel' : 'home');
      } else if (current.isEditing && current.hasSubmission) {
        current.cancelEditing();
      }
    };
    window.addEventListener('qidong:back', handleBack);
    return () => window.removeEventListener('qidong:back', handleBack);
  }, [interceptBack]);

  useEffect(() => {
    if (!isSaving && !reloading) {
      setValidationMsg((prev) => (prev === SAVING_BACK_MSG ? null : prev));
    }
  }, [isSaving, reloading]);

  const handleSave = async () => {
    if (isSaving || reloading || windowSaveBlocked || windowStart === undefined) return;
    if (draftMode === 'available') {
      const incomplete = Object.values(draftByNight).flat().some(s =>
        (s.from === null) !== (s.to === null) || (s.from !== null && s.to !== null && s.to <= s.from));
      if (incomplete) {
        setValidationMsg('有时间段未选完整或结束早于开始，请检查后保存。');
        return;
      }
    }
    // Hiding elapsed slots is display-only. Preserve elapsed portions of the saved schedule,
    // even if the user marks all future slots unavailable.
    const oldPicks = mySubmission?.answer.kind === 'available' ? mySubmission.answer.picks : [];
    const { history, future, picks } = preserveElapsedPicks(oldPicks, allDraftPicks, earliestStart, draftMode === 'unavailable');
    const normalized = normalizePicks(picks, snapshot.nights);
    if (draftMode === 'available' && !future.length && !history.length) {
      setValidationMsg('请先选择未来空闲时间，或标记都没空。');
      return;
    }
    const answer: Answer = normalized.length ? { kind: 'available', picks: normalized } : { kind: 'unavailable' };
    const ok = await onSave(answer, draftRevision.current ?? snapshot.viewer.mineRevision, draftMode === 'unavailable', windowStart);
    if (ok) {
      draftRevision.current = null;
      setIsDirty(false);
      setPendingDiscard(null);
      setWindowNotice('');
      setWindowReview(null);
      setReplacement(null);
      setIsEditing(false);
      setValidationMsg(null);
    }
  };

  const reloadDraft = async () => {
    if (reloading || isSaving) return;
    setReloadTarget('reading');
    const result = await onRefreshLatest(saveError?.isConflict ? saveError.rejectedRevision : undefined)
      .catch(() => false as const);
    if (result) {
      setReloadTarget(result.revision);
    } else {
      setConfirmReload(false);
      setValidationMsg('未能拉取最新日程，草稿仍保留，请重试。');
      setReloadTarget(null);
    }
  };

  const reloadWindow = async () => {
    if (reloading || isSaving) return;
    setReloadTarget('reading');
    // A date change can be read at exactly the same schedule revision.
    const result = await onRefreshLatest().catch(() => false as const);
    if (!result) setValidationMsg('未能拉取新日期范围，草稿仍保留，请重试。');
    else setValidationMsg(null);
    setReloadTarget(null);
  };

  useEffect(() => {
    if (typeof reloadTarget !== 'number' || snapshot.viewer.mineRevision < reloadTarget || !windowProjectionReady) return;
    // Keep the save controls locked until the accepted schedule is rendered.
    // Replace the draft and unlock together so an old draft cannot use a new revision.
    const saved = buildDraftMap(snapshot.nights, mySubmission?.answer.kind === 'available' ? mySubmission.answer.picks : []);
    draftRevision.current = null;
    lastSyncedKey.current = syncKey;
    setDraftByNight(saved);
    setDraftWindowStart(windowStart);
    setDraftMode(explicitlyUnavailable || mySubmission?.answer.kind === 'unavailable' ? 'unavailable' : 'available');
    if (!snapshot.nights.some(n => n.id === activeNightId)) setActiveNightId(snapshot.nights[0]?.id ?? '');
    setIsDirty(false);
    setPendingDiscard(null);
    setWindowNotice('');
    setWindowReview(null);
    setReplacement(null);
    setValidationMsg(null);
    setConfirmReload(false);
    onClearError();
    setReloadTarget(null);
  }, [reloadTarget, snapshot, windowStart, windowProjectionReady, mySubmission, explicitlyUnavailable, activeNightId, syncKey, setIsDirty, onClearError]);

  const renderDayTabs = () => {
    if (!activeNight) return null;
    return (
      <div className={styles.nightTabsWrap}>
        <div className={styles.nightTabs} role="group" aria-label="选择日期">
          {snapshot.nights.map((night, idx) => {
            const selected = night.id === activeNight.id;
            const peak = peakByNight.get(night.id) ?? 0;
            const hasOverride = overrideDaySet.has(night.from);
            const hasPick = isEditing
              ? draftMode === 'available' &&
                (draftByNight[night.id] ?? []).some(
                  (s) => s.from !== null && s.to !== null && s.to > Math.max(s.from, earliestStart),
                )
              : mySubmission?.answer.kind === 'available' &&
                mySubmission.answer.picks.some((p) => p.nightId === night.id && p.to > earliestStart);
            const badge = parseDayBadge(night.dateKey, idx);
            const dotTone = peak >= snapshot.targetPlayers ? styles.dotFull : peak >= 2 ? styles.dotPart : '';
            return (
              <button
                key={night.id}
                type="button"
                aria-pressed={selected}
                aria-label={`${formatNightShort(night.dateKey)}${hasOverride ? '（已单日调整）' : ''}${peak > 0 ? `，最高${peak}人有空` : ''}`}
                className={`${styles.nightTab} ${selected ? styles.nightTabActive : ''}`}
                onClick={() => setActiveNightId(night.id)}
              >
                <span className={styles.tabWk}>
                  {badge.wk}
                  {hasOverride && (
                    <span className={styles.overrideTag} title="已单日调整" aria-hidden="true">
                      改
                    </span>
                  )}
                </span>
                <span className={`${styles.tabDate} tabular`}>
                  {badge.num || formatNightShort(night.dateKey)}
                  {hasPick && <span className={styles.pickDot} aria-label="已选时段" />}
                </span>
                <span className={styles.dayDots} aria-hidden="true">
                  <span className={`${styles.dayDot} ${peak >= 1 ? dotTone : ''}`} />
                  <span className={`${styles.dayDot} ${peak >= 2 ? dotTone : ''}`} />
                  <span className={`${styles.dayDot} ${peak >= 3 ? dotTone : ''}`} />
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  if (!visible) return null;

  if (mySubmission && !isEditing) {
    const remaining = mySubmission.answer.kind === 'available'
      ? mySubmission.answer.picks.map(p => ({ ...p, from: Math.max(p.from, earliestStart) })).filter(p => p.to > p.from)
      : [];
    return (
      <section id="time-picker" className={styles.card} aria-label="我的未来七天空闲">
        <div className={styles.summaryRow}>
          <div className={styles.summaryText}>
            <div className={styles.savedTitleRow}>
              <BoardedTicketIcon size={20} tone="violet" className={styles.savedIcon} />
              <h2 className={styles.sectionTitle}>我的未来七天空闲</h2>
            </div>
            <p className={`${styles.savedLine} tabular`}>
              {remaining.length ? formatMemberAvailabilityLines({ ...mySubmission, answer: { kind: 'available', picks: remaining } }, snapshot.nights) : explicitlyUnavailable || mySubmission.answer.kind === 'unavailable' ? '已确认未来七天都没空' : '暂无未来空闲时间'}
            </p>
            {!windowProjectionReady ? (
              <p role="status" className={styles.browserHint}>
                {validationMsg || '正在核对新日期范围。'}
                <button type="button" className={styles.refreshBtn} disabled={reloading} onClick={() => void reloadWindow()}>
                  拉取新日期范围
                </button>
              </p>
            ) : <p className={styles.browserHint}>已同步给小队成员，随时可调整单日时段。</p>}
          </div>
          <button type="button" className={styles.modifyBtn} disabled={windowNeedsRebase} onClick={() => setIsEditing(true)}>
            修改时间
          </button>
        </div>
        {activeNight && (
          <>
            <div className={styles.sectionDivider} />
            {renderDayTabs()}
            <OverlapTimeline
              night={activeNight}
              cells={combinedCells}
              earliestStart={earliestStart}
              draftSpans={mySavedActiveSpans}
              showMyTrack={mySubmission.answer.kind === 'available'}
              targetPlayers={snapshot.targetPlayers}
              durationSlots={snapshot.durationSlots}
              bestCandidate={bestActiveNightCandidate}
              tracks={watchTracks}
              nowMs={nowMs}
              onJumpNow={jumpToTodayNight}
            />
          </>
        )}
      </section>
    );
  }

  if (!activeNight) return null;

  const firstSegment = activeSegments[0];
  const firstSegComplete = !!firstSegment && firstSegment.from !== null && firstSegment.to !== null && firstSegment.to > firstSegment.from;
  const canAddSecond =
    draftMode === 'available' &&
    activeSegments.length === 1 &&
    firstSegComplete &&
    activeNight.to - activeNight.from >= 3;

  return (
    <div className="scheduleEditorWrap">
      <section id="time-picker" className={styles.card} aria-label="编辑未来七天空闲" inert={isSaving || reloading || windowNeedsRebase}>
        <div className={styles.editorHeader}>
          <h2 className={styles.sectionTitle}>{mySubmission ? '编辑未来七天空闲' : '你这周什么时候能玩？'}</h2>
          {mySubmission && (
            <button
              type="button"
              className={styles.textAction}
              disabled={isSaving || reloading}
              onClick={() => {
                if (isSaving || reloading) return;
                if (isDirty) {
                  setPendingDiscard('cancel');
                } else {
                  cancelEditing();
                }
              }}
            >
              取消
            </button>
          )}
        </div>

        {!mySubmission && <p className={styles.browserHint}>还未确认空闲时间，选择日期和时段，或明确标记都没空。</p>}
        {renderDayTabs()}

        {draftMode === 'available' && (
          <div className={styles.quickJoinRow}>
            {quickJoinSpan && (
              <button
                type="button"
                className={styles.quickMatchBtn}
                onClick={() => applyQuickSpan(quickJoinSpan)}
              >
                <BoltQuickIcon size={15} tone="honey" />
                <span className="tabular">
                  跟队友重合 {formatSpanInNight(activeNight, quickJoinSpan)}
                </span>
              </button>
            )}
            <button
              type="button"
              className={styles.quickFullBtn}
              disabled={earliestStart >= activeNight.to}
              onClick={() => applyQuickSpan({ from: activeNight.from, to: activeNight.to })}
            >
              <MoonDreamIcon size={15} tone="violet" />
              <span>{earliestStart > activeNight.from ? "剩余时间都有空" : "全天都有空"}</span>
            </button>
          </div>
        )}

        {draftMode === 'unavailable' ? (
          <div className={styles.unavailableBox}>
            <div>
              <p className={styles.unavailableTitle}>{isDirty ? '待确认「未来七天都没空」' : '已标记「未来七天都没空」'}</p>
              <p className={styles.unavailableHint}>{isDirty
                ? '本次还没保存。改回可继续填写这次的草稿。确认保存会覆盖未来七天的个人空闲，之后不能用此按钮找回被覆盖的手填时段；周模板不变。'
                : '已覆盖未来七天的个人空闲。改回填时间不会找回被覆盖的手填时段；周模板仍保留。'}</p>
            </div>
            <button type="button" className={styles.undoBtn} onClick={toggleUnavailable}>
              改回填时间
            </button>
          </div>
        ) : (
          <div className={styles.segments}>
            {activeSegments.map((seg, idx) => {
              const fromId = `from-${activeNight.id}-${idx}`;
              const toId = `to-${activeNight.id}-${idx}`;
              const startSlots: Slot[] = [];
              const firstFuture = Math.max(activeNight.from, earliestStart);
              // Preserve saved historical values when editing another date; do not offer new past slots.
              if (seg.from !== null && seg.from < firstFuture) startSlots.push(seg.from);
              for (let s = firstFuture; s < activeNight.to; s++) startSlots.push(s);
              const minEnd = Math.max(firstFuture + 1, seg.from !== null ? seg.from + 1 : firstFuture + 1);
              const endSlots: Slot[] = [];
              if (seg.to !== null && seg.to < minEnd) endSlots.push(seg.to);
              for (let s = minEnd; s <= activeNight.to; s++) endSlots.push(s);
              const segDuration =
                seg.from !== null && seg.to !== null && seg.to > seg.from ? seg.to - seg.from : 0;

              return (
                <div key={`${activeNight.id}-${idx}`} className={styles.segmentBlock}>
                  {activeSegments.length > 1 && (
                    <div className={styles.segmentTitleRow}>
                      <span className={styles.segmentLabel}>第 {idx + 1} 段</span>
                      <button
                        type="button"
                        className={styles.removeSegBtn}
                        onClick={() => removeSegment(idx)}
                      >
                        <TrashSoftIcon size={14} />
                        <span>移除</span>
                      </button>
                    </div>
                  )}

                  <div className={styles.selectRow}>
                    <label className={styles.timeCard} htmlFor={fromId}>
                      <span className={styles.timeCardLabel}>开始时间</span>
                      <select
                        id={fromId}
                        className={`${styles.select} tabular`}
                        value={seg.from === null ? '' : String(seg.from)}
                        onChange={(e) => updateSegment(idx, 'from', e.target.value)}
                      >
                        <option value="">选开始</option>
                        {startSlots.map((slot) => (
                          <option key={slot} value={slot}>
                            {formatSlotInNight(slot, activeNight.dateKey)}
                          </option>
                        ))}
                      </select>
                    </label>

                    <span className={styles.arrowMid} aria-hidden="true">
                      <ArrowSoftIcon size={17} tone="violet" />
                    </span>

                    <label className={styles.timeCard} htmlFor={toId}>
                      <span className={styles.timeCardLabel}>结束时间</span>
                      <select
                        id={toId}
                        className={`${styles.select} tabular`}
                        value={seg.to === null ? '' : String(seg.to)}
                        onChange={(e) => updateSegment(idx, 'to', e.target.value)}
                      >
                        <option value="">选结束</option>
                        {endSlots.map((slot) => (
                          <option key={slot} value={slot}>
                            {formatSlotInNight(slot, activeNight.dateKey)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {segDuration > 0 && (
                    <div className={styles.segMetaRow}>
                      <span className={`${styles.durationChip} tabular`}>
                        当天可选 {formatDuration(segDuration)}
                      </span>
                      {activeSegments.length === 1 && (
                        <button
                          type="button"
                          className={styles.clearBtn}
                          onClick={() => removeSegment(0)}
                        >
                          清空当天
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {canAddSecond && (
              <button type="button" className={styles.addSegBtn} onClick={addSecondSegment}>
                <PlusPillIcon size={15} tone="violet" />
                <span>加第二段（比如中间去吃饭）</span>
              </button>
            )}
          </div>
        )}

        <OverlapTimeline
          night={activeNight}
          cells={combinedCells}
          earliestStart={earliestStart}
          draftSpans={draftMode === 'available' ? activeDraftSpans : []}
          showMyTrack={true}
          hasUnsavedDraft={isDirty}
          targetPlayers={snapshot.targetPlayers}
          durationSlots={snapshot.durationSlots}
          bestCandidate={bestActiveNightCandidate}
          tracks={watchTracks}
          nowMs={nowMs}
          onJumpNow={jumpToTodayNight}
        />
      </section>

      <ConfirmDialog
        open={!windowNeedsRebase && replacement !== null && replacement.nightId === activeNight.id && replacement.revision === snapshot.viewer.mineRevision}
        title="替换这一天的时段？"
        body={replacement ? `将把 ${formatNightShort(activeNight.dateKey)} 已填的时段替换为 ${formatSpanInNight(activeNight, replacement.span)}。其他日期保留原草稿。` : ''}
        confirmLabel="替换时段" cancelLabel="保留原时段" tone="primary"
        onCancel={() => setReplacement(null)}
        onConfirm={() => {
          if (replacement?.nightId === activeNight.id && replacement.revision === snapshot.viewer.mineRevision) replaceActiveDay(replacement.span);
          setReplacement(null);
        }}
      />
      <ConfirmDialog open={confirmReload} title="重新载入日程" body="将放弃尚未保存的草稿，并拉取其他设备的最新日程。" confirmLabel="拉取并重新编辑" tone="primary" busy={reloading} onCancel={() => setConfirmReload(false)} onConfirm={() => void reloadDraft()}/>
      <ConfirmDialog
        open={pendingDiscard !== null}
        title="放弃未保存的日程修改？"
        body="你刚编辑的空闲时段尚未保存，确定放弃并离开吗？"
        confirmLabel="放弃修改"
        cancelLabel="继续编辑"
        tone="danger"
        busy={isSaving || reloading}
        onCancel={() => setPendingDiscard(null)}
        onConfirm={() => {
          if (isSaving || reloading) return;
          const target = pendingDiscard;
          setPendingDiscard(null);
          if (target === 'cancel') {
            cancelEditing();
          } else if (target === 'home') {
            draftRevision.current = null;
            lastSyncedKey.current = syncKey;
            setIsDirty(false);
            setWindowNotice('');
            setWindowReview(null);
            setReplacement(null);
            setValidationMsg(null);
            onClearError();
            setDraftMode('available');
            setDraftByNight(buildDraftMap(snapshot.nights, []));
            onExitToHome?.();
          }
        }}
      />
      <div className={`${styles.bottomDock} productDock`}>
        {feedback && (
          <div
            className={`${styles.feedbackBubble} ${styles[`feedback_${feedback.tone}`]}`}
            role="status"
          >
            {feedback.tone === 'ready' ? (
              <CheckSoftIcon size={16} className={styles.feedbackIcon} />
            ) : feedback.tone === 'almost' ? (
              <StarGlintIcon size={16} className={styles.feedbackIcon} />
            ) : (
              <InfoSoftIcon size={16} className={styles.feedbackIcon} />
            )}
            <span className="tabular">{feedback.message}</span>
          </div>
        )}

        {windowNotice && <p role="status" className={styles.browserHint}>{windowNotice}</p>}
        {windowNeedsRebase && !windowProjectionReady && !windowRejected && <p role="status" className={styles.browserHint}>
          正在核对新日期范围，草稿已保留。
          <button type="button" className={styles.refreshBtn} disabled={isSaving || reloading} onClick={() => void reloadWindow()}>拉取新日期范围</button>
        </p>}
        {windowReview && !windowRejected && <button type="button" className={styles.refreshBtn}
          disabled={isSaving || reloading || windowNeedsRebase || draftRevisionChanged} onClick={() => setWindowReview(null)}>
          {draftMode === 'unavailable'
            ? `确认新范围（至 ${formatNightShort(snapshot.nights[snapshot.nights.length - 1].dateKey)}）都没空`
            : `已核对新日期范围（至 ${formatNightShort(snapshot.nights[snapshot.nights.length - 1].dateKey)}）`}
        </button>}
        {draftRevisionChanged && !saveError && (
          <p role="status" className={styles.browserHint}>其他设备已更新日程，本机草稿仍保留。
            <button type="button" className={styles.refreshBtn} onClick={() => setConfirmReload(true)}>查看最新日程</button>
          </p>
        )}

        {validationMsg && (
          <p className={styles.errorBanner} role="alert">
            <AlertSoftIcon size={15} />
            <span>{validationMsg}</span>
          </p>
        )}

        {saveError && (
          <div className={styles.errorBanner} role="alert">
            <AlertSoftIcon size={15} className={styles.errorIcon} />
            <div className={styles.errorContent}>
              <span>{saveError.message}</span>
              {saveError.isConflict && (
                <button type="button" className={styles.refreshBtn} onClick={() => setConfirmReload(true)}>
                  拉取最新日程
                </button>
              )}
              {windowRejected && (
                <button type="button" className={styles.refreshBtn} disabled={isSaving || reloading} onClick={() => void reloadWindow()}>
                  拉取新日期范围
                </button>
              )}
            </div>
          </div>
        )}

        <div className={styles.dockActions}>
          <button
            type="button"
            className={styles.secondaryGhostBtn}
            onClick={toggleUnavailable}
            disabled={isSaving || reloading || windowNeedsRebase}
          >
            {draftMode === 'unavailable' ? '改回有空' : '都没空'}
          </button>

          <button
            type="button"
            className={styles.primaryBtn}
            disabled={isSaving || reloading || windowSaveBlocked}
            onClick={() => void handleSave()}
          >
            {isSaving
              ? '正在保存…'
              : draftMode === 'unavailable'
                ? '确认都没空'
                : '保存我的时间'}
          </button>
        </div>
      </div>
    </div>
  );
}
