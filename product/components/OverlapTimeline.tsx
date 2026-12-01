import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ChevronDown } from 'lucide-react';
import type { SlotDensityCell } from '../../src/original/domain/recommend';
import { formatSlotInNight, slotToShanghaiParts } from '../../src/original/domain/time';
import type { Candidate, Night, Slot, Span } from '../../src/original/domain/types';
import { cellsPerRow, chunkCells, overlapWindows, tickIndices } from './overlap-layout.mjs';
import { WatchScheduleDial, type WatchMemberTrack } from './WatchScheduleDial';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

function readInnerTrackWidth(container: HTMLElement): number | null {
  const rowEl = container.querySelector<HTMLElement>('.overlapRowBlock');
  if (rowEl && rowEl.clientWidth > 0) return rowEl.clientWidth;

  const segEl = container.querySelector<HTMLElement>('.overlapSegment');
  if (segEl && segEl.clientWidth > 0) {
    const cs = window.getComputedStyle(segEl);
    const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const inner = Math.floor(segEl.clientWidth - padX);
    if (inner > 0) return inner;
  }

  return null;
}

function buildFallbackTracks(
  night: Night,
  cells: readonly SlotDensityCell[],
  draftSpans: readonly Span[],
  showMyTrack: boolean,
): WatchMemberTrack[] {
  const cellBySlot = new Map(cells.map((c) => [c.slot, c]));
  const distinctNames: string[] = [];
  for (const c of cells) {
    for (const name of c.memberNames) {
      if (!distinctNames.includes(name)) distinctNames.push(name);
    }
  }
  const slotsFor = (pred: (slot: Slot, cell?: SlotDensityCell) => boolean): boolean[] =>
    Array.from({ length: 48 }, (_, i) => {
      const s = night.from + i;
      return pred(s, cellBySlot.get(s));
    });

  const meSlots = slotsFor((slot, cell) => {
    if (showMyTrack && draftSpans.some((sp) => slot >= sp.from && slot < sp.to)) return true;
    const firstName = distinctNames[0];
    return Boolean(firstName && cell?.memberNames.includes(firstName));
  });

  const t1Name = distinctNames[1] ?? '队友二';
  const t2Name = distinctNames[2] ?? '队友三';

  return [
    { id: 'm1', nickname: distinctNames[0] ?? '我', isMe: true, slots48: meSlots },
    {
      id: 'm3',
      nickname: t1Name,
      isMe: false,
      slots48: slotsFor((_, cell) => Boolean(cell?.memberNames.includes(t1Name))),
    },
    {
      id: 'm2',
      nickname: t2Name,
      isMe: false,
      slots48: slotsFor((_, cell) => Boolean(cell?.memberNames.includes(t2Name))),
    },
  ];
}

type Props = Readonly<{
  night: Night;
  cells: readonly SlotDensityCell[];
  earliestStart: Slot;
  draftSpans: readonly Span[];
  showMyTrack: boolean;
  hasUnsavedDraft?: boolean;
  targetPlayers: number;
  durationSlots: number;
  bestCandidate: Candidate | null;
  tracks?: readonly WatchMemberTrack[];
  nowMs?: number;
  onJumpNow?: () => void;
}>;

export function OverlapTimeline({
  night,
  cells,
  earliestStart,
  draftSpans,
  showMyTrack,
  targetPlayers,
  tracks,
  nowMs,
  onJumpNow,
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [measuredTrackWidth, setMeasuredTrackWidth] = useState<number | null>(null);
  const [selected, setSelected] = useState<Slot | null>(null);
  const [expanded, setExpanded] = useState(false);

  useIsomorphicLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => {
      const nextWidth = el.clientWidth;
      setWidth((prev) => (prev === nextWidth ? prev : nextWidth));
      const nextTrack = readInnerTrackWidth(el);
      setMeasuredTrackWidth((prev) => (prev === nextTrack ? prev : nextTrack));
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measure);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  useEffect(() => {
    setSelected(null);
    setExpanded(false);
  }, [night.id]);

  const { future } = useMemo(() => overlapWindows(cells, earliestStart), [cells, earliestStart]);

  useIsomorphicLayoutEffect(() => {
    if (!expanded) return;
    const el = root.current;
    if (!el) return;
    const nextTrack = readInnerTrackWidth(el);
    if (nextTrack !== null) {
      setMeasuredTrackWidth((prev) => (prev === nextTrack ? prev : nextTrack));
    }
  }, [expanded, width, night.id]);

  const resolvedTracks = useMemo(
    () => (tracks && tracks.length > 0 ? tracks : buildFallbackTracks(night, cells, draftSpans, showMyTrack)),
    [tracks, night, cells, draftSpans, showMyTrack],
  );

  const fallbackInset = width > 0 && width < 440 ? 32 : 38;
  const trackWidth = Math.max(70, measuredTrackWidth ?? ((width || 320) - fallbackInset));
  const maxPerRow = cellsPerRow(trackWidth);
  const fullThreshold = Math.max(1, targetPlayers);

  function renderRows(list: readonly SlotDensityCell[]) {
    return chunkCells(list, maxPerRow).map((row) => {
      const first = row[0].slot;
      const end = row[row.length - 1].slot + 1;
      const picked = row.find((c) => c.slot === selected);
      const midnightIndex = row.findIndex((c) => {
        const t = slotToShanghaiParts(c.slot);
        return t.hour === 0 && t.minute === 0;
      });
      const levels = row.map((c) => Math.min(3, Math.max(0, c.count)));
      const peakCenters = new Set<number>();
      let runStart = -1;
      for (let i = 0; i <= row.length; i++) {
        const isFullCell =
          i < row.length &&
          row[i].count >= fullThreshold &&
          (runStart < 0 || row[i].slot === row[i - 1].slot + 1);
        if (isFullCell) {
          if (runStart < 0) runStart = i;
        } else {
          if (runStart >= 0) {
            peakCenters.add(Math.floor((runStart + (i - 1)) / 2));
            runStart = -1;
          }
          if (i < row.length && row[i].count >= fullThreshold) {
            runStart = i;
          }
        }
      }
      return (
        <div key={first} className="overlapRowBlock">
          <div className="overlapRowMeta tabular">
            <span>{formatSlotInNight(first, night.dateKey)}</span>
            <span>{formatSlotInNight(end, night.dateKey)}</span>
          </div>
          <div className="overlapGrid" style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}>
            {row.map((cell, idx) => {
              const level = levels[idx];
              const joinLeft = idx > 0 && row[idx - 1].slot + 1 === cell.slot && levels[idx - 1] === level;
              const joinRight = idx < row.length - 1 && row[idx + 1].slot === cell.slot + 1 && levels[idx + 1] === level;
              const full = cell.count >= fullThreshold;
              const isPeakCenter = peakCenters.has(idx);
              const mine = showMyTrack && draftSpans.some((s) => cell.slot >= s.from && cell.slot < s.to);
              const parts = slotToShanghaiParts(cell.slot);
              const midnight = parts.hour === 0 && parts.minute === 0;
              const cellClass = [
                'overlapCell',
                `overlapLevel_${level}`,
                full ? 'isFullOverlap' : '',
                isPeakCenter ? 'isPeakCenter' : '',
                joinLeft ? 'joinLeft' : '',
                joinRight ? 'joinRight' : '',
                mine ? 'isMineSlot' : '',
                midnight ? 'isMidnightSlot' : '',
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <button
                  type="button"
                  key={cell.slot}
                  className={cellClass}
                  style={
                    isPeakCenter
                      ? ({ '--twinkle-delay': `${(cell.slot % 11) * 0.17}s` } as CSSProperties)
                      : undefined
                  }
                  aria-label={`${formatSlotInNight(cell.slot, night.dateKey)} 至 ${formatSlotInNight(cell.slot + 1, night.dateKey)}，${cell.count}人空闲${cell.memberNames.length ? '：' + cell.memberNames.join('、') : ''}`}
                  aria-pressed={selected === cell.slot}
                  onClick={() => setSelected((v) => (v === cell.slot ? null : cell.slot))}
                >
                  {isPeakCenter && <span className="overlapShimmer" aria-hidden="true" />}
                  {isPeakCenter && (
                    <span className="twinkleStar" aria-hidden="true">
                      ✦
                    </span>
                  )}
                  <span className="overlapCellCount tabular">{cell.count}</span>
                </button>
              );
            })}
          </div>
          {row.length >= 4 && (
            <div className="overlapTicks tabular" aria-hidden="true">
              {tickIndices(row.length, trackWidth)
                .filter((i) => i > 0 && i < row.length)
                .map((i) => (
                  <span key={i} style={{ left: `${(i / row.length) * 100}%` }}>
                    {slotToShanghaiParts(first + i).hhmm}
                  </span>
                ))}
              {midnightIndex > 0 && (
                <i className="overlapMidnightTick" style={{ left: `${(midnightIndex / row.length) * 100}%` }} />
              )}
            </div>
          )}
          {picked && (
            <small className="overlapReadout" role="status">
              {formatSlotInNight(picked.slot, night.dateKey)}–{formatSlotInNight(picked.slot + 1, night.dateKey)} ·{' '}
              {picked.count} 人{picked.memberNames.length ? `（${picked.memberNames.join('、')}）` : '有空'}
            </small>
          )}
        </div>
      );
    });
  }

  return (
    <div className="adaptiveTimeline" ref={root}>
      <div className="mobileTimelineWrap">
        <WatchScheduleDial
          night={night}
          earliestStart={earliestStart}
          nowMs={nowMs}
          targetPlayers={targetPlayers}
          tracks={resolvedTracks}
          onJumpNow={onJumpNow}
        />

        {future.length > 0 && (
          <details
            className="disclosureInner"
            open={expanded}
            onToggle={(e) => setExpanded(e.currentTarget.open)}
          >
            <summary className="disclosureSummaryInner">
              <span>展开完整剩余时间轴</span>
              <ChevronDown size={16} className="disclosureChevron" aria-hidden="true" />
            </summary>
            {expanded && <div className="disclosureContentInner overlapSegment">{renderRows(future)}</div>}
          </details>
        )}
      </div>
    </div>
  );
}
