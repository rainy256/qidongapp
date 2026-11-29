const MAX_PENDING = 24;

export function isReservationActionPath(path) {
  return /^\/api\/reservations\/[0-9a-f-]{36}\/(confirm|cancel|change)$/.test(path);
}

// Keep distinct uncertain requests independent until their outcome is known.
export function createReservationActionAttempts(createId = () => crypto.randomUUID()) {
  const pending = new Map();
  return {
    begin(path, {revision, from, to}) {
      const key = JSON.stringify(path.endsWith('/change') ? [path, revision, from, to] : [path, revision]);
      const entry = pending.get(key) ?? {id: createId()};
      pending.delete(key);
      pending.set(key, entry);
      if (pending.size > MAX_PENDING) pending.delete(pending.keys().next().value);
      return {
        id: entry.id,
        finish() {
          if (pending.get(key) === entry) pending.delete(key);
        },
      };
    },
    clear() { pending.clear(); },
  };
}
