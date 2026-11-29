import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createReservationActionAttempts, isReservationActionPath} from '../reservation-action-attempts.mjs';

const path = '/api/reservations/92d259d7-1449-4065-9ab1-a0d4602598f3';
const makeStore = () => {
  let next = 0;
  return createReservationActionAttempts(() => String(++next));
};
test('only reservation mutations use scoped retry identities', () => {
  for (const action of ['confirm', 'change', 'cancel']) assert.equal(isReservationActionPath(path + '/' + action), true);
  for (const other of ['/api/reservations', '/api/invites', path, path + '/messages']) assert.equal(isReservationActionPath(other), false);
});

test('another action does not evict an uncertain request and request contents distinguish retries', () => {
  const store = makeStore(), edit = path + '/change', confirm = path + '/confirm';
  const attempt = store.begin(edit, {revision: 1, from: 4, to: 6});
  assert.notEqual(store.begin(confirm, {revision: 1}).id, attempt.id);
  assert.notEqual(store.begin(edit, {revision: 2, from: 4, to: 6}).id, attempt.id);
  assert.notEqual(store.begin(edit, {revision: 1, from: 4, to: 7}).id, attempt.id);
  assert.equal(store.begin(edit, {to: 6, from: 4, revision: 1}).id, attempt.id);
  attempt.finish();
  assert.notEqual(store.begin(edit, {revision: 1, from: 4, to: 6}).id, attempt.id);
});

test('retention is bounded and session reset discards pending identifiers', () => {
  const store = makeStore(), edit = path + '/change';
  const oldest = store.begin(edit, {revision: 0});
  for (let revision = 1; revision <= 24; revision++) store.begin(edit, {revision});
  assert.notEqual(store.begin(edit, {revision: 0}).id, oldest.id);
  const previous = store.begin(edit, {revision: 1});
  store.clear();
  const current = store.begin(edit, {revision: 1});
  assert.notEqual(current.id, previous.id);
  previous.finish(); // a late completion cannot clear the new account's identifier
  assert.equal(store.begin(edit, {revision: 1}).id, current.id);
});
