const operations = new Set(['check_update', 'save_schedule']);
const reasons = new Set(['offline', 'network', 'timeout', 'invalid_response', 'http_error',
  'unauthorized', 'rate_limited', 'upstream_unavailable', 'version_unavailable',
  'release_http', 'release_timeout', 'release_network', 'release_response']);
const statusValid = value => value === null || (Number.isInteger(value) && value >= 100 && value <= 599);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const maxBytes = 8192;

export async function acceptFeedback(req, env, member, now, json) {
  const invalid = () => json({error: 'invalid_feedback'}, 400);
  if (!req.body) return invalid();
  const reader = req.body.getReader();
  const bytes = new Uint8Array(maxBytes);
  let size = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    if (size + value.length > maxBytes) {
      await reader.cancel();
      return json({error: 'feedback_too_large'}, 413);
    }
    bytes.set(value, size);
    size += value.length;
  }
  let b;
  try { b = JSON.parse(new TextDecoder().decode(bytes.subarray(0, size))); }
  catch { return invalid(); }

  if (!b || b.memberId !== member.id) return json({error: 'feedback_owner_mismatch'}, 403);
  if (typeof b.id !== 'string' || !/^[a-f0-9]{16}$/.test(b.id) ||
      typeof b.installationId !== 'string' || !uuid.test(b.installationId) ||
      typeof b.appVersion !== 'string' || !/^\d{1,4}\.\d{1,3}\.\d{1,3}$/.test(b.appVersion) ||
      !Number.isSafeInteger(b.occurredAt) || b.occurredAt <= 0) return invalid();

  let message = null;
  if (b.kind === 'suggestion') {
    if (typeof b.message !== 'string') return invalid();
    message = b.message.trim();
    if (!message || message.length > 1000) return invalid();
  } else if (b.kind === 'error') {
    if (!operations.has(b.operation) || !reasons.has(b.reason) || !statusValid(b.httpStatus) ||
        !statusValid(b.upstreamStatus) || !Number.isSafeInteger(b.elapsedMs) || b.elapsedMs < 0) return invalid();
  } else return invalid();

  const error = b.kind === 'error';
  const result = await env.DB.prepare(`
    INSERT INTO app_feedback (member_id, id, member_nickname, installation_id, app_version, kind,
      occurred_at, received_at, operation, reason, http_status, upstream_status, elapsed_ms, message)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
    WHERE (SELECT count(*) FROM app_feedback WHERE member_id = ? AND received_at > ?) < 60
    ON CONFLICT(member_id, id) DO NOTHING
  `).bind(member.id, b.id, member.nickname, b.installationId, b.appVersion, b.kind, b.occurredAt, now,
    error ? b.operation : null, error ? b.reason : null, error ? b.httpStatus : null,
    error ? b.upstreamStatus : null, error ? b.elapsedMs : null, message, member.id, now - 900000).run();
  if (!result.meta.changes) {
    const existing = await env.DB.prepare('SELECT id FROM app_feedback WHERE member_id = ? AND id = ?')
      .bind(member.id, b.id).first();
    if (!existing) return json({error: 'rate_limited'}, 429);
  }
  return json({id: b.id}, result.meta.changes ? 201 : 200);
}
