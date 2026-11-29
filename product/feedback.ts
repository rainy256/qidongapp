import { ApiError, apiRequest } from './types';

export const appVersion = import.meta.env.VITE_APP_VERSION || '0.1.0';
type ErrorDetails = {
  kind: 'error';
  operation: 'check_update' | 'save_schedule';
  reason: string;
  httpStatus: number | null;
  upstreamStatus: number | null;
  elapsedMs: number;
};
type Details = ErrorDetails | { kind: 'suggestion'; message: string };
type Feedback = Details & { id: string; memberId: string; installationId: string; appVersion: string; occurredAt: number };
type Outbox = { pending: Feedback[]; lastSuggestion?: string };
const key = (memberId: string) => 'qidong.feedback.v1.' + memberId;
const installationKey = 'qidong.installation.v1';
const listeners = new Set<() => void>();
const sending = new Set<string>();
const retryAfter = new Map<string, number>();

function read(memberId: string): Outbox {
  const stored = localStorage.getItem(key(memberId));
  return stored ? JSON.parse(stored) : {pending: []};
}

function save(memberId: string, box: Outbox) {
  localStorage.setItem(key(memberId), JSON.stringify(box));
  for (const notify of listeners) notify();
}

export function subscribeFeedback(notify: () => void) {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
}

export function lastSuggestionId(memberId: string): string | null {
  try { return read(memberId).lastSuggestion ?? null; } catch { return null; }
}

export function feedbackStatus(memberId: string, id: string) {
  try { return read(memberId).pending.some(row => row.id === id) ? '待发送' : '已送达'; }
  catch { return '状态暂不可用'; }
}

export function getInstallationId() {
  let id = localStorage.getItem(installationKey);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(installationKey, id);
  }
  return id;
}

// Capture the member and credential together. Retries run only against the outbox
// of the member confirmed by the latest authenticated squad snapshot.
export function queueFeedback(apiBase: string, token: string, memberId: string, details: Details) {
  try {
    const box = read(memberId);
    if (box.pending.filter(row => row.kind === details.kind).length >= 30) return null;
    const id = crypto.randomUUID().replaceAll('-', '').slice(-16);
    const row = {...details, id, memberId, appVersion, occurredAt: Date.now(), installationId: getInstallationId()};
    box.pending.push(row);
    if (row.kind === 'suggestion') box.lastSuggestion = id;
    save(memberId, box);
    void flushFeedback(apiBase, token, memberId);
    return id;
  } catch { return null; }
}

export async function flushFeedback(apiBase: string, token: string, memberId: string) {
  if (sending.has(memberId) || navigator.onLine === false || Date.now() < (retryAfter.get(memberId) ?? 0)) return;
  sending.add(memberId);
  try {
    let row: Feedback | undefined;
    while ((row = read(memberId).pending[0])) {
      const ack = await apiRequest<{id: string}>(apiBase, '/api/feedback', token, row);
      if (ack?.id !== row.id) throw new Error('missing_feedback_receipt');
      // A user can queue another item while this request is in flight.
      const latest = read(memberId);
      latest.pending = latest.pending.filter(item => item.id !== ack.id);
      save(memberId, latest);
    }
    retryAfter.delete(memberId);
  } catch {
    retryAfter.set(memberId, Date.now() + 30000);
  } finally { sending.delete(memberId); }
}

const apiReasons = new Set(['unauthorized', 'rate_limited', 'upstream_unavailable', 'version_unavailable']);
const releaseReasons = new Set(['release_http', 'release_timeout', 'release_network', 'release_response']);

export function errorDetails(operation: ErrorDetails['operation'], error: unknown, started: number): ErrorDetails {
  let reason: string;
  let httpStatus = null;
  let upstreamStatus = null;
  if (error instanceof ApiError) {
    httpStatus = error.status;
    reason = apiReasons.has(error.code) ? error.code : 'http_error';
    if (reason === 'version_unavailable' && error.reason && releaseReasons.has(error.reason)) {
      reason = error.reason;
      const status = error.upstreamStatus;
      if (typeof status === 'number' && Number.isInteger(status) && status >= 100 && status <= 599) upstreamStatus = status;
    }
  } else if (error instanceof SyntaxError) reason = 'invalid_response';
  else if (navigator.onLine === false) reason = 'offline';
  else if (error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name)) reason = 'timeout';
  else reason = 'network';
  return {kind: 'error', operation, reason, httpStatus, upstreamStatus, elapsedMs: Math.max(0, Math.round(performance.now() - started))};
}
