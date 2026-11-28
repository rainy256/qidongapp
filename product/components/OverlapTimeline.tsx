import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ChevronDown } from 'lucide-react';
import { DensityBar } from '../../src/original/components/DensityBar';
import type { SlotDensityCell } from '../../src/original/domain/recommend';
import { formatDuration, formatSlotInNight, formatSpanInNight, slotToShanghaiParts } from '../../src/original/domain/time';
import type { Candidate, Night, Slot, Span } from '../../src/original/domain/types';
import { cellsPerRow, chunkCells, overlapWindows, tickIndices } from './overlap-layout.mjs';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

function readInnerTrackWidth(container: HTMLElement): number | null {
  const rowEl =
    container.querySelector<HTMLElement>('.overlapCard .overlapRowBlock') ??
    container.querySelector<HTMLElement>('.overlapRowBlock');
  if (rowEl && rowEl.clientWidth > 0) return rowEl.clientWidth;

  const segEl =
    container.querySelector<HTMLElement>('.overlapCard .overlapSegment') ??
    container.querySelector<HTMLElement>('.overlapSegment');
  if (segEl && segEl.clientWidth > 0) {
    const cs = window.getComputedStyle(segEl);
    const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const inner = Math.floor(segEl.clientWidth - padX);
    if (inner > 0) return inner;
  }

  const cardEl = container.querySelector<HTMLElement>('.overlapCard');
  if (cardEl && cardEl.clientWidth > 0) {
    const cs = window.getComputedStyle(cardEl);
    const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const segChrome = window.innerWidth < 480 ? 14 : 16;
    const inner = Math.floor(cardEl.clientWidth - padX - segChrome);
    if (inner > 0) return inner;
  }

  return null;
}

type Props = Readonly<{
  night: Night; cells: readonly SlotDensityCell[]; earliestStart: Slot;
  draftSpans: readonly Span[]; showMyTrack: boolean; hasUnsavedDraft?: boolean;
  targetPlayers: number; durationSlots: number; bestCandidate: Candidate | null;
}>;

export function OverlapTimeline({ night, cells, earliestStart, draftSpans, showMyTrack,
  hasUnsavedDraft = false, targetPlayers, durationSlots, bestCandidate }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState(false);
  const [width, setWidth] = useState(0);
  const [measuredTrackWidth, setMeasuredTrackWidth] = useState<number | null>(null);
  const [canHover, setCanHover] = useState(() =>
    typeof window !== 'undefined' ? Boolean(window.matchMedia?.('(hover: hover)').matches) : false,
  );
  const [selected, setSelected] = useState<Slot | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(hover: hover)');
    const update = () => setCanHover(mq.matches);
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);

  useIsomorphicLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => {
      const nextWidth = el.clientWidth;
      setWidth((prev) => (prev === nextWidth ? prev : nextWidth));
      const nextTrack = readInnerTrackWidth(el);
      setMeasuredTrackWidth((prev) => (prev === nextTrack ? prev : nextTrack));
      setMeasured(true);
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

  useEffect(() => { setSelected(null); setExpanded(false); }, [night.id]);
  const { windows, overlapCount, future } = useMemo(() => overlapWindows(cells, earliestStart), [cells, earliestStart]);
  const wide = width >= 560 && canHover;

  useIsomorphicLayoutEffect(() => {
    if (!measured || wide) return;
    const el = root.current;
    if (!el) return;
    const nextTrack = readInnerTrackWidth(el);
    if (nextTrack !== null) {
      setMeasuredTrackWidth((prev) => (prev === nextTrack ? prev : nextTrack));
    }
  }, [measured, wide, width, windows.length, expanded, night.id]);

  const fallbackInset = width > 0 && width < 440 ? 32 : 38;
  const trackWidth = Math.max(70, measuredTrackWidth ?? ((width || 320) - fallbackInset));
  const maxPerRow = cellsPerRow(trackWidth);
  const fullThreshold = Math.max(1, targetPlayers);

  function renderRows(list: readonly SlotDensityCell[]) {
    return chunkCells(list, maxPerRow).map(row => {
      const first = row[0].slot, end = row[row.length - 1].slot + 1;
      const picked = row.find(c => c.slot === selected);
      const midnightIndex = row.findIndex(c => { const t = slotToShanghaiParts(c.slot); return t.hour === 0 && t.minute === 0; });
      const levels = row.map(c => Math.min(3, Math.max(0, c.count)));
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
      return <div key={first} className="overlapRowBlock">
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
            const mine = showMyTrack && draftSpans.some(s => cell.slot >= s.from && cell.slot < s.to);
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
            ].filter(Boolean).join(' ');
            return <button type="button" key={cell.slot}
              className={cellClass}
              style={isPeakCenter ? ({ '--twinkle-delay': `${(cell.slot % 11) * .17}s` } as CSSProperties) : undefined}
              aria-label={`${formatSlotInNight(cell.slot, night.dateKey)} 至 ${formatSlotInNight(cell.slot + 1, night.dateKey)}，${cell.count}人空闲${cell.memberNames.length ? '：'+cell.memberNames.join('、') : ''}`}
              aria-pressed={selected === cell.slot} onClick={() => setSelected(v => v === cell.slot ? null : cell.slot)}>
              {isPeakCenter && <span className="overlapShimmer" aria-hidden="true"/>}
              {isPeakCenter && <span className="twinkleStar" aria-hidden="true">✦</span>}
              <span className="overlapCellCount tabular">{cell.count}</span>
            </button>;
          })}
        </div>
        {row.length >= 4 && <div className="overlapTicks tabular" aria-hidden="true">
          {tickIndices(row.length, trackWidth).filter(i => i > 0 && i < row.length).map(i =>
            <span key={i} style={{ left: `${i / row.length * 100}%` }}>{slotToShanghaiParts(first + i).hhmm}</span>)}
          {midnightIndex > 0 && <i className="overlapMidnightTick" style={{ left: `${midnightIndex / row.length * 100}%` }}/> }
        </div>}
        {picked && <small className="overlapReadout" role="status">{formatSlotInNight(picked.slot, night.dateKey)}–{formatSlotInNight(picked.slot+1, night.dateKey)} · {picked.count} 人{picked.memberNames.length ? `（${picked.memberNames.join('、')}）` : '有空'}</small>}
      </div>;
    });
  }

  // Only wide hover-capable desktop layouts use DensityBar; phones, foldables,
  // and touch tablets always get the tappable OverlapTimeline that filters past slots.
  return <div className="adaptiveTimeline" ref={root}>
    {!measured ? null : wide ? <DensityBar night={night} cells={cells} earliestStart={earliestStart} draftSpans={draftSpans}
      showMyTrack={showMyTrack} hasUnsavedDraft={hasUnsavedDraft} targetPlayers={targetPlayers}
      durationSlots={durationSlots} bestCandidate={bestCandidate}/> : <div className="mobileTimelineWrap">
      <div className="overlapCard">
        <div className="overlapHeader"><strong className="overlapTitle">当晚重合</strong>
          <span className="overlapCount tabular">{overlapCount ? `${overlapCount} 段重合` : '暂无重合'}</span></div>
        {!windows.length ? <p className="overlapEmpty">{!future.length ? '今日时段已过，可切换后续日期。' : '还没有 2 人以上共同空闲的未来时段。'}</p> :
          <div className="overlapSegments">{windows.map(w => <div key={w.cells[0].slot} className="overlapSegment">
            <div className="overlapRunLabels">{w.runs.map(r => <div key={r.from} className={`overlapRunLabel${r.peak >= targetPlayers ? ' full' : ''}`}>
              <strong>{formatSpanInNight(night, r)}</strong><span>{r.minimum >= targetPlayers ? '3人齐' : r.peak >= targetPlayers ? '2–3人' : '2人'} · {formatDuration(r.to-r.from)}</span>
            </div>)}</div>
            {renderRows(w.cells)}
          </div>)}</div>}
        <div className="overlapLegend" aria-label="图例">{[0,1,2,3].map(n => <span className="legendItem" key={n}><i className={`legendSwatch overlapLevel_${n}`}/>{n}人</span>)}</div>
        {showMyTrack && <small className="overlapReadout"><i className="overlapMyLegend"/> {hasUnsavedDraft ? '我的草稿时间' : '我的时间'}</small>}
        <small className="overlapReadout">点击格子查看成员；每格30分钟。</small>
      </div>
      {future.length > 0 && <details className="disclosureInner" open={expanded} onToggle={e => setExpanded(e.currentTarget.open)}>
        <summary className="disclosureSummaryInner"><span>展开完整剩余时间轴</span><ChevronDown size={16} className="disclosureChevron" aria-hidden="true"/></summary>
        {expanded && <div className="disclosureContentInner overlapSegment">{renderRows(future)}

        </div>}
      </details>}
    </div>}
  </div>;
}
