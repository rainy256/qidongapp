import type { SlotDensityCell } from '../../src/original/domain/recommend';
import type { Span, Pick } from '../../src/original/domain/types';
export function bestFutureSpan(cells: readonly SlotDensityCell[], earliestStart: number): Span | null;
export function preserveElapsedPicks(saved: readonly Pick[], draft: readonly Pick[], earliestStart: number, unavailable: boolean): { history: Pick[]; future: Pick[]; picks: Pick[] };
