export function bestFutureSpan(cells, earliestStart) {
  const future = cells.filter(c => c.slot >= earliestStart);
  const peak = future.reduce((max, c) => Math.max(max, c.count), 0);
  if (!peak) return null;
  let best = null, current = null;
  for (const c of future) {
    if (c.count === peak) {
      if (current && c.slot === current.to) current.to++;
      else current = { from: c.slot, to: c.slot + 1 };
      if (!best || current.to - current.from > best.to - best.from) best = { ...current };
    } else current = null;
  }
  return best;
}

export function preserveElapsedPicks(saved, draft, earliestStart, unavailable) {
  const history = saved.map(p => ({ ...p, to: Math.min(p.to, earliestStart) })).filter(p => p.to > p.from);
  const future = unavailable ? [] : draft.map(p => ({ ...p, from: Math.max(p.from, earliestStart) })).filter(p => p.to > p.from);
  return { history, future, picks: [...history, ...future] };
}
