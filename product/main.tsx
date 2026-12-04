import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@capacitor/app';
import { Network } from '@capacitor/network';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Bell, Calendar, Eye, EyeOff, Home, Moon, RefreshCw, Sun, User, X } from 'lucide-react';
import { AvatarDot } from '../src/original/components/AvatarChip';
import { HeroSquadIllustration } from '../src/original/components/GameArtwork';
import { mergeSpans, recommend } from '../src/original/domain/recommend';
import {
  formatNightWeekday,
  formatSlotInNight,
  slotToShanghaiParts,
  SLOT_MS,
} from '../src/original/domain/time';
import type { Answer, GameTag, Night, RoomSnapshot, Submission } from '../src/original/domain/types';
import '../src/original/styles/tokens.css';
import '../src/original/styles/global.css';
import './product.css';
import { AccountPanel } from './account';
import { HomeView } from './components/HomeView';
import { SecureSessionStartup, type StartupStorage } from './components/SecureSessionStartup';
import { MessagesView } from './components/MessagesView';
import { ScheduleEditor, type ScheduleSaveError } from './components/ScheduleEditor';
import { UpdateHint, UPDATE_NETWORK_ONLINE } from './components/UpdateHint';
import { PushSettings, ReservationPanel, VersionSettings, WeeklyTemplate } from './features';
import { createRefreshGate } from './refresh-gate.mjs';
import { createRefreshLoop } from './refresh-loop.mjs';
import { applyConfirmedWrite, type WriteResult } from './confirmed-write';
import { createReservationActionAttempts, isReservationActionPath } from './reservation-action-attempts.mjs';
import {
  isDefiniteCreateRejection, reservationCreateReceipt,
  type ReservationCreateAttempt, type ReservationCreateRequest, type ReservationCreation,
} from './reservation-create';
import { NetworkDiagnostics, NetworkMeasurement } from './network-diagnostics';
import { SuggestionBox } from './components/SuggestionBox';
import { errorDetails, flushFeedback, queueFeedback } from './feedback';
import { readSquadState } from './state-read';
import { parseNativeLaunch } from './native-link.mjs';
import { initTheme, toggleLightDarkTheme, useIsDarkTheme } from './theme';
import {
  ApiError,
  apiRequest,
  formatErrorMessage,
  type Page,
  type ReadTarget,
  type Snapshot,
  scheduleFields,
  type ReservationDraft,
  type WriteFn,
} from './types';

const apiBase = (import.meta.env.VITE_APP_API || 'https://qidong.apexdaishi.xyz/app-api').replace(/\/$/, '');

const SecureSession = registerPlugin<StartupStorage & {
  set(input: { token: string }): Promise<void>;
  clear(): Promise<void>;
}>('SecureSession');

type SessionOwner = Readonly<{ generation: number; token: string | null }>;

const NAV_TABS: { id: Page; label: string }[] = [
  { id: 'home', label: '首页' },
  { id: 'schedule', label: '日程' },
  { id: 'messages', label: '消息' },
  { id: 'me', label: '我的' },
];

const MEMBER_ROLE_LABELS: Record<string, string> = {
  m1: '成员一',
  m2: '成员二',
  m3: '成员三',
};

const scheduleWindowStart = (now: number) => Math.floor((now + 2 * 3600000) / 86400000) * 48 - 4;

export function AppMain() {
  const [token, setToken] = useState<string | null>(null);
  const [initial, setInitial] = useState(true);
  const [activation, setActivation] = useState('');
  const [showActivation, setShowActivation] = useState(false);
  const isDarkTheme = useIsDarkTheme();
  const [activationMember, setActivationMember] = useState('m1');
  const [error, setError] = useState('');
  const [syncError, setSyncError] = useState<{ detail: string; failures: number } | null>(null);
  const [scheduleDirty, setScheduleDirty] = useState(false);
  const [manualRefreshPending, setManualRefreshPending] = useState(false);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [page, setPage] = useState<Page>('home');
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [game, setGame] = useState<GameTag>('apex');
  const [custom, setCustom] = useState('');
  const [nickname, setNickname] = useState('');
  const [nickDirty, setNickDirty] = useState(false);
  const [nickNotice, setNickNotice] = useState('');
  const [focusInvite, setFocusInvite] = useState<string | null>(null);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteNeedsFreshSnap, setInviteNeedsFreshSnap] = useState(false);
  const [inviteNotice, setInviteNotice] = useState('');
  const launchSequence = useRef(0);
  const [focusReservation, setFocusReservation] = useState<string | null>(null);
  const [reservationDraft, setReservationDraft] = useState<ReservationDraft | null>(null);
  const [reservationCreation, setReservationCreation] = useState<ReservationCreation | null>(null);
  const reservationCreationRef = useRef<ReservationCreation | null>(null);
  const reservationCreateFlight = useRef<ReservationCreateAttempt | null>(null);
  const [reservationNotice, setReservationNotice] = useState('');
  const [saveError, setSaveError] = useState<ScheduleSaveError | null>(null);
  const [nudgeCooldowns, setNudgeCooldowns] = useState<Record<string, number>>({});

  const requestSerial = useRef(0); // session generation, not polling generation
  const measurement = useRef<NetworkMeasurement | null>(null);
  const [diagnostics, setDiagnostics] = useState<{ report: NetworkMeasurement; active: boolean } | null>(null);
  const refreshGate = useRef(createRefreshGate());
  const refreshLoop = useRef<ReturnType<typeof createRefreshLoop> | null>(null);
  const lastReadScheduleRevision = useRef<number | undefined>(undefined);
  const session = useRef<string | null>(null);
  const sessionStorageTail = useRef<Promise<void>>(Promise.resolve());
  const feedbackOwner = useRef<{token: string; id: string} | null>(null);
  const confirmedReadsRef = useRef<{
    generation: number;
    messages: Map<string, number>;
    reservationMessages: Map<string, number>;
  }>({
    generation: 0,
    messages: new Map(),
    reservationMessages: new Map(),
  });
  const pendingReadRetriesRef = useRef<{
    generation: number;
    items: Map<string, ReadTarget>;
  }>({
    generation: 0,
    items: new Map(),
  });
  const inFlightReadRetriesRef = useRef<Set<string>>(new Set());
  const pendingExternalLaunchRef = useRef<ReturnType<typeof parseNativeLaunch>>(null);
  const focusInviteRef = useRef<string | null>(focusInvite);
  const pending = useRef<{ key: string; id: string } | null>(null);
  const pendingSchedule = useRef<{ key: string; id: string } | null>(null);
  const reservationAttempts = useRef(createReservationActionAttempts());
  const actionLock = useRef(false);
  const lastServerNickname = useRef<string>('');
  const pageRef = useRef<Page>(page);
  const tokenRef = useRef<string | null>(token);

  const updateReservationCreation = useCallback((next: ReservationCreation | null) => {
    reservationCreationRef.current = next;
    setReservationCreation(next);
  }, []);

  const advanceSessionGeneration = useCallback(() => {
    feedbackOwner.current = null;
    lastReadScheduleRevision.current = undefined;
    const nextGeneration = ++requestSerial.current;
    reservationAttempts.current.clear();
    updateReservationCreation(null);
    if (reservationCreateFlight.current) {
      reservationCreateFlight.current = null;
      actionLock.current = false;
      setBusy(false);
      setBusyKey(null);
    }
    confirmedReadsRef.current = {
      generation: nextGeneration,
      messages: new Map(),
      reservationMessages: new Map(),
    };
    pendingReadRetriesRef.current = {
      generation: nextGeneration,
      items: new Map(),
    };
    inFlightReadRetriesRef.current.clear();
    return nextGeneration;
  }, [updateReservationCreation]);

  const persistSession = useCallback((owner: SessionOwner, next: string | null, afterWrite?: () => void) => {
    const isCurrent = () => owner.generation === requestSerial.current && owner.token === session.current;
    if (!isCurrent()) return Promise.resolve(false);
    // A native write already in flight cannot be cancelled. Queue expiry and
    // re-login behind it so the new session is always the last one persisted.
    const operation = sessionStorageTail.current.then(async () => {
      if (!isCurrent()) return false;
      try {
        if (Capacitor.isNativePlatform()) {
          if (next === null) await SecureSession.clear();
          else await SecureSession.set({ token: next });
        }
      } catch (err) {
        if (!isCurrent()) return false;
        throw err;
      }
      if (!isCurrent()) return false;
      afterWrite?.();
      return true;
    });
    sessionStorageTail.current = operation.then(() => undefined, () => undefined);
    return operation;
  }, []);

  const recordConfirmedRead = useCallback((generation: number, target: ReadTarget, readAt: number) => {
    if (confirmedReadsRef.current.generation !== generation) {
      confirmedReadsRef.current = {
        generation,
        messages: new Map(),
        reservationMessages: new Map(),
      };
    }
    const bucket =
      target.path === '/api/messages/read'
        ? confirmedReadsRef.current.messages
        : confirmedReadsRef.current.reservationMessages;
    bucket.set(target.id, readAt);
    if (pendingReadRetriesRef.current.generation === generation) {
      pendingReadRetriesRef.current.items.delete(`${target.path}:${target.id}`);
    }
  }, []);

  const flushPendingReadRetries = useCallback(
    (generation: number, writeSession: string) => {
      if (!writeSession || generation !== requestSerial.current || writeSession !== session.current) return;
      const queue = pendingReadRetriesRef.current;
      if (queue.generation !== generation || queue.items.size === 0) return;
      const targets: Array<[string, ReadTarget]> = [];
      for (const [key, target] of queue.items) {
        const flightKey = `${generation}:${key}`;
        if (!inFlightReadRetriesRef.current.has(flightKey)) {
          inFlightReadRetriesRef.current.add(flightKey);
          targets.push([flightKey, target]);
        }
      }
      if (targets.length === 0) return;
      void (async () => {
        for (let i = 0; i < targets.length; i += 4) {
          if (generation !== requestSerial.current || writeSession !== session.current) {
            for (let j = i; j < targets.length; j++) {
              inFlightReadRetriesRef.current.delete(targets[j][0]);
            }
            return;
          }
          const batch = targets.slice(i, i + 4);
          await Promise.allSettled(
            batch.map(([flightKey, target]) =>
              apiRequest(apiBase, target.path, writeSession, { id: target.id })
                .then(() => {
                  if (generation !== requestSerial.current || writeSession !== session.current) return;
                  recordConfirmedRead(generation, target, Date.now());
                  setSnap((old) => old && applyConfirmedWrite(old, target.path, { id: target.id }, {}));
                })
                .finally(() => {
                  inFlightReadRetriesRef.current.delete(flightKey);
                }),
            ),
          );
        }
      })();
    },
    [recordConfirmedRead],
  );

  const resetNavigationFocus = useCallback(() => {
    ++launchSequence.current;
    pendingExternalLaunchRef.current = null;
    focusInviteRef.current = null;
    setInviteLoading(false);
    setInviteNotice('');
    setInviteNeedsFreshSnap(false);
    setFocusInvite(null);
    setFocusReservation(null);
    setReservationNotice('');
  }, []);

  const exitToHome = useCallback(() => {
    resetNavigationFocus();
    setPage('home');
  }, [resetNavigationFocus]);

  const handleNudgeSent = useCallback((memberId: string, expiresAtPerf: number) => {
    setNudgeCooldowns((prev) => ({ ...prev, [memberId]: expiresAtPerf }));
  }, []);

  useEffect(() => {
    pageRef.current = page;
  }, [page]);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  useEffect(() => {
    focusInviteRef.current = focusInvite;
  }, [focusInvite]);

  const finishStartup = useCallback((next: string | null) => {
    session.current = next;
    setToken(next);
    setInitial(false);
  }, []);

  const refresh = useCallback(async (afterCurrent = false): Promise<boolean> => {
    const t = session.current;
    if (!t) return false;
    const id = requestSerial.current;
    return refreshGate.current.run(id, async signal => {
    if (signal.aborted || id !== requestSerial.current || session.current !== t) return false;
    const run = measurement.current;
    const started = performance.now();
    let backup = false;
    const startedLaunchSeq = launchSequence.current;
    let requestStartedAt = started;
    try {
      const data = await readSquadState(
        apiBase,
        t,
        signal,
        () => { backup = true; },
        (startedAt) => { requestStartedAt = startedAt; },
      );
      if (signal.aborted || id !== requestSerial.current || session.current !== t) return false;
      // Record what the accepted network read actually reported, before React
      // merges and renders it. This also works for a coalesced general refresh.
      const readScheduleRevision = data.members.find(m => m.id === data.me.id)?.schedule_revision;
      lastReadScheduleRevision.current = readScheduleRevision;
      if (run && measurement.current === run) run.finish('read', started, true, backup);
      feedbackOwner.current = {token: t, id: data.me.id};
      void flushFeedback(apiBase, t, data.me.id);
      setSnap(old => {
        // Retaining a higher revision from the old window is not a source
        // for the incoming day's effective schedule, even at that revision.
        const previousSchedule = old?.me.id === data.me.id && old.members.find(m => m.id === data.me.id);
        const retainedSchedule = previousSchedule && readScheduleRevision !== undefined &&
          previousSchedule.schedule_revision > readScheduleRevision;
        const scheduleWindowReady = !retainedSchedule || Boolean(old && old.scheduleWindowReady !== false &&
          scheduleWindowStart(old.now) === scheduleWindowStart(data.now));
        const members = data.members.map(m => {
          const previous = old?.me.id === data.me.id && old.members.find(x => x.id === m.id);
          if (!previous) return m;
          if (previous.schedule_revision > m.schedule_revision) m = {...m, ...scheduleFields(previous)};
          if ((previous.availability_revision ?? 0) > (m.availability_revision ?? 0)) {
            m = {...m, available_until: previous.available_until, availability_revision: previous.availability_revision};
          }
          return m;
        });
        const confirmedReads = confirmedReadsRef.current.generation === id ? confirmedReadsRef.current : null;
        const pendingRetries = pendingReadRetriesRef.current.generation === id ? pendingReadRetriesRef.current.items : null;
        const messages = data.messages.map((m) => {
          if (m.read_at) {
            confirmedReads?.messages.delete(m.id);
            pendingRetries?.delete(`/api/messages/read:${m.id}`);
            return m;
          }
          const confirmed = confirmedReads?.messages.get(m.id);
          return confirmed ? { ...m, read_at: confirmed } : m;
        });
        const reservationMessages = data.reservationMessages.map((m) => {
          if (m.read_at) {
            confirmedReads?.reservationMessages.delete(m.id);
            pendingRetries?.delete(`/api/reservation-messages/read:${m.id}`);
            return m;
          }
          const confirmed = confirmedReads?.reservationMessages.get(m.id);
          return confirmed ? { ...m, read_at: confirmed } : m;
        });
        return {...data, members, messages, reservationMessages, clientClock: requestStartedAt, scheduleWindowReady};
      });
      setSyncError(null);
      if (startedLaunchSeq === launchSequence.current) {
        setInviteNeedsFreshSnap(false);
        if (
          pendingExternalLaunchRef.current?.kind === 'page' &&
          pageRef.current === pendingExternalLaunchRef.current.page
        ) {
          pendingExternalLaunchRef.current = null;
        }
      }
      flushPendingReadRetries(id, t);
      return true;
    } catch (e) {
      if (signal.aborted || id !== requestSerial.current || session.current !== t) return false;
      if (run && measurement.current === run) run.finish('read', started, false, backup, e);
      if (e instanceof ApiError && e.status === 401) {
        const preservedLaunch =
          pendingExternalLaunchRef.current ??
          (focusInviteRef.current ? { kind: 'invite' as const, id: focusInviteRef.current } : null);
        const generation = advanceSessionGeneration();
        session.current = null;
        setToken(null);
        setSnap(null);
        measurement.current = null;
        setDiagnostics(null);
        setScheduleDirty(false);
        setSaveError(null);
        setNickname('');
        setNickDirty(false);
        lastServerNickname.current = '';
        setNudgeCooldowns({});
        resetNavigationFocus();
        pendingExternalLaunchRef.current = preservedLaunch;
        if (Capacitor.isNativePlatform()) {
          void persistSession({ generation, token: null }, null).catch(() => {});
        }
        setSyncError(null);
        setError('登录状态已失效，请使用个人口令重新登录。');
        return false;
      }
      setSyncError(previous => ({ detail: formatErrorMessage(e), failures: (previous?.failures ?? 0) + 1 }));
      return false;
    }
    }, afterCurrent);
  }, [advanceSessionGeneration, flushPendingReadRetries, persistSession, resetNavigationFocus]);

  const reloadSchedule = useCallback(async (rejectedRevision?: number) => {
    const generation = requestSerial.current;
    const t = session.current;
    if (!t || !(await refresh(true)) || generation !== requestSerial.current || t !== session.current) return false;
    const revision = lastReadScheduleRevision.current;
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision)) return false;
    return rejectedRevision === undefined || revision > rejectedRevision ? { revision } : false;
  }, [refresh]);

  async function manualRefresh() {
    setManualRefreshPending(true);
    setError('');
    try { await refresh(); } finally { setManualRefreshPending(false); }
  }

  const applyLaunch = useCallback(
    (launch: NonNullable<ReturnType<typeof parseNativeLaunch>>) => {
      const sequence = ++launchSequence.current;
      pendingExternalLaunchRef.current = launch;
      setFocusReservation(null);
      setReservationNotice('');
      setInviteNotice('');
      if (launch.kind === 'invite') {
        setInviteLoading(true);
        setInviteNeedsFreshSnap(true);
        focusInviteRef.current = launch.id;
        setFocusInvite(launch.id);
        setPage('home');
        // A newly received notification can refer to a ticket not yet in the current snapshot.
        void refresh(true).then((ok) => {
          if (launchSequence.current !== sequence) return;
          if (ok) setInviteNeedsFreshSnap(false);
          setInviteLoading(false);
        });
      } else {
        setInviteLoading(false);
        setInviteNeedsFreshSnap(false);
        focusInviteRef.current = null;
        setFocusInvite(null);
        setPage(launch.page);
        void refresh().then((ok) => {
          if (ok && launchSequence.current === sequence && pendingExternalLaunchRef.current === launch) {
            pendingExternalLaunchRef.current = null;
          }
        });
      }
    },
    [refresh],
  );

  const receive = useCallback(
    (raw: string) => {
      const launch = parseNativeLaunch(raw);
      if (!launch) return;
      applyLaunch(launch);
    },
    [applyLaunch],
  );

  useEffect(() => {
    const wake = () => {
      const currentSession = session.current;
      if (currentSession) {
        flushPendingReadRetries(requestSerial.current, currentSession);
        const owner = feedbackOwner.current;
        if (owner?.token === currentSession) void flushFeedback(apiBase, currentSession, owner.id);
      }
      const loop = refreshLoop.current;
      if (loop) loop.wake();
      else void refresh(true);
    };
    const v = () => {
      const visible = !document.hidden;
      setActive(visible);
      if (visible) wake();
    };
    document.addEventListener('visibilitychange', v);
    v();

    const a = App.addListener('appStateChange', (e) => {
      setActive(e.isActive);
      if (e.isActive) wake();
    });
    const offline = () => measurement.current?.connectivity(false);
    const online = () => { measurement.current?.connectivity(true); wake(); };
    const network = Network.addListener('networkStatusChange', status => {
      if (status.connected) {
        online();
        window.dispatchEvent(new Event(UPDATE_NETWORK_ONLINE));
      } else offline();
    });
    const b = App.addListener('appUrlOpen', (e) => receive(e.url));
    const back = App.addListener('backButton', () => {
      const openDialog = document.querySelector<HTMLDialogElement>('dialog[open]');
      if (openDialog) {
        const cancelEvent = new Event('cancel', { cancelable: true });
        if (openDialog.dispatchEvent(cancelEvent)) {
          openDialog.close();
        }
        return;
      }
      const backEvent = new CustomEvent('qidong:back', { cancelable: true });
      window.dispatchEvent(backEvent);
      if (backEvent.defaultPrevented) return;
      if (tokenRef.current && pageRef.current !== 'home') {
        exitToHome();
        return;
      }
      void App.minimizeApp().catch(() => {});
    });
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    App.getLaunchUrl()
      .then((x) => {
        if (x?.url) receive(x.url);
      })
      .catch(() => {});
    return () => {
      void a.then((x) => x.remove()).catch(() => {});
      void network.then((x) => x.remove()).catch(() => {});
      void b.then((x) => x.remove()).catch(() => {});
      void back.then((x) => x.remove()).catch(() => {});
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      document.removeEventListener('visibilitychange', v);
    };
  }, [exitToHome, flushPendingReadRetries, receive, refresh]);

  const waiting = snap?.invites.some((i) => i.status === 'pending') ?? false;
  useEffect(() => {
    if (!token || !active) return;
    const loop = createRefreshLoop({
      run: (afterCurrent) => refresh(afterCurrent),
      interval: () => waiting ? 3000 : 6000,
    });
    refreshLoop.current = loop;
    loop.start();
    return () => {
      loop.stop();
      if (refreshLoop.current === loop) refreshLoop.current = null;
    };
  }, [token, active, waiting, refresh]);

  // Sync nickname only when server nickname genuinely changes (allows user to clear input cleanly)
  useEffect(() => {
    const serverNick = snap?.me.nickname ?? '';
    if (serverNick && serverNick !== lastServerNickname.current) {
      lastServerNickname.current = serverNick;
      setNickname(serverNick);
      setNickDirty(false);
    }
  }, [snap?.me.nickname]);


  // Reset only on actual tab switches, not when a completed jump clears its target.
  useEffect(() => {
    if (!focusInvite && !focusReservation) window.scrollTo({ top: 0, behavior: 'auto' });
  }, [page]);

  useEffect(() => {
    const entries = Object.entries(nudgeCooldowns);
    if (entries.length === 0) return;
    const now = performance.now();
    let earliest = Infinity;
    for (const [, expiresAt] of entries) {
      if (expiresAt < earliest) earliest = expiresAt;
    }
    const delay = Math.max(0, Math.ceil(earliest - now)) + 20;
    const timer = window.setTimeout(() => {
      const current = performance.now();
      setNudgeCooldowns((prev) => {
        let changed = false;
        const next: Record<string, number> = {};
        for (const [id, expiresAt] of Object.entries(prev)) {
          if (expiresAt > current) {
            next[id] = expiresAt;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [nudgeCooldowns]);

  useEffect(() => {
    if (!snap || !focusInvite || page !== 'home' || inviteLoading) return;
    const el = document.getElementById(`invite-${focusInvite}`);
    if (el) {
      const disclosure = el.closest('details');
      if (disclosure) disclosure.open = true;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      focusInviteRef.current = null;
      setFocusInvite(null);
      setInviteNeedsFreshSnap(false);
      if (pendingExternalLaunchRef.current?.kind === 'invite' && pendingExternalLaunchRef.current.id === focusInvite) {
        pendingExternalLaunchRef.current = null;
      }
    } else {
      if (syncError || inviteNeedsFreshSnap) return; // wait until a fresh snapshot succeeds before declaring missing
      setInviteNotice('这张车票已过期或不在当前列表中。');
      window.scrollTo({ top: 0, behavior: 'auto' });
      focusInviteRef.current = null;
      setFocusInvite(null);
      if (pendingExternalLaunchRef.current?.kind === 'invite' && pendingExternalLaunchRef.current.id === focusInvite) {
        pendingExternalLaunchRef.current = null;
      }
    }
  }, [focusInvite, page, snap, inviteLoading, syncError, inviteNeedsFreshSnap]);

  useEffect(() => {
    if (!snap || !focusReservation || page !== 'schedule') return;
    const target = document.getElementById(`reservation-${focusReservation}`);
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      setReservationNotice('这条预约已结束或不在当前列表中。');
      document.getElementById('reservations')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    setFocusReservation(null);
  }, [focusReservation, page, snap]);

  async function activate(e: FormEvent) {
    e.preventDefault();
    if (actionLock.current || session.current !== null || !activation.trim()) return;
    const owner = { generation: requestSerial.current, token: null };
    actionLock.current = true;
    setBusy(true);
    setBusyKey('login');
    setError('');
    try {
      const r = await apiRequest<{ token?: string }>(
        apiBase,
        '/api/login',
        null,
        { password: activation.trim(), memberId: activationMember },
      );
      const next = r.token;
      if (!next) throw Error('no_session');
      await persistSession(owner, next, () => {
        advanceSessionGeneration();
        setNudgeCooldowns({});
        session.current = next;
        setToken(next);
        setActivation('');
        setShowActivation(false);
        if (pendingExternalLaunchRef.current) {
          applyLaunch(pendingExternalLaunchRef.current);
        }
      });
    } catch (err) {
      if (owner.generation !== requestSerial.current || session.current !== owner.token) return;
      setError(
        err instanceof ApiError && err.code === 'invalid_login'
          ? '身份或口令不正确；已激活的旧设备需先在「我的」设置长期口令。'
          : formatErrorMessage(err),
      );
    } finally {
      actionLock.current = false;
      setBusy(false);
      setBusyKey(null);
    }
  }

  function beginAccountSessionChange(expectedToken: string) {
    if (session.current !== expectedToken) return null;
    // Capture the origin before sending the account request, not on receipt.
    const owner = { generation: requestSerial.current, token: expectedToken };
    return (next: string | null) => persistSession(owner, next, () => {
      advanceSessionGeneration();
      session.current = next;
      setToken(next);
      if (next === null) {
        setSnap(null);
        measurement.current = null;
        setDiagnostics(null);
        setScheduleDirty(false);
        setSaveError(null);
        setNickname('');
        setNickDirty(false);
        lastServerNickname.current = '';
        setNudgeCooldowns({});
        resetNavigationFocus();
        setPage('home');
        setError('');
        setSyncError(null);
      } else {
        void refresh();
      }
    });
  }

  const memberId = snap?.me.id;
  const write: WriteFn = useCallback(
    async (path, input, versioned = false, actionKey) => {
      if (actionLock.current || !session.current) return false;
      actionLock.current = true;
      setBusy(true);
      setBusyKey(actionKey ?? path);
      setError('');
      const scheduleWrite = path === '/api/schedule';
      const attempt = scheduleWrite ? pendingSchedule : pending;
      const key = requestSerial.current + path + JSON.stringify(input);
      const reservationAttempt = versioned && isReservationActionPath(path)
        ? reservationAttempts.current.begin(path, input)
        : null;
      if (!reservationAttempt && (!attempt.current || attempt.current.key !== key)) {
        attempt.current = { key, id: crypto.randomUUID() };
      }
      const mutation = reservationAttempt?.id ?? attempt.current?.id;
      const finishAttempt = () => {
        if (reservationAttempt) reservationAttempt.finish();
        else if (attempt.current?.key === key) attempt.current = null;
      };
      const run = scheduleWrite ? measurement.current : null;
      const started = performance.now();
      const writeSession = session.current;
      const generation = requestSerial.current;
      try {
        const result = await apiRequest<WriteResult>(apiBase, path, writeSession, {
          ...input,
          ...(versioned ? { mutation } : {}),
        });
        if (generation !== requestSerial.current || writeSession !== session.current) return false;
        finishAttempt();
        if (run && measurement.current === run) run.finish('save', started, true);
        refreshGate.current.invalidate(generation);
        setSnap(old => {
          if (!old) return old;
          // A delayed receipt can describe the preceding window. A fresh state
          // read, not that projection, should populate a newly visible date.
          if (scheduleWrite && 'windowStart' in input && input.windowStart !== scheduleWindowStart(old.now)) return old;
          return applyConfirmedWrite(old, path, input, result);
        });
        if (scheduleWrite) setSaveError(null);
        void refresh();
        return true;
      } catch (e) {
        if (generation !== requestSerial.current || writeSession !== session.current) return false;
        if (run && measurement.current === run) run.finish('save', started, false, false, e);
        if (scheduleWrite) {
          if (e instanceof ApiError && e.status === 409 && e.code === 'schedule_window_conflict' &&
              'windowStart' in input && typeof input.windowStart === 'number') {
            finishAttempt();
            setSaveError({
              message: '七天日期范围已变化。请先拉取新范围，核对草稿后再保存。',
              isConflict: false, rejectedWindowStart: input.windowStart,
            });
            return false;
          }
          const rejected = e instanceof ApiError && e.status < 500 && e.status !== 408;
          const rejectedRevision = e instanceof ApiError && e.status === 409 &&
            'revision' in input && typeof input.revision === 'number' ? input.revision : null;
          const reportId = memberId && !rejected
            ? queueFeedback(apiBase, writeSession, memberId, errorDetails('save_schedule', e, started))
            : null;
          const detail = formatErrorMessage(e);
          const message = rejected ? detail + '。本次修改未保存。' : detail + '。尚未收到保存确认，可再次点保存。';
          setSaveError(rejectedRevision === null
            ? { message: message + '草稿已保留。' + (reportId ? '反馈编号 ' + reportId : ''), isConflict: false }
            : { message: '日程已在另一设备更新，请拉取最新日程。', isConflict: true, rejectedRevision });
          if (rejected) finishAttempt();
          return false;
        }
        setError(formatErrorMessage(e));
        if (e instanceof ApiError && e.status < 500) {
          if (!reservationAttempt || e.status !== 408) finishAttempt();
          if (e.status === 409) {
            refreshGate.current.invalidate(generation);
            void refresh();
          }
        }
        return false;
      } finally {
        actionLock.current = false;
        setBusy(false);
        setBusyKey(null);
      }
    },
    [memberId, refresh],
  );

  const createReservation = useCallback(async (request: ReservationCreateRequest | null) => {
    const writeSession = session.current;
    if (actionLock.current || !writeSession || !memberId || !snap) return;
    const previous = reservationCreationRef.current;
    const retry = request === null;
    let attempt: ReservationCreateAttempt;
    if (retry) {
      if (previous?.kind !== 'unknown' || previous.retryUnavailable) return;
      attempt = previous.attempt;
    } else {
      if (previous?.kind === 'sending' || previous?.kind === 'unknown' ||
          previous?.kind === 'choose-new' && previous.attempt.request.from === request.from) return;
      attempt = { request, mutation: crypto.randomUUID() };
    }
    const now = snap.now + (snap.clientClock === undefined ? 0 : Math.max(0, performance.now() - snap.clientClock));
    const firstDayStart = Math.floor((now + 7200000) / 86400000) * 48 - 4;
    // The Worker validates the time range before looking up an old create receipt.
    if (attempt.request.from * SLOT_MS <= now || attempt.request.to > firstDayStart + 336) return;

    const generation = requestSerial.current;
    const stillCurrent = () => generation === requestSerial.current && writeSession === session.current;
    actionLock.current = true;
    reservationCreateFlight.current = attempt;
    setBusy(true);
    setBusyKey('res-create');
    setError('');
    updateReservationCreation({ kind: 'sending', attempt });
    try {
      const result = await apiRequest<WriteResult>(apiBase, '/api/reservations', writeSession, {
        ...attempt.request, mutation: attempt.mutation,
      });
      if (!stillCurrent()) return;
      const receipt = reservationCreateReceipt(result, attempt.request, memberId);
      if (!receipt) throw new SyntaxError('invalid_reservation_receipt');
      updateReservationCreation({ kind: 'saved', attempt, reservation: receipt });
      refreshGate.current.invalidate(generation);
      setSnap(old => old && applyConfirmedWrite(old, '/api/reservations', attempt.request, { reservation: receipt }));
      void refresh();
    } catch (error) {
      if (!stillCurrent()) return;
      const rejected = isDefiniteCreateRejection(error);
      if (!retry && rejected) {
        updateReservationCreation(previous?.kind === 'choose-new' ? previous : null);
        setError(formatErrorMessage(error));
      } else {
        // A rejection of a retry does not prove the outcome of the earlier uncertain request.
        updateReservationCreation({ kind: 'unknown', attempt, retryUnavailable: rejected });
      }
      void refresh();
    } finally {
      if (reservationCreateFlight.current === attempt) {
        reservationCreateFlight.current = null;
        actionLock.current = false;
        setBusy(false);
        setBusyKey(null);
      }
    }
  }, [memberId, refresh, snap, updateReservationCreation]);

  const chooseNewReservationTime = useCallback(() => {
    const previous = reservationCreationRef.current;
    if (actionLock.current || previous?.kind !== 'unknown') return;
    updateReservationCreation({ kind: 'choose-new', attempt: previous.attempt });
  }, [updateReservationCreation]);

  const handleMarkRead = useCallback((target: ReadTarget) => {
    const writeSession = session.current;
    const generation = requestSerial.current;
    if (!writeSession) return;
    void apiRequest(apiBase, target.path, writeSession, { id: target.id })
      .then(() => {
        if (generation !== requestSerial.current || writeSession !== session.current) return;
        recordConfirmedRead(generation, target, Date.now());
        setSnap((old) => old && applyConfirmedWrite(old, target.path, { id: target.id }, {}));
      })
      .catch(() => {
        if (generation !== requestSerial.current || writeSession !== session.current) return;
        const confirmedBucket =
          confirmedReadsRef.current.generation === generation
            ? target.path === '/api/messages/read'
              ? confirmedReadsRef.current.messages
              : confirmedReadsRef.current.reservationMessages
            : null;
        if (confirmedBucket?.has(target.id)) return;
        if (pendingReadRetriesRef.current.generation !== generation) {
          pendingReadRetriesRef.current = { generation, items: new Map() };
        }
        pendingReadRetriesRef.current.items.set(`${target.path}:${target.id}`, target);
      });
  }, [recordConfirmedRead]);

  const handleMarkAllRead = useCallback(async (targets: readonly ReadTarget[]) => {
    const writeSession = session.current;
    const generation = requestSerial.current;
    if (!writeSession || targets.length === 0) return;
    const succeeded: ReadTarget[] = [];
    for (let i = 0; i < targets.length; i += 4) {
      if (generation !== requestSerial.current || writeSession !== session.current) return;
      const batch = targets.slice(i, i + 4);
      const settled = await Promise.allSettled(
        batch.map(async (target) => {
          await apiRequest(apiBase, target.path, writeSession, { id: target.id });
          return target;
        }),
      );
      if (generation !== requestSerial.current || writeSession !== session.current) return;
      const batchOk = settled.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
      if (batchOk.length > 0) {
        succeeded.push(...batchOk);
        const readAt = Date.now();
        for (const target of batchOk) {
          recordConfirmedRead(generation, target, readAt);
        }
        setSnap((old) =>
          batchOk.reduce<Snapshot | null>(
            (acc, target) => (acc ? applyConfirmedWrite(acc, target.path, { id: target.id }, {}) : acc),
            old,
          ),
        );
      }
    }
    if (succeeded.length < targets.length && generation === requestSerial.current && writeSession === session.current) {
      setError('部分消息未能标记已读，请稍后重试。');
    }
  }, [recordConfirmedRead]);

  const scheduleSnap = useMemo<RoomSnapshot | null>(() => {
    if (!snap) return null;
    const first = scheduleWindowStart(snap.now);
    const nights: Night[] = Array.from({ length: 7 }, (_, i) => {
      const from = first + i * 48;
      const dateKey = slotToShanghaiParts(from).dateKey;
      return { id: dateKey, dateKey, from, to: from + 48 };
    });
    return {
      id: `fixed-schedule-${nights[0].id}`,
      title: '未来七天空闲',
      gameTag: game,
      tzid: 'Asia/Shanghai',
      nights,
      targetPlayers: 3,
      durationSlots: 2,
      roomRevision: snap.members.reduce((n, m) => n + m.schedule_revision, 0),
      closedAt: null,
      submissions: snap.members.flatMap<Submission>((m) => {
        const picks = m.schedule.flatMap((p) =>
          nights
            .map((n) => ({
              nightId: n.id,
              from: Math.max(p.from, n.from),
              to: Math.min(p.to, n.to),
            }))
            .filter((p2) => p2.to > p2.from),
        );
        // An empty schedule alone is not a negative response. Keep elapsed picks for editing.
        if (!picks.length && m.scheduleStatus !== 'unavailable') return [];
        return [{
          memberId: m.id,
          nickname: m.nickname,
          answer: picks.length ? { kind: 'available', picks } : { kind: 'unavailable' },
          updatedAt: new Date(snap.now).toISOString(),
        }];
      }),
      viewer: {
        memberId: snap.me.id,
        canClose: false,
        mineRevision: snap.members.find((m) => m.id === snap.me.id)!.schedule_revision,
      },
      syncedAt: new Date(snap.now).toISOString(),
    };
  }, [snap, game]);

  const candidates = useMemo(
    () =>
      scheduleSnap && snap
        ? recommend({
            nights: scheduleSnap.nights,
            targetPlayers: 3,
            durationSlots: 2,
            earliestStart: Math.floor(snap.now / 1800000)+1,
            submissions: scheduleSnap.submissions,
          }).filter((x) => x.missingPlayers === 0)
        : [],
    [scheduleSnap, snap],
  );

  useEffect(() => {
    if (page !== 'schedule' || !reservationDraft) return;
    document.getElementById('reservation-form')?.scrollIntoView({behavior:'smooth',block:'start'});
  }, [page, reservationDraft]);

  async function saveSchedule(answer: Answer, revision: number, unavailable: boolean, windowStart: number) {
    if (!scheduleSnap) return false;
    if (actionLock.current) {
      setSaveError({message: '另一项操作正在提交，请稍后再保存。草稿已保留。', isConflict: false});
      return false;
    }
    const picks = answer.kind === 'available' ? mergeSpans(answer.picks) : [];
    // The server checks the draft revision and recognizes a retry whose first reply was lost.
    return write('/api/schedule', { picks, revision, unavailable, windowStart }, true, 'save-schedule');
  }

  async function handleSaveNickname(e: FormEvent) {
    e.preventDefault();
    const trimmed = nickname.trim();
    if (busy || !trimmed) return;
    setNickNotice('');
    const ok = await write('/api/profile', { nickname: trimmed }, false, 'save-nickname');
    if (ok) {
      setNickDirty(false);
      setNickNotice('昵称已更新');
    }
  }

  if (initial) {
    return <SecureSessionStartup storage={Capacitor.isNativePlatform() ? SecureSession : null} onReady={finishStartup} />;
  }

  if (!token) {
    return (
      <main className="appShell">
        <section className="paper loginCard">
          <div className="loginHero">
            <HeroSquadIllustration variant="login" />
            <div>
              <h1 className="brandTitle">启动！</h1>
              <p className="helperText">三人固定开黑小队</p>
            </div>
          </div>

          <p className="helperText">
            选择你的固定身份，输入个人登录口令。首次登录可使用管理员发放的原激活码。
          </p>

          <form className="stackForm" onSubmit={(e) => void activate(e)}>
            <div className="activationMembers" role="group" aria-label="选择身份">
              {[
                ['m1', '成员一'],
                ['m2', '成员二'],
                ['m3', '成员三'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`memberSelectBtn ${activationMember === id ? 'isSelected' : ''}`}
                  aria-pressed={activationMember === id}
                  disabled={busy}
                  onClick={() => {
                    setActivationMember(id);
                    setActivation('');
                    setShowActivation(false);
                    setError('');
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="fieldGroup">
              <label className="fieldLabel" htmlFor="activation-code">
                个人登录口令
              </label>
              <div className="passwordWrap">
                <input
                  id="activation-code"
                  className="fieldInput passwordInput"
                  type={showActivation ? 'text' : 'password'}
                  autoComplete="current-password"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="输入个人口令或首次激活码"
                  value={activation}
                  onChange={(e) => setActivation(e.target.value)}
                />
                <button
                  type="button"
                  className="passwordToggleBtn"
                  aria-label={showActivation ? '隐藏口令' : '显示口令'}
                  aria-pressed={showActivation}
                  onClick={() => setShowActivation((v) => !v)}
                >
                  {showActivation ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="btnPrimary btnFull"
              disabled={busy || !activation.trim()}
            >
              {busyKey === 'login' ? '正在登录…' : '登录'}
            </button>
          </form>

          <p className="helperText">
            同一个身份可在多个设备登录。已激活的旧用户请先在「我的」设置长期口令。
          </p>

          {error && (
            <p role="alert" className="warning">
              {error}
            </p>
          )}
        </section>
      </main>
    );
  }

  const showSyncWarning = syncError && (!snap || syncError.failures > 1);
  const unreadMessages = Boolean(
    snap?.messages.some((m) => !m.read_at) || snap?.reservationMessages.some((m) => !m.read_at),
  );

  function renderNavIcon(id: Page) {
    if (id === 'home') return <Home size={20} aria-hidden="true" />;
    if (id === 'schedule') return <Calendar size={20} aria-hidden="true" />;
    if (id === 'messages') return <Bell size={20} aria-hidden="true" />;
    return <User size={20} aria-hidden="true" />;
  }

  return (
    <main className="appShell">
      <div className="topSafeScrim" aria-hidden="true" />
      <div className="appTopStack">
        <header className="appHeader">
          <div className="appHeaderBrand">
            <h1 className="brandTitleSm">启动！</h1>
            <span className="headerPill">固定三人 · {snap?.me.nickname || '同步中'}</span>
          </div>
          <div className="appHeaderActions">
            <button
              type="button"
              className="btnIconGhost"
              aria-label={isDarkTheme ? '切换浅色时砾逐光主题' : '切换暗色星空主题'}
              title={isDarkTheme ? '切换浅色（时砾逐光）' : '切换暗色（星空表盘）'}
              onClick={() => toggleLightDarkTheme()}
            >
              {isDarkTheme ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="btnIconGhost"
              aria-label={manualRefreshPending ? '刷新中' : '刷新数据'}
              aria-busy={manualRefreshPending || undefined}
              disabled={manualRefreshPending}
              onClick={() => void manualRefresh()}
            >
              <RefreshCw size={16} className={manualRefreshPending ? 'iconSpin' : undefined} aria-hidden="true" />
            </button>
          </div>
        </header>

        {(error || showSyncWarning) && (
          <div role="alert" className="warning warningRow floatingAlert">
            <span>{error || (snap ? `正在重连，显示上次同步的数据。${syncError?.detail}` : `首次同步未完成。${syncError?.detail}`)}</span>
            <div className="actionRow">
              <button type="button" className="btnGhostSm" disabled={manualRefreshPending} onClick={() => void manualRefresh()}>
                {manualRefreshPending ? '刷新中…' : '刷新'}
              </button>
              {error && (
                <button
                  type="button"
                  className="alertDismissBtn"
                  aria-label="关闭提示"
                  onClick={() => setError('')}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {syncError && snap && !showSyncWarning && page !== 'home' && (
        <p className="helperText" role="status">正在重连，当前显示上次同步的数据。</p>
      )}
      {page === 'home' && snap && <UpdateHint apiBase={apiBase} token={token} active={active} />}
      {page === 'home' && inviteNotice && <p role="status" className="helperText">{inviteNotice}</p>}

      {!snap ? (
        <section className="paper emptyState">
          <p className="emptyStateTitle">{syncError ? '等待重新同步小队数据' : '正在同步小队数据…'}</p>
          <button type="button" className="btnSecondary" disabled={manualRefreshPending} onClick={() => void manualRefresh()}>
            {manualRefreshPending ? '刷新中…' : '手动刷新'}
          </button>
        </section>
      ) : (
        <>
          {page === 'home' && (
            <HomeView
              snap={snap}
              active={active}
              reconnecting={Boolean(syncError)}
              game={game}
              custom={custom}
              busy={busy}
              busyKey={busyKey}
              onGameChange={setGame}
              onCustomChange={setCustom}
              candidates={candidates}
              nudgeCooldowns={nudgeCooldowns}
              onNudgeSent={handleNudgeSent}
              onRebook={(draft) => {
                resetNavigationFocus();
                setReservationDraft(draft);
                setPage('schedule');
              }}
              write={write}
            />
          )}

          {page === 'schedule' && scheduleSnap && (
            <section className="paper">
              <div className="cardHeaderRow">
                <h2 className="sectionHeading">三人共同空闲</h2>
                <span className="badgeSoft">北京时间</span>
              </div>
              {candidates.length ? (
                <div className="commonSlotList">
                  {candidates.slice(0, 5).map((c, i) => {
                    const n = scheduleSnap.nights.find((x) => x.id === c.nightId)!;
                    return (
                      <div key={i} className="commonSlotChip tabular">
                        <strong>{formatNightWeekday(n.dateKey)}</strong>
                        <span>
                          {formatSlotInNight(c.firstStart, n.dateKey)} –{' '}
                          {formatSlotInNight(c.availableUntil, n.dateKey)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="helperText">还没有三人连续至少 1 小时的共同空闲。</p>
              )}
              <div className="memberConfirmRow" aria-label="成员日程状态">
                {snap.members.map((m) => {
                  const available = m.schedule.some((p) => p.to > Math.ceil(snap.now / 1800000));
                  const label = available ? '已填空闲' : m.scheduleStatus === 'unavailable' ? '已确认没空' : '未填写';
                  return <span key={m.id} className={`confirmPill ${available ? 'isConfirmed' : ''}`}>{m.nickname} · {label}</span>;
                })}
              </div>
              <p className="helperText">每日周期为 06:00 至次日 06:00。</p>
            </section>
          )}
          {scheduleSnap && (page === 'schedule' || scheduleDirty) && (
            <ScheduleEditor
              key={snap.me.id}
              visible={page === 'schedule'}
              isDirty={scheduleDirty}
              setIsDirty={setScheduleDirty}
              snapshot={scheduleSnap}
              explicitlyUnavailable={snap.members.find((m) => m.id === snap.me.id)?.scheduleStatus === 'unavailable'}
              overrideDays={snap.members.find((m) => m.id === snap.me.id)?.overrideDays}
              windowProjectionReady={snap.scheduleWindowReady !== false}
              earliestStart={Math.ceil(snap.now / 1800000)}
              nowMs={snap.now}
              squadMembers={snap.members}
              isSaving={busy && busyKey === 'save-schedule'}
              saveError={saveError}
              onSave={saveSchedule}
              onRefreshLatest={reloadSchedule}
              onClearError={() => setSaveError(null)}
              onExitToHome={exitToHome}
            />
          )}
          {/* Like the daily editor, keep the member's weekly draft across tab and notification navigation. */}
          <WeeklyTemplate
            key={'weekly-' + snap.me.id}
            visible={page === 'schedule'}
            member={snap.members.find((m) => m.id === snap.me.id)!}
            now={snap.now}
            busy={busy}
            write={write}
          />
          {page === 'schedule' && (
            <>
              <ReservationPanel
                key={'reservations-' + snap.me.id}
                draft={reservationDraft}
                onDraftConsumed={() => setReservationDraft(null)}
                creation={reservationCreation}
                onCreate={createReservation}
                onChooseNewTime={chooseNewReservationTime}
                clientClock={snap.clientClock}
                now={snap.now}
                me={snap.me.id}
                members={snap.members}
                reservations={snap.reservations}
                notice={reservationNotice}
                game={game}
                custom={custom}
                candidates={candidates}
                busy={busy}
                write={write}
              />
            </>
          )}

          {page === 'messages' && (
            <MessagesView
              snap={snap}
              write={write}
              onMarkRead={handleMarkRead}
              onMarkAllRead={handleMarkAllRead}
              onJumpInvite={(inviteId) => {
                ++launchSequence.current;
                pendingExternalLaunchRef.current = null;
                setInviteLoading(false);
                setInviteNeedsFreshSnap(false);
                setInviteNotice('');
                setFocusReservation(null);
                setReservationNotice('');
                focusInviteRef.current = inviteId;
                setFocusInvite(inviteId);
                setPage('home');
              }}
              onJumpReservation={(reservationId) => {
                ++launchSequence.current;
                pendingExternalLaunchRef.current = null;
                setInviteLoading(false);
                setInviteNeedsFreshSnap(false);
                setInviteNotice('');
                focusInviteRef.current = null;
                setFocusInvite(null);
                setReservationNotice('');
                setFocusReservation(reservationId);
                setPage('schedule');
              }}
            />
          )}

          {page === 'me' && (
            <>
              <section className="paper">
                <div className="profileHead">
                  <AvatarDot name={snap.me.nickname} seed={snap.me.id} isMe />
                  <div>
                    <h2 className="sectionHeading">{snap.me.nickname}</h2>
                    <p className="helperText">
                      固定成员：{MEMBER_ROLE_LABELS[snap.me.id] ?? snap.me.id} · Android 客户端
                    </p>
                  </div>
                </div>

                <form className="stackForm" onSubmit={(e) => void handleSaveNickname(e)}>
                  <div className="fieldGroup">
                    <label className="fieldLabel" htmlFor="profile-nickname">
                      显示昵称
                    </label>
                    <div className="inlineInputRow">
                      <input
                        id="profile-nickname"
                        className="fieldInput"
                        value={nickname}
                        maxLength={24}
                        placeholder="输入你的昵称"
                        onChange={(e) => {
                          setNickname(e.target.value);
                          setNickDirty(true);
                          setNickNotice('');
                        }}
                        onBlur={() => setNickDirty(true)}
                      />
                      <button
                        type="submit"
                        className="btnPrimary"
                        disabled={busy || !nickname.trim() || nickname.trim() === snap.me.nickname}
                      >
                        {busyKey === 'save-nickname' ? '保存中…' : '保存'}
                      </button>
                    </div>
                    {nickDirty && !nickname.trim() && <p className="fieldError">昵称不能为空。</p>}
                    {nickNotice && (
                      <p role="status" className="statusBanner">
                        {nickNotice}
                      </p>
                    )}
                  </div>
                </form>
              </section>

              <AccountPanel
                key={snap.me.id}
                token={token}
                apiBase={apiBase}
                beginSessionChange={() => beginAccountSessionChange(token)}
              />

              <PushSettings token={token} apiBase={apiBase} />
              <NetworkDiagnostics report={diagnostics?.report ?? null} active={diagnostics?.active ?? false} onToggle={() => {
                const previous = measurement.current;
                const report = previous ?? new NetworkMeasurement();
                measurement.current = previous ? null : report;
                setDiagnostics({ report, active: !previous });
              }} />
              <VersionSettings key={'version-' + snap.me.id} token={token} apiBase={apiBase} memberId={snap.me.id} />
              <SuggestionBox key={'suggestion-' + snap.me.id} token={token} apiBase={apiBase} member={snap.me} />
            </>
          )}
        </>
      )}

      <nav className="bottomNav" aria-label="主导航">
        {NAV_TABS.map((tab) => {
          const isCurrent = page === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              className="bottomNavBtn"
              aria-current={isCurrent ? 'page' : undefined}
              onClick={() => {
                resetNavigationFocus();
                setPage(tab.id);
              }}
            >
              <span className="bottomNavIcon">
                {renderNavIcon(tab.id)}
                {tab.id === 'messages' && unreadMessages && (
                  <span className="navBadgeDot" aria-label="有未读消息" />
                )}
              </span>
              <span className="bottomNavLabel">{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </main>
  );
}

const appRoot = document.getElementById('root');
if (appRoot) {
  initTheme();
  createRoot(appRoot).render(<AppMain />);
}
