import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {reservationApi} from '../worker/reservations.mjs';

const now = Date.parse('2026-11-29T12:01:00+08:00');
const first = Math.floor(now / 1800000) + 4;
const basePath = '/api/reservations';
const mutation = () => crypto.randomUUID();
function setup(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('PRAGMA foreign_keys=ON');
  const dir = new URL('../worker/migrations/', import.meta.url);
  for (const name of readdirSync(dir).filter(x => x.endsWith('.sql')).sort()) {
    db.exec(readFileSync(new URL(name, dir), 'utf8'));
  }
  function prepare(sql, params = []) {
    return {
      bind(...values) { return prepare(sql, values); },
      async first() { return db.prepare(sql).get(...params) ?? null; },
      execute() {
        const statement = db.prepare(sql);
        if (/^SELECT\b/i.test(sql) || /\bRETURNING\b/i.test(sql)) return {results: statement.all(...params)};
        return {results: [], meta: statement.run(...params)};
      },
    };
  }
  const DB = {
    prepare,
    async batch(statements) {
      db.exec('BEGIN');
      try {
        const result = statements.map(stmt => stmt.execute());
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
  const call = (actor, path, body, clock = now) => reservationApi({DB}, {id: actor}, path, body, clock);
  const create = async (start = first) => {
    const result = await call('m1', basePath, {game: 'apex', mutation: mutation(), from: start, to: start + 2});
    assert.equal(result.status, 201);
    return result.value.reservation;
  };
  const action = (r, op, member, body, clock) => call(member, basePath + '/' + r.id + '/' + op, body, clock);
  const row = r => db.prepare('SELECT * FROM app_reservations WHERE id=?').get(r.id);
  const counts = () => ({
    events: db.prepare('SELECT count(*) AS n FROM app_reservation_events').get().n,
    jobs: db.prepare('SELECT count(*) AS n FROM app_push_jobs').get().n,
    reminders: db.prepare("SELECT id,status,due_at FROM app_push_jobs WHERE kind='reminder' ORDER BY id").all(),
  });
  const receipts = () => db.prepare('SELECT count(*) AS n FROM app_reservation_receipts').get().n;
  return {db, create, action, row, counts, receipts};
}
const payload = (r, fields = {}) => ({revision: r.revision, mutation: mutation(), ...fields});

test('original start/end is a no-op with or without the new identifier, but still checks revision and availability', async t => {
  const {action, create, counts, receipts, row} = setup(t);
  const r = await create();
  assert.equal((await action(r, 'confirm', 'm2', {revision: 1})).status, 200);
  const confirmed = (await action(r, 'confirm', 'm3', {revision: 2})).value.reservation;
  assert.equal(confirmed.state, 'confirmed');
  const baseRow = row(r), baseCounts = counts();
  assert.equal(baseCounts.reminders.length, 3);
  const input = {revision: confirmed.revision, from: r.from_slot, to: r.to_slot};

  for (const body of [input, {...input, mutation: mutation()}]) {
    const result = await action(r, 'change', 'm2', body, now + 123);
    assert.equal(result.status, 200);
    assert.equal(result.changed, false);
    assert.deepEqual({...result.value.reservation}, {...confirmed});
    assert.deepEqual(row(r), baseRow);
    assert.deepEqual(counts(), baseCounts);
  }
  assert.equal(receipts(), 1);
  assert.equal((await action(r, 'change', 'm2', {...input, revision: 1})).status, 409);
  assert.equal((await action(r, 'change', 'm2', {...input, revision: 1, mutation: mutation()})).status, 409);
  assert.equal((await action(r, 'change', 'm2', input, input.from * 1800000)).status, 400);
  assert.equal((await action(r, 'cancel', 'm3', {revision: confirmed.revision})).status, 200);
  assert.equal((await action(r, 'change', 'm2', {...input, revision: confirmed.revision + 1})).status, 409);
});

for (const op of ['confirm', 'change', 'cancel']) {
  test(op + ' executes once for repeated requests with the same identifier and returns the original receipt after later changes', async t => {
    const {action, create, counts, receipts, row} = setup(t);
    const r = await create();
    const before = counts();
    const body = payload(r, op === 'change' ? {from: first + 2, to: first + 4} : {});
    const [original, repeated] = await Promise.all([
      action(r, op, 'm2', body),
      action(r, op, 'm2', body),
    ]);
    assert.equal(original.status, 200);
    assert.equal(original.changed, true);
    assert.equal(original.value.reservation.revision, 2);
    assert.equal(repeated.status, 200);
    assert.equal(repeated.changed, false);
    assert.deepEqual(repeated.value, original.value);
    assert.equal(row(r).revision, 2);
    assert.equal(counts().events, before.events + 3);
    assert.equal(counts().jobs, before.jobs + 3);
    assert.equal(receipts(), 1);

    if (op !== 'cancel') {
      // A teammate commits again before the original sender replays the request.
      const laterWrite = await action(r, 'confirm', 'm3', {revision: 2});
      assert.equal(laterWrite.status, 200);
      assert.equal(row(r).revision, 3);
      assert.equal((await action(r, op, 'm2', {...body, mutation: mutation()})).status, 409);
    }
    const updated = row(r), updateCounts = counts();
    const afterStart = (body.from ?? r.from_slot) * 1800000 + 1;
    const replay = await action(r, op, 'm2', body, afterStart);
    assert.equal(replay.status, 200);
    assert.equal(replay.changed, false);
    assert.deepEqual(replay.value, original.value);
    assert.deepEqual(row(r), updated);
    assert.deepEqual(counts(), updateCounts);
    assert.equal(receipts(), 1);
  });
}

test('receipt key cannot be reused for a different action, version, slot, or reservation; members have independent keys', async t => {
  const {action, create, counts, receipts, row} = setup(t);
  const a = await create();
  const b = await create(first + 6);
  const body = payload(a, {from: first + 2, to: first + 4});
  assert.equal((await action(a, 'change', 'm2', body)).status, 200);
  const before = counts();
  const mismatch = [
    action(a, 'change', 'm2', {...body, revision: 2}),
    action(a, 'change', 'm2', {...body, to: first + 5}),
    action(b, 'change', 'm2', body),
    action(a, 'cancel', 'm2', body),
  ];
  for (const p of mismatch) {
    const result = await p;
    assert.equal(result.status, 409);
    assert.equal(result.value.error, 'reservation_mutation_mismatch');
  }
  assert.deepEqual(counts(), before);
  assert.equal(receipts(), 1);
  assert.equal((await action(a, 'confirm', 'm3', body)).status, 409);
  const accepted = await action(a, 'confirm', 'm3', {...body, revision: 2});
  assert.equal(accepted.status, 200);
  assert.equal(accepted.value.reservation.r3, 1);
  assert.equal(row(a).revision, 3);
  assert.equal(receipts(), 2);
});

test('a real conflicting time change still fails, and a legacy client can reschedule to a free slot', async t => {
  const {action, create, counts, receipts, row} = setup(t);
  const a = await create();
  const b = await create(first + 6);
  const original = row(a), before = counts();
  assert.equal((await action(a, 'change', 'm3', payload(a, {from: b.from_slot, to: b.to_slot}))).status, 409);
  assert.equal((await action(a, 'confirm', 'm3', {revision: 1, mutation: 'too-short'})).status, 400);
  assert.deepEqual(row(a), original);
  assert.deepEqual(counts(), before);
  assert.equal(receipts(), 0);
  const legacy = await action(a, 'change', 'm3', {revision: 1, from: first + 2, to: first + 4});
  assert.equal(legacy.status, 200);
  assert.equal(legacy.changed, true);
  assert.equal(legacy.value.reservation.from_slot, first + 2);
  assert.equal(legacy.value.reservation.r3, 1);
});

test('reservation update, messages, and the staged receipt roll back together if recording the result fails', async t => {
  const {db, action, create, counts, receipts, row} = setup(t);
  const r = await create(), before = counts(), original = row(r), body = payload(r);
  db.exec("CREATE TRIGGER fail_test_receipt BEFORE UPDATE OF response_json ON app_reservation_receipts BEGIN SELECT RAISE(ABORT,'test storage failure'); END");
  await assert.rejects(action(r, 'confirm', 'm2', body), /test storage failure/);
  assert.deepEqual(row(r), original);
  assert.deepEqual(counts(), before);
  assert.equal(receipts(), 0);

  db.exec('DROP TRIGGER fail_test_receipt');
  assert.equal((await action(r, 'confirm', 'm2', body)).status, 200);
  assert.equal(receipts(), 1);
});
