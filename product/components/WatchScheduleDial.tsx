import { useEffect, useId, useMemo, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Moon, Sun } from 'lucide-react';
import { formatNightShort, formatSlotInNight, slotToShanghaiParts } from '../../src/original/domain/time';
import type { Night, Slot } from '../../src/original/domain/types';
import { useIsDarkTheme } from '../theme';

export type WatchMemberTrack = Readonly<{
  id: string;
  nickname: string;
  isMe: boolean;
  /** Length 48 boolean availability array for night.from .. night.from + 47 */
  slots48: readonly boolean[];
}>;

export type WatchScheduleDialProps = Readonly<{
  night: Night;
  earliestStart: Slot;
  nowMs?: number;
  targetPlayers: number;
  tracks: readonly WatchMemberTrack[];
  onJumpNow?: () => void;
  onSelectSlot?: (slot: Slot) => void;
}>;

type HalfKey = 'evening' | 'daytime';

type HalfSlot = {
  idx: number;
  absSlot: Slot;
  t: string;
  e: string;
  nextDay: boolean;
  m: [boolean, boolean, boolean];
};

const MS_SLOT = 1800000;
const MS_HOUR = 3600000;
const BJ_OFFSET = 8 * MS_HOUR;
const WK_NAMES = ['日', '一', '二', '三', '四', '五', '六'] as const;

/**
 * Maps half-day slot boundary index s (0..24, starting from 06:00 or 18:00)
 * onto true 12-hour clock angles where 00:00 (evening) and 12:00 (daytime) sit at 12 o'clock (0°/360°),
 * and 06:00 / 18:00 sit at 6 o'clock (180°).
 */
function slotDeg(s: number): number {
  return 180 + s * 15;
}

function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function arcPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const [x0, y0] = polar(cx, cy, r, a0);
  const [x1, y1] = polar(cx, cy, r, a1);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

function wedgePath(cx: number, cy: number, rIn: number, rOut: number, a0: number, a1: number): string {
  const [ox0, oy0] = polar(cx, cy, rOut, a0);
  const [ox1, oy1] = polar(cx, cy, rOut, a1);
  const [ix1, iy1] = polar(cx, cy, rIn, a1);
  const [ix0, iy0] = polar(cx, cy, rIn, a0);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M ${ox0.toFixed(2)} ${oy0.toFixed(2)} A ${rOut} ${rOut} 0 ${large} 1 ${ox1.toFixed(2)} ${oy1.toFixed(2)} L ${ix1.toFixed(2)} ${iy1.toFixed(2)} A ${rIn} ${rIn} 0 ${large} 0 ${ix0.toFixed(2)} ${iy0.toFixed(2)} Z`;
}

function starPath(x: number, y: number, ro: number, ri: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? ro : ri;
    const a = ((i * 45 - 90) * Math.PI) / 180;
    pts.push(`${(x + r * Math.cos(a)).toFixed(2)},${(y + r * Math.sin(a)).toFixed(2)}`);
  }
  return `M ${pts[0]} L ${pts.slice(1).join(' L ')} Z`;
}

function runsOf(slots: readonly HalfSlot[], pred: (s: HalfSlot) => boolean): [number, number][] {
  const res: [number, number][] = [];
  let start = -1;
  for (let i = 0; i <= slots.length; i++) {
    const ok = i < slots.length && pred(slots[i]);
    if (ok && start < 0) start = i;
    else if (!ok && start >= 0) {
      res.push([start, i]);
      start = -1;
    }
  }
  return res;
}

function getBeijingClock(ms: number) {
  const bj = new Date(ms + BJ_OFFSET);
  const hh = bj.getUTCHours();
  const mm = bj.getUTCMinutes();
  const half: HalfKey = hh >= 6 && hh < 18 ? 'daytime' : 'evening';
  const hhmm = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  return { hh, mm, half, hhmm };
}

function formatNightHeader(dateKey: string): string {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return formatNightShort(dateKey);
  const [y, m, d] = parts;
  const wk = WK_NAMES[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}月${d}日 · 周${wk}`;
}

// ============================================================================
// Precomputed deterministic vector geometry for Time Runner (Light Mode)
// ============================================================================
const TR_STONE_WINDOWS = [
  'M -25.1 -78.8 C -57.4 -69.4 -85.5 -40.4 -86.6 -4.4 C -88.8 27.6 -71.6 59.8 -47.1 72.8 C -27.7 83.2 -11.1 78 -7.8 62.2 C -4.8 47.5 -12.8 34 -26.4 19.1 C -42.9 1.1 -49.2 -13.2 -48 -34.8 C -47.2 -53.5 -38.1 -68.1 -25.1 -78.8 Z',
  'M 58.4 -58 C 44 -75.3 21.3 -81.2 1.3 -74.3 C -22.4 -66.1 -37.1 -44.1 -36 -22 C -35.7 5.9 -16 27.1 12.1 28.5 C 28.7 29.7 44.8 25.7 51.7 19.8 C 30.1 14 17.7 -1.7 17.4 -22.2 C 17.2 -44.3 35.4 -60.4 58.4 -58 Z',
  'M 86.2 11.2 C 81.7 52 44.7 88.9 -3.4 88 C 8.3 70.1 10.8 53.9 -1.5 35.5 C 30.7 44.8 61 38 86.2 11.2 Z',
].join(' ');

const TR_EMBLEM_BLADES = [
  'M -33.6 7 C -32 1.5 -29.8 -3.5 -28.1 -7.8 C -26.6 -15.5 -18.9 -22.9 -8.7 -26.6 L -8.4 -23.6 Q -0.1 -19.2 4.1 -11.7 Q -6.3 -12.2 -16.2 -11.9 L -15.5 -15.4 Q -20.8 -11.6 -24.3 -3.5 Q -19 -8.7 -13 -9.7 Q -22.4 -4 -27.8 4.1 Z',
  'M 0 -22.3 L 5.5 -24.9 Q 11.4 -25.7 10 -14.3 Q 5.8 -18.6 0 -22.3 Z',
  'M 10.7 6.1 Q 13.1 -1.6 12.6 -8 Q 13.4 -16.5 17.6 -27.2 L 19 -27.5 Q 25.1 -10.6 18.4 -1.5 L 17 -1.3 L 17.3 -7.2 Q 14.2 -5.6 13.5 4.7 Z M 15.5 8.9 Q 19.1 3.2 26.5 -1.8 Q 25.6 9.5 15.5 8.9 Z',
  'M -6 10.1 Q 1.2 12.5 9.8 11.3 L 14 12.9 Q 23.4 16.1 31 17.8 Q 26.4 21.3 16.2 21.4 L 9.8 21.5 L 3.9 23.5 L 1.1 19.1 L 9.3 17 L 16.5 17.9 L 9.4 15.4 Q -0.3 17.6 -6 10.1 Z',
  'M -11.5 -5.2 Q -17.4 -1 -19.4 3.4 L -17.4 5.1 L -17.1 11.1 L -18.7 11.4 Q -19 6.7 -21.3 5.8 Q -24.5 8.3 -22.2 11.4 Q -19.7 15.4 -18.5 22.1 L -15.1 30.4 L -14.5 30.5 L -14.5 11.6 L -14.8 7.1 L -12.1 7.2 Q -12.6 0.8 -11.5 -5.2 Z M -10.7 15.2 Q -6.7 18.5 -4.3 19.7 Q -1.2 22.7 -1.4 26.8 Q -9.5 25.1 -10.7 15.2 Z',
] as const;

const TR_EMBLEM_CENTER: readonly [number, number] = [55.7, -21.1];
const TR_ROMANS: readonly (readonly [number, string, number])[] = [
  [0, 'XII', 19.5],
  [90, 'III', 14.8],
  [180, 'VI', 15.8],
  [270, 'IX', 16.8],
];
const TR_BATON_HOURS = [1, 2, 4, 5, 7, 8, 10, 11] as const;
const TR_RIBBON_D =
  'M-30.5 2.35 Q-17.2 -1.2 -8.5 -1.85 Q-5.7 -2.05 -4.2 -3 ' +
  'M30.5 2.35 Q17.2 -1.2 8.5 -1.85 Q5.7 -2.05 4.2 -3 ' +
  'M-29.35 5.35 Q-17.2 2.2 -8.4 1.65 Q-9.5 3.1 -10.5 4.2 Q-5.1 3.3 -2.5 2.3 ' +
  'M29.35 5.35 Q17.2 2.2 8.4 1.65 Q9.5 3.1 10.5 4.2 Q5.1 3.3 2.5 2.3 ' +
  'M0 -6.6 C-.2 -3.3 -2.7 -1.9 -5 -.6 Q-7.5 .75 -7.6 3.6 C-2.8 3.6 -.25 1.1 -.72 -.8 ' +
  'M0 -6.6 C.2 -3.3 2.7 -1.9 5 -.6 Q7.5 .75 7.6 3.6 C2.8 3.6 .25 1.1 .72 -.8 ' +
  'M-2.2 2.8 Q-.6 3.5 0 5.3 Q.6 3.5 2.2 2.8 ' +
  'M-5.25 2.05 Q-4 .1 -2.55 .1 Q-2.65 1.75 -5.25 2.05 Z ' +
  'M5.25 2.05 Q4 .1 2.55 .1 Q2.65 1.75 5.25 2.05 Z';

const TR_ARC_TEXT_START = polar(0, 0, 83.2, 324);
const TR_ARC_TEXT_END = polar(0, 0, 83.2, 214);
const TR_ARC_TEXT_D = `M${TR_ARC_TEXT_START[0].toFixed(2)} ${TR_ARC_TEXT_START[1].toFixed(2)} A83.2 83.2 0 0 0 ${TR_ARC_TEXT_END[0].toFixed(2)} ${TR_ARC_TEXT_END[1].toFixed(2)}`;

const { TR_FLAKE_PATHS, TR_GLINTS } = (() => {
  let seed = 1963;
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const tones = ['#7b83b0', '#aaa9c8', '#939ed5', '#d9d4d8', '#eee6dc'] as const;
  const flakePaths = tones.map((tone, layer) => {
    const strokes: string[] = [];
    for (let i = 0; i < 520 - layer * 105; i++) {
      const a = next() * Math.PI * 2;
      const r = 89 * Math.sqrt(next());
      const x = (r * Math.cos(a)).toFixed(2);
      const y = (r * Math.sin(a)).toFixed(2);
      const w = (0.15 + next() * 0.49).toFixed(2);
      strokes.push(`M${x} ${y}l${w} ${(next() * 0.67 - 0.34).toFixed(2)}`);
    }
    return {
      tone,
      d: strokes.join(' '),
      strokeWidth: 0.24 + layer * 0.055,
      opacity: 0.49 + layer * 0.07,
    };
  });
  const glints = Array.from({ length: 15 }, (_, i) => {
    const [x, y] = polar(0, 0, 88 * Math.sqrt(next()), next() * 360);
    return {
      cls: `starDust tw${1 + (i % 3)}`,
      d: starPath(x, y, 0.55 + next() * 0.45, 0.18),
    };
  });
  return { TR_FLAKE_PATHS: flakePaths, TR_GLINTS: glints };
})();

// Light strikes the upper-left bevel. Only its reflection and the opposite
// transmitted highlight project past the polished case (radius 155).
const TR_PRISM_FACETS = Array.from({ length: 16 }, (_, index) => {
  const angle = (index + 0.5) * 22.5;
  const incidence = Math.cos((angle + 54) * Math.PI / 180);
  const highlight = Math.abs(incidence) ** 8;
  const ridge = (offset: number) => 153.6 + 5.2 * Math.cos((angle + offset + 54) * Math.PI / 180) ** 8;
  const point = (r: number, deg: number) => polar(0, 0, r, deg).map(n => n.toFixed(2)).join(',');
  const left = point(ridge(-11.25) - 1.4, -11.25);
  const right = point(ridge(11.25) - 1.4, 11.25);
  const outerL = point(ridge(-7.7), -7.7);
  const outerR = point(ridge(7.7), 7.7);
  const innerL = point(147.4, -7.7);
  const innerR = point(147.4, 7.7);
  return {
    angle,
    body: [left, outerL, outerR, right, innerR, innerL].join(' '),
    bevel: [left, outerL, outerR, innerL].join(' '),
    returnFace: [outerR, right, innerR].join(' '),
    edge: `M${left} L${outerL} L${outerR}`,
    tint: incidence > 0 ? 'trSilverFacet' : 'trBlueFacet',
    opacity: 0.45 + 0.47 * highlight,
  };
});

const AVENTURINE_STARS: readonly (readonly [number, number, number, string, string])[] = [
  [88, 72, 1.0, '#f5dfa4', 'tw1'],
  [126, 56, 0.85, '#dce2ff', ''],
  [214, 60, 1.15, '#f7e2ac', 'tw2'],
  [258, 92, 0.9, '#ffffff', 'tw3'],
  [278, 146, 0.8, '#f0d394', ''],
  [266, 224, 1.1, '#e2d8ff', 'tw1'],
  [222, 272, 0.95, '#f5dfa4', 'tw2'],
  [144, 282, 0.8, '#ffffff', ''],
  [90, 256, 1.15, '#f7e2ac', 'tw3'],
  [62, 198, 0.9, '#dce2ff', 'tw1'],
  [66, 128, 1.05, '#f5dfa4', 'tw2'],
  [168, 52, 0.75, '#ffffff', ''],
  [244, 186, 0.75, '#f5dfa4', ''],
  [116, 226, 0.8, '#e6dcff', 'tw3'],
  [232, 114, 0.85, '#ffffff', ''],
  [106, 108, 0.7, '#f5dfa4', ''],
  [198, 256, 0.75, '#dce2ff', ''],
  [140, 254, 0.7, '#f5dfa4', 'tw1'],
  [256, 162, 0.75, '#ffffff', 'tw2'],
  [82, 164, 0.85, '#f5dfa4', ''],
  [192, 74, 0.7, '#e8deff', ''],
];

function buildHalfSlots(
  night: Night,
  half: HalfKey,
  tracks: readonly WatchMemberTrack[],
): HalfSlot[] {
  const baseOffset = half === 'evening' ? 24 : 0;
  return Array.from({ length: 24 }, (_, idx) => {
    const offset = baseOffset + idx;
    const absSlot = night.from + offset;
    const p0 = slotToShanghaiParts(absSlot);
    const p1 = slotToShanghaiParts(absSlot + 1);
    const nextDay = half === 'evening' && idx >= 12;
    return {
      idx,
      absSlot,
      t: p0.hhmm,
      e: p1.hhmm,
      nextDay,
      m: [
        Boolean(tracks[0]?.slots48[offset]),
        Boolean(tracks[1]?.slots48[offset]),
        Boolean(tracks[2]?.slots48[offset]),
      ],
    };
  });
}

function pickBestSlot(
  slots: readonly HalfSlot[],
  earliestStart: Slot,
  targetPlayers: number,
  half: HalfKey,
): number {
  const fullFuture = slots.find(
    (s) => s.absSlot >= earliestStart && Number(s.m[0]) + Number(s.m[1]) + Number(s.m[2]) >= targetPlayers,
  );
  if (fullFuture) return fullFuture.idx;
  const twoFuture = slots.find(
    (s) => s.absSlot >= earliestStart && Number(s.m[0]) + Number(s.m[1]) + Number(s.m[2]) >= 2,
  );
  if (twoFuture) return twoFuture.idx;
  const fullAny = slots.find(
    (s) => Number(s.m[0]) + Number(s.m[1]) + Number(s.m[2]) >= targetPlayers,
  );
  if (fullAny) return fullAny.idx;
  const oneFuture = slots.find(
    (s) => s.absSlot >= earliestStart && Number(s.m[0]) + Number(s.m[1]) + Number(s.m[2]) >= 1,
  );
  if (oneFuture) return oneFuture.idx;
  return half === 'evening' ? 5 : 16;
}

export function WatchScheduleDial({
  night,
  earliestStart,
  nowMs,
  targetPlayers,
  tracks,
  onJumpNow,
  onSelectSlot,
}: WatchScheduleDialProps) {
  const rawUid = useId();
  const uid = rawUid.replace(/[^a-zA-Z0-9_-]/g, '');
  const id = (name: string) => `${uid}_${name}`;
  const isDark = useIsDarkTheme();
  const fullThreshold = Math.max(1, Math.min(3, targetPlayers));

  const effectiveTracks = useMemo<readonly [WatchMemberTrack, WatchMemberTrack, WatchMemberTrack]>(() => {
    const empty = Array.from({ length: 48 }, () => false);
    const t0 = tracks[0] ?? { id: 'm1', nickname: '我', isMe: true, slots48: empty };
    const t1 = tracks[1] ?? { id: 'm3', nickname: '队友二', isMe: false, slots48: empty };
    const t2 = tracks[2] ?? { id: 'm2', nickname: '队友三', isMe: false, slots48: empty };
    return [t0, t1, t2];
  }, [tracks]);

  const daytimeSlots = useMemo(
    () => buildHalfSlots(night, 'daytime', effectiveTracks),
    [night, effectiveTracks],
  );
  const eveningSlots = useMemo(
    () => buildHalfSlots(night, 'evening', effectiveTracks),
    [night, effectiveTracks],
  );

  const eveFullRuns = useMemo(
    () => runsOf(eveningSlots, (s) => Number(s.m[0]) + Number(s.m[1]) + Number(s.m[2]) >= fullThreshold),
    [eveningSlots, fullThreshold],
  );
  const dayFullRuns = useMemo(
    () => runsOf(daytimeSlots, (s) => Number(s.m[0]) + Number(s.m[1]) + Number(s.m[2]) >= fullThreshold),
    [daytimeSlots, fullThreshold],
  );

  const [half, setHalf] = useState<HalfKey>(() =>
    eveFullRuns.length > 0 ? 'evening' : dayFullRuns.length > 0 ? 'daytime' : 'evening',
  );
  const [pickedIdx, setPickedIdx] = useState<number>(() =>
    pickBestSlot(
      eveFullRuns.length > 0 || dayFullRuns.length === 0 ? eveningSlots : daytimeSlots,
      earliestStart,
      fullThreshold,
      eveFullRuns.length > 0 || dayFullRuns.length === 0 ? 'evening' : 'daytime',
    ),
  );
  const [motionPaused, setMotionPaused] = useState(false);

  // When switching logical day, pick the best half & slot cleanly
  useEffect(() => {
    const nextHalf: HalfKey =
      eveFullRuns.length > 0 ? 'evening' : dayFullRuns.length > 0 ? 'daytime' : 'evening';
    const nextSlots = nextHalf === 'evening' ? eveningSlots : daytimeSlots;
    setHalf(nextHalf);
    setPickedIdx(pickBestSlot(nextSlots, earliestStart, fullThreshold, nextHalf));
    // Only reset on night switch, not on every draft edit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [night.id]);

  const slots = half === 'evening' ? eveningSlots : daytimeSlots;
  const fullRuns = half === 'evening' ? eveFullRuns : dayFullRuns;
  const isNightFace = half === 'evening';
  const picked = slots[pickedIdx % 24] ?? slots[0];
  const count = Number(picked.m[0]) + Number(picked.m[1]) + Number(picked.m[2]);
  const selMidDeg = slotDeg(picked.idx + 0.5);

  const cx = 170;
  const cy = 170;

  const startIndex = picked.absSlot - night.from;
  let endIndex = startIndex;
  while (endIndex < 48 && effectiveTracks.every(track => track.slots48[endIndex])) {
    endIndex++;
  }
  const span = endIndex - startIndex;
  const until = formatSlotInNight(night.from + endIndex, night.dateKey);
  const hours = Math.floor(span / 2);
  const duration = [hours > 0 && `${hours} 小时`, span % 2 === 1 && '30 分钟'].filter(Boolean).join(' ');
  const visibleSlots = Math.min(span, 24 - picked.idx);
  const arcStart = slotDeg(picked.idx) + 0.9;
  const arcEnd = slotDeg(picked.idx + visibleSlots) - 0.9;
  const sharedRadius = isDark ? 124.6 : 126;
  const [startX, startY] = polar(cx, cy, sharedRadius, arcStart);
  const [endX, endY] = polar(cx, cy, sharedRadius, arcEnd);
  const sharedArc = span > 0 && (
    <g className="linkedArc" pointerEvents="none" aria-hidden="true">
      <path d={arcPath(cx, cy, sharedRadius, arcStart, arcEnd)} fill="none" stroke="var(--dial-arc-edge)" strokeWidth="3.4" />
      <path d={arcPath(cx, cy, sharedRadius, arcStart, arcEnd)} fill="none" stroke="var(--dial-arc-glint)" strokeWidth="1.35" />
      <circle cx={startX} cy={startY} r="2.2" fill="var(--dial-arc-glint)" stroke="var(--dial-arc-edge)" strokeWidth="1" />
      {visibleSlots === span && <path d={starPath(endX, endY, 4.5, 1.7)} fill="var(--dial-arc-glint)" stroke="var(--dial-arc-edge)" strokeWidth=".9" />}
    </g>
  );

  const liveNowMs = nowMs ?? earliestStart * MS_SLOT;
  const bj = getBeijingClock(liveNowMs);
  const ringStartMs = (night.from + (isNightFace ? 24 : 0)) * MS_SLOT;
  const ringEndMs = ringStartMs + 12 * MS_HOUR;
  const nowInRing = liveNowMs >= ringStartMs && liveNowMs < ringEndMs;
  const nowDeg = nowInRing ? (180 + ((liveNowMs - ringStartMs) / (12 * MS_HOUR)) * 360) % 360 : 0;

  // Authentic 12-hour watch layout: 00 (evening) / 12 (daytime) at 12 o'clock top (0°), 18 / 06 at 6 o'clock (180°)
  const hourNums = useMemo(
    () =>
      Array.from({ length: 12 }, (_, h) => {
        const hr = isNightFace ? (h < 6 ? h : h + 12) : h < 6 ? h + 12 : h;
        return {
          deg: h * 30,
          txt: String(hr).padStart(2, '0'),
          major: h % 3 === 0,
          midnight: hr === 0,
        };
      }),
    [isNightFace],
  );

  // Track mapping: idx 0 = inner rose (Hour), idx 1 = middle amber (Minute), idx 2 = outer violet (Second)
  const memberRingData = useMemo(() => {
    const configs = [
      { idx: 2 as const, r: isDark ? 107 : 100.5, grad: id('om2'), rim: isDark ? '#cad4ff' : '#dce2ff' },
      { idx: 1 as const, r: isDark ? 88.5 : 96, grad: id('om3'), rim: isDark ? '#fff1be' : '#fff3c8' },
      { idx: 0 as const, r: isDark ? 70 : 91.5, grad: id('om1'), rim: isDark ? '#ffd6ec' : '#ffdbf0' },
    ];
    return configs.map((cfg) => {
      const runs = runsOf(slots, (s) => s.m[cfg.idx]).map(([a, b]) => {
        const pad = isDark ? 0.8 : 0.9;
        const a0 = slotDeg(a) + pad;
        const a1 = slotDeg(b) - pad;
        return { a, b, a0, a1, path: arcPath(cx, cy, cfg.r, a0, a1) };
      });
      const mainRun = runs.length
        ? runs.reduce((best, r) => (r.b - r.a > best.b - best.a ? r : best), runs[0])
        : null;
      const handDeg = mainRun ? slotDeg(mainRun.a) % 360 : null;
      const startLabel = mainRun ? `${slots[mainRun.a].t}起` : '暂忙';
      return { ...cfg, runs, handDeg, startLabel };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots, isDark, cx, cy, uid]);

  const ring0 = memberRingData[2]; // inner (idx 0, me / Hour)
  const ring1 = memberRingData[1]; // middle (idx 1, Minute)
  const ring2 = memberRingData[0]; // outer (idx 2, Second)

  const handleSelectHalf = (nextHalf: HalfKey) => {
    setHalf(nextHalf);
    const nextSlots = nextHalf === 'evening' ? eveningSlots : daytimeSlots;
    setPickedIdx(pickBestSlot(nextSlots, earliestStart, fullThreshold, nextHalf));
  };

  const handlePickWedge = (idx: number) => {
    setPickedIdx(idx);
    const s = slots[idx];
    if (s && onSelectSlot) onSelectSlot(s.absSlot);
  };

  const handleWedgeKeyDown = (e: KeyboardEvent<SVGPathElement>, idx: number) => {
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (idx + 1) % 24;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (idx + 23) % 24;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = 23;
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handlePickWedge(idx);
      return;
    }
    if (next !== null) {
      e.preventDefault();
      e.currentTarget.ownerSVGElement?.querySelectorAll<SVGPathElement>('.dialHit')[next]?.focus();
      handlePickWedge(next);
    }
  };

  const handleJumpNowClick = () => {
    const todayStart = night.from * MS_SLOT;
    const todayEnd = night.to * MS_SLOT;
    if (liveNowMs >= todayStart && liveNowMs < todayEnd) {
      const targetHalf = bj.half;
      const base = targetHalf === 'evening' ? 24 : 0;
      const idx = Math.max(0, Math.min(23, Math.floor((liveNowMs - night.from * MS_SLOT) / MS_SLOT) - base));
      setHalf(targetHalf);
      setPickedIdx(idx);
    } else if (onJumpNow) {
      onJumpNow();
      setHalf(bj.half);
    }
  };

  const nowStatusText = nowInRing
    ? `指针指向空闲起点 · 红金标 ${bj.hhmm}`
    : `现在 ${bj.hhmm} · 查看 ${formatNightShort(night.dateKey)}`;

  const nowInThisNight = liveNowMs >= night.from * MS_SLOT && liveNowMs < night.to * MS_SLOT;
  const canJumpNow = !nowInRing && (nowInThisNight || Boolean(onJumpNow));
  const nowBtnText = nowInThisNight ? '查看现在' : '回到当前时段';

  const statusText =
    count >= fullThreshold
      ? isDark
        ? '◆ 三人全齐'
        : '◆ 三人全齐可开'
      : count === 2
        ? '差 1 人凑齐'
        : count === 1
          ? '仅 1 人空闲'
          : '无人空闲';

  // Dark mode Starry Watch face palette (Midnight Aventurine Evening vs Royal-Cobalt Twilight Dawn)
  const starFace = isNightFace
    ? {
        caseA: '#625c7c',
        caseB: '#252038',
        caseC: '#4a4366',
        rehautA: '#1c1c36',
        rehautB: '#0f1024',
        rehautStroke: 'rgb(218 194 148 / 0.34)',
        dialCenter: '#1d1b44',
        dialMid: '#111230',
        dialEdge: '#070818',
        numMajor: '#f3e4c3',
        numMinor: '#a6a2c8',
        numZero: '#f598c4',
        tickMajor: '#e5cb94',
        tickMinor: 'rgb(206 198 238 / 0.34)',
        orbitTrack: 'rgb(226 206 168 / 0.2)',
        orbitDot: 'rgb(216 204 244 / 0.28)',
        horizonStroke: 'rgb(232 204 146 / 0.22)',
        fanIn: 'rgb(138 122 255 / 0.06)',
        fanOut: 'rgb(154 128 255 / 0.24)',
        rayStroke: 'rgb(232 206 154 / 0.44)',
        crownA: '#8a98ff',
        crownB: '#f6dc9b',
        crownC: '#f28bc0',
        coreA: '#1c193a',
        coreB: '#0c0c1f',
        coreRim: 'rgb(232 204 148 / 0.56)',
        coreTitle: '#f2d89b',
        coreTitleMuted: '#9e98be',
        coreTime: '#faf6ff',
        coreSub: '#c5bedc',
        handL: '#fae4aa',
        handR: '#b88a38',
        minL: '#fffcf0',
        minR: '#68627a',
        minRim: '#e6c782',
        glassOp: 0.12,
        showStars: true,
      }
    : {
        caseA: '#7478a6',
        caseB: '#262846',
        caseC: '#565a86',
        rehautA: '#2a2f62',
        rehautB: '#181b3c',
        rehautStroke: 'rgb(206 212 255 / 0.32)',
        dialCenter: '#476a80',
        dialMid: '#2a475c',
        dialEdge: '#142937',
        numMajor: '#f4f2ff',
        numMinor: '#b4b8e2',
        numZero: '#f598c4',
        tickMajor: '#e6d8c0',
        tickMinor: 'rgb(210 214 252 / 0.34)',
        orbitTrack: 'rgb(226 214 248 / 0.2)',
        orbitDot: 'rgb(218 214 252 / 0.3)',
        horizonStroke: 'rgb(250 194 128 / 0.34)',
        fanIn: 'rgb(150 142 255 / 0.07)',
        fanOut: 'rgb(168 148 255 / 0.25)',
        rayStroke: 'rgb(244 208 156 / 0.46)',
        crownA: '#94a2ff',
        crownB: '#f8dc9e',
        crownC: '#f28bc0',
        coreA: '#284453',
        coreB: '#142632',
        coreRim: 'rgb(220 212 255 / 0.48)',
        coreTitle: '#f6dba0',
        coreTitleMuted: '#a8a4cc',
        coreTime: '#faf6ff',
        coreSub: '#ccc8e6',
        handL: '#fae4aa',
        handR: '#b88a38',
        minL: '#fffcf0',
        minR: '#68627a',
        minRim: '#e6c782',
        glassOp: 0.14,
        showStars: false,
      };

  const renderTimeRunnerSword = (
    angle: number | null,
    tip: number,
    shoulder: number,
    halfWidth: number,
    lumeId: string,
  ) => {
    if (angle === null) return null;
    return (
      <g transform={`rotate(${angle})`}>
        <path
          d={`M0 ${-tip} L${halfWidth} ${-shoulder} L1.85 -8 L1.55 8.5 Q0 10.2 -1.55 8.5 L-1.85 -8 L${-halfWidth} ${-shoulder} Z`}
          fill={`url(#${id('trSwordSteel')})`}
          stroke="#565769"
          strokeWidth="0.48"
        />
        <path
          d={`M0 ${-tip + 0.7} L0 ${-shoulder + 3} L${-halfWidth + 0.4} ${-shoulder} Z`}
          fill="#fff"
          opacity="0.7"
        />
        <path
          d={`M0 ${-tip + 8} L${halfWidth - 1.04} ${-shoulder} L1 -10.6 L-1 -10.6 L${1.04 - halfWidth} ${-shoulder} Z`}
          fill={`url(#${lumeId})`}
        />
        <path d={`M0 ${-tip + 8} L0 -11`} stroke="#fff" strokeOpacity="0.43" strokeWidth="0.33" />
      </g>
    );
  };

  const legendRows = isDark
    ? [
        {
          name: effectiveTracks[0].nickname,
          isMe: effectiveTracks[0].isMe,
          free: picked.m[0],
          color: 'var(--my-track-end)',
          handName: '柳叶时针',
          startLbl: ring0.startLabel,
        },
        {
          name: effectiveTracks[1].nickname,
          isMe: effectiveTracks[1].isMe,
          free: picked.m[1],
          color: 'var(--amber-solid)',
          handName: '剑形分针',
          startLbl: ring1.startLabel,
        },
        {
          name: effectiveTracks[2].nickname,
          isMe: effectiveTracks[2].isMe,
          free: picked.m[2],
          color: 'var(--brand-solid)',
          handName: '蓝钢秒针',
          startLbl: ring2.startLabel,
        },
      ]
    : [
        {
          name: effectiveTracks[0].nickname,
          isMe: effectiveTracks[0].isMe,
          free: picked.m[0],
          color: 'var(--my-track-end)',
          handName: '玫紫时针',
          startLbl: ring0.startLabel,
        },
        {
          name: effectiveTracks[1].nickname,
          isMe: effectiveTracks[1].isMe,
          free: picked.m[1],
          color: 'var(--amber-solid)',
          handName: '淡紫分针',
          startLbl: ring1.startLabel,
        },
        {
          name: effectiveTracks[2].nickname,
          isMe: effectiveTracks[2].isMe,
          free: picked.m[2],
          color: 'var(--brand-solid)',
          handName: '紫点秒针',
          startLbl: ring2.startLabel,
        },
      ];

  const [tipX, tipY] = polar(cx, cy, 122.8, selMidDeg);
  const [b1X, b1Y] = polar(cx, cy, 127.4, selMidDeg - 1.8);
  const [b2X, b2Y] = polar(cx, cy, 127.4, selMidDeg + 1.8);

  return (
    <div className="watchDialWrap">
      <div className="dialSegToggle" role="group" aria-label="切换晚间或日间星环">
        <button
          type="button"
          aria-pressed={half === 'evening'}
          className={`dialSegBtn ${half === 'evening' ? 'isOn' : ''}`}
          onClick={() => handleSelectHalf('evening')}
        >
          <Moon size={13} aria-hidden="true" />
          <span className="dialSegLabel">
            <span>晚间{eveFullRuns.length > 0 ? ' · 齐' : ''}</span>
            <small className="tabular">18:00–06:00</small>
          </span>
        </button>
        <button
          type="button"
          aria-pressed={half === 'daytime'}
          className={`dialSegBtn ${half === 'daytime' ? 'isOn' : ''}`}
          onClick={() => handleSelectHalf('daytime')}
        >
          <Sun size={13} aria-hidden="true" />
          <span className="dialSegLabel">
            <span>日间{dayFullRuns.length > 0 ? ' · 齐' : ''}</span>
            <small className="tabular">06:00–18:00</small>
          </span>
        </button>
      </div>

      <div className={`subCard dialPanel ${isDark ? 'isDarkDial' : 'isLightDial'}`} data-half={half}>
        {isDark ? (
          /* ================================================================
             DARK MODE: Classic Starry Aventurine Celestial Watch
             ================================================================ */
          <svg
            className={`orbitDial ${motionPaused ? 'isPaused' : ''}`}
            viewBox="0 0 340 340"
            role="group"
            aria-label={`${formatNightHeader(night.dateKey)}${isNightFace ? '晚间' : '日间'}三人天文星空腕表`}
          >
            <defs>
              <linearGradient id={id('watchCase')} x1="12%" y1="8%" x2="88%" y2="92%">
                <stop offset="0%" stopColor={starFace.caseA} />
                <stop offset="48%" stopColor={starFace.caseB} />
                <stop offset="82%" stopColor={starFace.caseC} />
                <stop offset="100%" stopColor={starFace.caseB} />
              </linearGradient>
              <linearGradient id={id('watchRehaut')} x1="18%" y1="10%" x2="84%" y2="90%">
                <stop offset="0%" stopColor={starFace.rehautA} />
                <stop offset="100%" stopColor={starFace.rehautB} />
              </linearGradient>
              <radialGradient
                id={id('watchDialFace')}
                cx={starFace.showStars ? '46%' : '50%'}
                cy={starFace.showStars ? '38%' : '66%'}
                r={starFace.showStars ? '64%' : '74%'}
              >
                <stop offset="0%" stopColor={starFace.dialCenter} />
                <stop offset="58%" stopColor={starFace.dialMid} />
                <stop offset="100%" stopColor={starFace.dialEdge} />
              </radialGradient>
              <radialGradient id={id('innerRimShadow')} cx="50%" cy="50%" r="50%">
                <stop offset="82%" stopColor="#000000" stopOpacity="0" />
                <stop offset="96%" stopColor="#000000" stopOpacity="0.42" />
                <stop offset="100%" stopColor="#000000" stopOpacity="0.65" />
              </radialGradient>
              <radialGradient id={id('corePlateGrad')} cx="42%" cy="34%" r="68%">
                <stop offset="0%" stopColor={starFace.coreA} />
                <stop offset="100%" stopColor={starFace.coreB} />
              </radialGradient>
              <linearGradient id={id('om2')} gradientUnits="userSpaceOnUse" x1="60" y1="60" x2="280" y2="280">
                <stop offset="0%" stopColor="#6070ff" />
                <stop offset="50%" stopColor="#90a0ff" />
                <stop offset="100%" stopColor="#765ef2" />
              </linearGradient>
              <linearGradient id={id('om3')} gradientUnits="userSpaceOnUse" x1="75" y1="75" x2="265" y2="265">
                <stop offset="0%" stopColor="#d69a34" />
                <stop offset="50%" stopColor="#fae098" />
                <stop offset="100%" stopColor="#d8872b" />
              </linearGradient>
              <linearGradient id={id('om1')} gradientUnits="userSpaceOnUse" x1="92" y1="92" x2="248" y2="248">
                <stop offset="0%" stopColor="#d25a94" />
                <stop offset="50%" stopColor="#f7a4cb" />
                <stop offset="100%" stopColor="#be64da" />
              </linearGradient>
              <linearGradient id={id('crownGrad')} gradientUnits="userSpaceOnUse" x1="50" y1="50" x2="290" y2="290">
                <stop offset="0%" stopColor={starFace.crownA} />
                <stop offset="50%" stopColor={starFace.crownB} />
                <stop offset="100%" stopColor={starFace.crownC} />
              </linearGradient>
              <linearGradient id={id('sapphireDome')} x1="12%" y1="6%" x2="68%" y2="74%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity={starFace.glassOp} />
                <stop offset="46%" stopColor="#ffffff" stopOpacity={(starFace.glassOp * 0.25).toFixed(3)} />
                <stop offset="52%" stopColor="#ffffff" stopOpacity="0" />
              </linearGradient>
              <linearGradient id={id('metalBlade')} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
                <stop offset="42%" stopColor="#ffffff" stopOpacity="0.18" />
                <stop offset="50%" stopColor="#ffffff" stopOpacity="0.72" />
                <stop offset="58%" stopColor="#ffffff" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
              </linearGradient>
              <radialGradient id={id('fullFanGrad')} gradientUnits="userSpaceOnUse" cx={cx} cy={cy} r="123">
                <stop offset="40%" stopColor={starFace.fanIn} />
                <stop offset="100%" stopColor={starFace.fanOut} />
              </radialGradient>
              <filter id={id('caseShadow')} x="-10%" y="-10%" width="120%" height="120%">
                <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#0b0718" floodOpacity="0.56" />
              </filter>
              <filter id={id('handShadow')} x="-20%" y="-20%" width="140%" height="140%">
                <feDropShadow dx="1" dy="2.2" stdDeviation="1.8" floodColor="#060412" floodOpacity="0.48" />
              </filter>
              <clipPath id={id('clipDialFace')}>
                <circle cx={cx} cy={cy} r="127.5" />
              </clipPath>
              <mask id={id('maskBands')} maskUnits="userSpaceOnUse" x="0" y="0" width="340" height="340">
                <rect x="0" y="0" width="340" height="340" fill="#000" />
                {memberRingData.flatMap((cfg) =>
                  cfg.runs.map((r, ri) => (
                    <path
                      key={`${cfg.idx}-${ri}`}
                      d={r.path}
                      fill="none"
                      stroke="#fff"
                      strokeWidth="6.2"
                      strokeLinecap="butt"
                    />
                  )),
                )}
              </mask>
            </defs>

            <g filter={`url(#${id('caseShadow')})`}>
              <circle cx={cx} cy={cy} r="162" fill={`url(#${id('watchCase')})`} />
              <circle cx={cx} cy={cy} r="161.3" fill="none" stroke="rgb(255 255 255 / 0.28)" strokeWidth="1" />
              <circle
                cx={cx}
                cy={cy}
                r="154"
                fill={`url(#${id('watchRehaut')})`}
                stroke={starFace.rehautStroke}
                strokeWidth="0.9"
              />
            </g>

            {Array.from({ length: 48 }, (_, i) => {
              const deg = i * 7.5;
              const isCard = i % 12 === 0;
              const isHour = i % 4 === 0;
              const [x1, y1] = polar(cx, cy, 128.2, deg);
              const [x2, y2] = polar(cx, cy, isCard ? 134.5 : isHour ? 133.2 : 131.2, deg);
              return (
                <line
                  key={i}
                  x1={x1.toFixed(1)}
                  y1={y1.toFixed(1)}
                  x2={x2.toFixed(1)}
                  y2={y2.toFixed(1)}
                  stroke={isCard ? starFace.tickMajor : starFace.tickMinor}
                  strokeWidth={isCard ? 1.8 : isHour ? 1.15 : 0.7}
                />
              );
            })}

            {hourNums.map((h) => {
              const [nx, ny] = polar(cx, cy, 143.5, h.deg);
              return (
                <text
                  key={h.deg}
                  x={nx.toFixed(1)}
                  y={(ny + 3.8).toFixed(1)}
                  textAnchor="middle"
                  fontSize={h.major ? 11.5 : 9.6}
                  fontWeight={h.major ? 850 : 700}
                  fill={h.midnight ? starFace.numZero : h.major ? starFace.numMajor : starFace.numMinor}
                  className="tabular"
                >
                  {h.txt}
                </text>
              );
            })}

            <g clipPath={`url(#${id('clipDialFace')})`}>
              <circle cx={cx} cy={cy} r="127.5" fill={`url(#${id('watchDialFace')})`} />

              {starFace.showStars ? (
                <>
                  <ellipse
                    cx={cx + 8}
                    cy={cy - 12}
                    rx="96"
                    ry="74"
                    transform={`rotate(-22 ${cx} ${cy})`}
                    fill="none"
                    stroke={starFace.horizonStroke}
                    strokeWidth="0.85"
                    strokeDasharray="2.5 3.5"
                  />
                  <g aria-hidden="true" pointerEvents="none">
                    {AVENTURINE_STARS.map(([sx, sy, sr, col, tw], idx) => (
                      <circle
                        key={idx}
                        className={`starDust ${tw}`}
                        cx={sx}
                        cy={sy}
                        r={sr}
                        fill={col}
                        opacity="0.76"
                      />
                    ))}
                  </g>
                </>
              ) : (
                <g aria-hidden="true" pointerEvents="none">
                  <g opacity="0.16">
                    {Array.from({ length: 72 }, (_, k) => {
                      const [rx1, ry1] = polar(cx, cy, 46, k * 5);
                      const [rx2, ry2] = polar(cx, cy, 127, k * 5);
                      return (
                        <line
                          key={k}
                          x1={rx1.toFixed(1)}
                          y1={ry1.toFixed(1)}
                          x2={rx2.toFixed(1)}
                          y2={ry2.toFixed(1)}
                          stroke={starFace.horizonStroke}
                          strokeWidth={k % 6 === 0 ? 0.85 : 0.45}
                        />
                      );
                    })}
                  </g>
                  <path
                    d={`M ${cx - 122},${cy + 26} Q ${cx},${cy - 68} ${cx + 122},${cy + 26}`}
                    fill="none"
                    stroke={starFace.horizonStroke}
                    strokeWidth="1.15"
                    strokeDasharray="3 3"
                  />
                  <circle cx={cx} cy={cy - 21} r="2.2" fill={starFace.horizonStroke} opacity="0.72" />
                </g>
              )}

              {fullRuns.map(([a, b], idx) => {
                const crownR = 121.5;
                const dA = slotDeg(a);
                const dB = slotDeg(b);
                const [ax0, ay0] = polar(cx, cy, 50, dA);
                const [ax1, ay1] = polar(cx, cy, crownR, dA);
                const [bx0, by0] = polar(cx, cy, 50, dB);
                const [bx1, by1] = polar(cx, cy, crownR, dB);
                return (
                  <g key={idx}>
                    <path d={wedgePath(cx, cy, 50, crownR, dA, dB)} fill={`url(#${id('fullFanGrad')})`} />
                    <line
                      x1={ax0.toFixed(1)}
                      y1={ay0.toFixed(1)}
                      x2={ax1.toFixed(1)}
                      y2={ay1.toFixed(1)}
                      stroke={starFace.rayStroke}
                      strokeWidth="0.85"
                    />
                    <line
                      x1={bx0.toFixed(1)}
                      y1={by0.toFixed(1)}
                      x2={bx1.toFixed(1)}
                      y2={by1.toFixed(1)}
                      stroke={starFace.rayStroke}
                      strokeWidth="0.85"
                    />
                  </g>
                );
              })}

              {memberRingData.map((cfg) => (
                <g key={cfg.idx}>
                  <circle cx={cx} cy={cy} r={cfg.r} fill="none" stroke={starFace.orbitTrack} strokeWidth="0.9" />
                  {Array.from({ length: 12 }, (_, h) => {
                    const [dx, dy] = polar(cx, cy, cfg.r, h * 30);
                    return <circle key={h} cx={dx.toFixed(1)} cy={dy.toFixed(1)} r="0.9" fill={starFace.orbitDot} />;
                  })}
                </g>
              ))}

              {memberRingData.map((cfg) =>
                cfg.runs.map((r, ri) => (
                  <g key={`${cfg.idx}-${ri}`}>
                    <path
                      d={r.path}
                      fill="none"
                      stroke={`url(#${cfg.grad})`}
                      strokeWidth="6.2"
                      strokeLinecap="butt"
                    />
                    <path
                      d={arcPath(cx, cy, cfg.r + 2.8, r.a0, r.a1)}
                      fill="none"
                      stroke={cfg.rim}
                      strokeWidth="0.7"
                      opacity="0.72"
                    />
                  </g>
                )),
              )}

              <g mask={`url(#${id('maskBands')})`} opacity="0.58" pointerEvents="none">
                <g className="dialSweep sweepMetal">
                  <rect
                    x={cx - 16}
                    y={cy - 116}
                    width="32"
                    height="232"
                    fill={`url(#${id('metalBlade')})`}
                    transform={`rotate(96 ${cx} ${cy})`}
                  />
                </g>
              </g>

              {fullRuns.map(([a, b], idx) => {
                const crownR = 121.5;
                const dA = slotDeg(a);
                const dB = slotDeg(b);
                const [mx, my] = polar(cx, cy, crownR, (dA + dB) / 2);
                return (
                  <g key={idx}>
                    <path
                      d={arcPath(cx, cy, crownR, dA + 0.8, dB - 0.8)}
                      fill="none"
                      stroke={`url(#${id('crownGrad')})`}
                      strokeWidth="2.6"
                      strokeLinecap="butt"
                    />
                    <path d={starPath(mx, my, 3.6, 1.4)} fill="#ffffff" stroke={starFace.crownB} strokeWidth="0.6" />
                  </g>
                );
              })}

              <path
                d={wedgePath(cx, cy, 46, 126.5, slotDeg(picked.idx), slotDeg(picked.idx + 1))}
                fill="rgb(255 255 255 / 0.1)"
                stroke="rgb(245 224 170 / 0.34)"
                strokeWidth="0.75"
                pointerEvents="none"
              />
              <polygon
                points={`${tipX.toFixed(1)},${tipY.toFixed(1)} ${b1X.toFixed(1)},${b1Y.toFixed(1)} ${b2X.toFixed(1)},${b2Y.toFixed(1)}`}
                fill={starFace.handL}
                stroke={starFace.handR}
                strokeWidth="0.5"
                pointerEvents="none"
              />

              {/* 3 True-Hollow Haute Horlogerie Watch Hands */}
              <g filter={`url(#${id('handShadow')})`} aria-hidden="true" pointerEvents="none">
                {ring0.handDeg !== null && (
                  <g transform={`rotate(${ring0.handDeg.toFixed(2)} ${cx} ${cy})`}>
                    <path d={`M ${cx - 2.1},${cy + 45.2} L ${cx},${cy + 52.5} L ${cx + 2.1},${cy + 45.2} Z`} fill="#c7578a" />
                    <path
                      d={`M ${cx},${cy - 77.2} C ${cx - 1.8},${cy - 71.5} ${cx - 5.6},${cy - 63.8} ${cx - 4.8},${cy - 54.5} C ${cx - 4.3},${cy - 50} ${cx - 2.8},${cy - 47.5} ${cx - 2.3},${cy - 45.2} L ${cx},${cy - 45.2} L ${cx},${cy - 51.2} C ${cx - 2.05},${cy - 55.8} ${cx - 1.95},${cy - 63.5} ${cx},${cy - 68.5} Z`}
                      fill="#ffd9ec"
                    />
                    <path
                      d={`M ${cx},${cy - 77.2} C ${cx + 1.8},${cy - 71.5} ${cx + 5.6},${cy - 63.8} ${cx + 4.8},${cy - 54.5} C ${cx + 4.3},${cy - 50} ${cx + 2.8},${cy - 47.5} ${cx + 2.3},${cy - 45.2} L ${cx},${cy - 45.2} L ${cx},${cy - 51.2} C ${cx + 2.05},${cy - 55.8} ${cx + 1.95},${cy - 63.5} ${cx},${cy - 68.5} Z`}
                      fill="#c44e85"
                    />
                    <path
                      d={`M ${cx},${cy - 68.5} C ${cx - 1.95},${cy - 63.5} ${cx - 2.05},${cy - 55.8} ${cx},${cy - 51.2} C ${cx + 2.05},${cy - 55.8} ${cx + 1.95},${cy - 63.5} ${cx},${cy - 68.5} Z`}
                      fill="none"
                      stroke="#ffedf6"
                      strokeWidth="0.55"
                      opacity="0.85"
                    />
                  </g>
                )}
                {ring1.handDeg !== null && (
                  <g transform={`rotate(${ring1.handDeg.toFixed(2)} ${cx} ${cy})`}>
                    <polygon
                      points={`${cx - 1.9},${cy + 45.2} ${cx + 1.9},${cy + 45.2} ${cx},${cy + 54.6}`}
                      fill={starFace.minR}
                    />
                    <path
                      d={`M ${cx},${cy - 99.2} L ${cx - 3.6},${cy - 56.5} L ${cx - 2.3},${cy - 45.2} L ${cx},${cy - 45.2} L ${cx},${cy - 54.5} L ${cx - 1.05},${cy - 58} L ${cx - 0.65},${cy - 84.5} L ${cx},${cy - 87.5} Z`}
                      fill={starFace.minL}
                    />
                    <path
                      d={`M ${cx},${cy - 99.2} L ${cx + 3.6},${cy - 56.5} L ${cx + 2.3},${cy - 45.2} L ${cx},${cy - 45.2} L ${cx},${cy - 54.5} L ${cx + 1.05},${cy - 58} L ${cx + 0.65},${cy - 84.5} L ${cx},${cy - 87.5} Z`}
                      fill={starFace.minR}
                    />
                    <path
                      d={`M ${cx},${cy - 99.2} L ${cx - 3.6},${cy - 56.5} L ${cx - 2.3},${cy - 45.2} M ${cx},${cy - 99.2} L ${cx + 3.6},${cy - 56.5} L ${cx + 2.3},${cy - 45.2}`}
                      fill="none"
                      stroke={starFace.minRim}
                      strokeWidth="0.6"
                      opacity="0.82"
                    />
                  </g>
                )}
                {ring2.handDeg !== null && (
                  <g transform={`rotate(${ring2.handDeg.toFixed(2)} ${cx} ${cy})`}>
                    <line x1={cx} y1={cy + 45.2} x2={cx} y2={cy + 52.8} stroke="#6c7bff" strokeWidth="1.45" />
                    <circle cx={cx} cy={cy + 55.8} r="3.1" fill="none" stroke="#8594ff" strokeWidth="1.35" />
                    <line
                      x1={cx}
                      y1={cy - 45.2}
                      x2={cx}
                      y2={cy - 101.8}
                      stroke="#5f6eff"
                      strokeWidth="1.65"
                      strokeLinecap="round"
                    />
                    <line
                      x1={cx - 0.35}
                      y1={cy - 45.2}
                      x2={cx - 0.35}
                      y2={cy - 101.8}
                      stroke="#cad4ff"
                      strokeWidth="0.55"
                      opacity="0.82"
                    />
                    <line
                      x1={cx}
                      y1={cy - 112.2}
                      x2={cx}
                      y2={cy - 116.5}
                      stroke="#5f6eff"
                      strokeWidth="1.45"
                      strokeLinecap="round"
                    />
                    <polygon
                      points={`${cx},${cy - 112.2} ${cx - 3.4},${cy - 107} ${cx},${cy - 101.8} ${cx + 3.4},${cy - 107}`}
                      fill="none"
                      stroke="#8c9bff"
                      strokeWidth="1.35"
                      strokeLinejoin="round"
                    />
                    <polygon
                      points={`${cx},${cy - 112.2} ${cx - 3.4},${cy - 107} ${cx},${cy - 101.8} ${cx + 3.4},${cy - 107}`}
                      fill="none"
                      stroke="#eef2ff"
                      strokeWidth="0.45"
                      opacity="0.82"
                    />
                  </g>
                )}
              </g>

              <circle cx={cx} cy={cy} r="127.5" fill={`url(#${id('innerRimShadow')})`} pointerEvents="none" />
              <path
                d="M 42,170 A 128,128 0 0,1 262,82 Q 170,132 42,170 Z"
                fill={`url(#${id('sapphireDome')})`}
                pointerEvents="none"
              />
            </g>

            <circle cx={cx} cy={cy} r="127.6" fill="none" stroke={starFace.rehautStroke} strokeWidth="1.15" />

            {nowInRing && (
              <g className="nowNeedle" aria-hidden="true" transform={`rotate(${nowDeg.toFixed(2)} ${cx} ${cy})`} pointerEvents="none">
                <circle className="nowHalo" cx={cx} cy={cy - 130} r="5.4" fill="var(--peach-solid)" />
                <polygon
                  points={`${cx},${cy - 124.5} ${cx - 4.2},${cy - 133.8} ${cx + 4.2},${cy - 133.8}`}
                  fill="var(--peach-solid)"
                  stroke="#ffffff"
                  strokeWidth="0.7"
                  strokeLinejoin="round"
                />
              </g>
            )}

            <circle
              cx={cx}
              cy={cy}
              r="45.5"
              fill={`url(#${id('corePlateGrad')})`}
              stroke={starFace.coreRim}
              strokeWidth="1.35"
            />
            <circle cx={cx} cy={cy} r="42.2" fill="none" stroke={starFace.orbitTrack} strokeWidth="0.65" />

            {sharedArc}
            {slots.map((s) => {
              const c = Number(s.m[0]) + Number(s.m[1]) + Number(s.m[2]);
              return (
                <path
                  key={s.idx}
                  className="dialHit"
                  role="button"
                  tabIndex={s.idx === picked.idx ? 0 : -1}
                  aria-pressed={s.idx === picked.idx}
                  aria-label={`${s.nextDay ? '次日 ' : ''}${s.t}至${s.e}，${c}人有空`}
                  d={wedgePath(cx, cy, 46, 148, slotDeg(s.idx), slotDeg(s.idx + 1))}
                  fill="transparent"
                  onClick={() => handlePickWedge(s.idx)}
                  onKeyDown={(e) => handleWedgeKeyDown(e, s.idx)}
                >
                  <title>
                    {s.nextDay ? '次日 ' : ''}
                    {s.t}–{s.e}
                  </title>
                </path>
              );
            })}

            <text
              x={cx}
              y={cy - 17}
              textAnchor="middle"
              fontSize="9.8"
              fontWeight="800"
              letterSpacing="0.05em"
              fill={count >= fullThreshold ? starFace.coreTitle : starFace.coreTitleMuted}
              pointerEvents="none"
            >
              {statusText}
            </text>
            <text
              x={cx}
              y={cy + 8}
              textAnchor="middle"
              fontSize="21.5"
              fontWeight="900"
              letterSpacing="-0.01em"
              fill={starFace.coreTime}
              className="tabular"
              pointerEvents="none"
            >
              {picked.t}
            </text>
            <line
              x1={cx - 16}
              y1={cy + 14.5}
              x2={cx + 16}
              y2={cy + 14.5}
              stroke={starFace.orbitTrack}
              strokeWidth="0.75"
              pointerEvents="none"
            />
            <text
              x={cx}
              y={cy + 27.5}
              textAnchor="middle"
              fontSize="10.2"
              fontWeight="750"
              fill={starFace.coreSub}
              className="tabular"
              pointerEvents="none"
            >
              至 {picked.nextDay || picked.e === '00:00' ? '次日 ' : ''}
              {picked.e}
            </text>
          </svg>
        ) : (
          /* ================================================================
             LIGHT MODE: 琪亚娜 · 时砾逐光 (Time Runner) schedule dial
             ================================================================ */
          <>
            <svg
              className={`orbitDial trDial ${motionPaused ? 'isPaused' : ''}`}
              style={{ '--tr-hit-fill': `url(#${id('trHitLight')})` } as CSSProperties}
              viewBox="0 0 340 340"
              role="group"
              aria-label={`${formatNightHeader(night.dateKey)}${isNightFace ? '晚间' : '日间'}时砾逐光三人空闲腕表`}
            >
              <defs>
                <linearGradient id={id('trCase')} x1="0%" y1="17%" x2="100%" y2="83%">
                  <stop stopColor="#737581" />
                  <stop offset=".09" stopColor="#faf8f1" />
                  <stop offset=".19" stopColor="#afb3bf" />
                  <stop offset=".25" stopColor="#fdfdfc" />
                  <stop offset=".36" stopColor="#626372" />
                  <stop offset=".46" stopColor="#252839" />
                  <stop offset=".56" stopColor="#c7c8c9" />
                  <stop offset=".63" stopColor="#fffdf7" />
                  <stop offset=".79" stopColor="#999cab" />
                  <stop offset=".86" stopColor="#353746" />
                  <stop offset="1" stopColor="#dedee0" />
                </linearGradient>
                <linearGradient id={id('trChapter')} x2=".85" y2="1">
                  <stop stopColor={isNightFace ? '#45425b' : '#525763'} />
                  <stop offset=".24" stopColor="#333542" />
                  <stop offset=".55" stopColor="#1c1e30" />
                  <stop offset=".82" stopColor="#37394b" />
                  <stop offset="1" stopColor="#181c2f" />
                </linearGradient>
                <linearGradient id={id('trSilverFacet')} x1="0" y1="0" x2=".68" y2="1">
                  <stop stopColor="#fffdf8" />
                  <stop offset=".54" stopColor="#c9cadd" stopOpacity=".76" />
                  <stop offset="1" stopColor="#808cae" stopOpacity=".24" />
                </linearGradient>
                <linearGradient id={id('trBlueFacet')} x1="0" y1="1" x2="1" y2="0">
                  <stop stopColor="#17223f" />
                  <stop offset=".48" stopColor="#415486" />
                  <stop offset="1" stopColor="#9696b8" stopOpacity=".64" />
                </linearGradient>
                <linearGradient id={id('trSilver')} gradientUnits="userSpaceOnUse" x1="-112" y1="-95" x2="108" y2="96">
                  <stop stopColor={isNightFace ? '#c4bfd4' : '#ded4c3'} />
                  <stop offset=".22" stopColor={isNightFace ? '#f2eff9' : '#fffaf0'} />
                  <stop offset=".45" stopColor={isNightFace ? '#c9c9dc' : '#e6dfd1'} />
                  <stop offset=".61" stopColor={isNightFace ? '#f4f3fb' : '#fffdf6'} />
                  <stop offset="1" stopColor={isNightFace ? '#cfccdf' : '#e7e1d6'} />
                </linearGradient>
                <radialGradient id={id('trStone')} cx="42%" cy="24%" r="85%">
                  <stop stopColor={isNightFace ? '#403a69' : '#b8dce1'} />
                  <stop offset=".53" stopColor={isNightFace ? '#211f40' : '#568cac'} />
                  <stop offset="1" stopColor={isNightFace ? '#101225' : '#254563'} />
                </radialGradient>
                <radialGradient id={id('trGem')} cx="29%" cy="22%" r="83%">
                  <stop stopColor="#fbf2ff" />
                  <stop offset=".26" stopColor="#d6c2f1" />
                  <stop offset=".57" stopColor="#b59bd5" />
                  <stop offset=".84" stopColor="#8b70b4" />
                  <stop offset="1" stopColor="#53496c" />
                </radialGradient>
                <linearGradient id={id('trSwordSteel')} x1="0" x2="1" y2="0">
                  <stop stopColor="#777985" />
                  <stop offset=".18" stopColor="#f6f5f4" />
                  <stop offset=".48" stopColor="#fffefa" />
                  <stop offset=".52" stopColor="#b4b4c1" />
                  <stop offset=".82" stopColor="#828593" />
                  <stop offset="1" stopColor="#d3d2dc" />
                </linearGradient>
                <linearGradient id={id('trRoseLume')}>
                  <stop stopColor="#ca7baa" />
                  <stop offset=".47" stopColor="#eabbda" />
                  <stop offset=".51" stopColor="#dc9eca" />
                  <stop offset="1" stopColor="#bd77a6" />
                </linearGradient>
                <linearGradient id={id('trLilacLume')}>
                  <stop stopColor="#9f8bbd" />
                  <stop offset=".47" stopColor="#e3d6f2" />
                  <stop offset=".51" stopColor="#c2afd9" />
                  <stop offset="1" stopColor="#a391bb" />
                </linearGradient>
                <linearGradient id={id('om1')}>
                  <stop stopColor="#bb548c" />
                  <stop offset=".52" stopColor="#dc86b4" />
                  <stop offset="1" stopColor="#bd6ba3" />
                </linearGradient>
                <linearGradient id={id('om3')}>
                  <stop stopColor="#b77736" />
                  <stop offset=".52" stopColor="#d4a966" />
                  <stop offset="1" stopColor="#b18042" />
                </linearGradient>
                <linearGradient id={id('om2')}>
                  <stop stopColor="#665fc9" />
                  <stop offset=".52" stopColor="#9786e4" />
                  <stop offset="1" stopColor="#756ccf" />
                </linearGradient>
                <linearGradient id={id('trSweep')}>
                  <stop stopColor="#fff" stopOpacity="0" />
                  <stop offset=".5" stopColor="#fff" stopOpacity=".7" />
                  <stop offset="1" stopColor="#fff" stopOpacity="0" />
                </linearGradient>
                <radialGradient id={id('trHitLight')} gradientUnits="userSpaceOnUse" cx={cx} cy={cy} r="104.7">
                  <stop offset=".855" stopColor="#7866af" stopOpacity="0" />
                  <stop offset=".856" stopColor="#7866af" stopOpacity=".15" />
                  <stop offset=".995" stopColor="#7866af" stopOpacity=".15" />
                  <stop offset="1" stopColor="#7866af" stopOpacity="0" />
                </radialGradient>
                <filter id={id('trCaseShadow')} filterUnits="userSpaceOnUse" x="0" y="0" width="340" height="340">
                  <feDropShadow dx=".4" dy="2.5" stdDeviation="2.6" floodColor="#252236" floodOpacity=".32" />
                </filter>
                <filter id={id('trRecess')} x="-5%" y="-5%" width="110%" height="110%">
                  <feDropShadow dx=".4" dy="1.15" stdDeviation="1" floodColor="#070812" floodOpacity=".85" />
                </filter>
                <filter id={id('trHandShadow')} filterUnits="userSpaceOnUse" x="-108" y="-108" width="216" height="216">
                  <feDropShadow dx=".5" dy="1.1" stdDeviation=".8" floodColor="#131320" floodOpacity=".57" />
                </filter>
                <filter id={id('trBrushing')} filterUnits="userSpaceOnUse" x="-129" y="-129" width="258" height="258">
                  <feTurbulence type="fractalNoise" baseFrequency=".18 .92" numOctaves="2" seed="13" />
                  <feColorMatrix values="0 0 0 0 .29  0 0 0 0 .28  0 0 0 0 .32  .16 0 0 0 -.04" />
                </filter>
                <filter id={id('trStoneGrain')} x="0" y="0" width="100%" height="100%">
                  <feTurbulence type="fractalNoise" baseFrequency=".58" numOctaves="3" seed="29" />
                  <feColorMatrix values="0 0 0 0 .66  0 0 0 0 .65  0 0 0 0 .79  .46 0 0 0 -.18" />
                </filter>
                <path id={id('trWindows')} d={TR_STONE_WINDOWS} />
                <g id={id('trEmblem')} transform={`translate(${TR_EMBLEM_CENTER[0]} ${TR_EMBLEM_CENTER[1]})`}>
                  {TR_EMBLEM_BLADES.map((d, i) => (
                    <path key={i} d={d} />
                  ))}
                  <circle r="5.65" />
                </g>
                <mask id={id('trStamp')} maskUnits="userSpaceOnUse" x="-129" y="-129" width="258" height="258">
                  <circle r="128.5" fill="#fff" />
                  <use href={`#${id('trWindows')}`} fill="#000" />
                  <use href={`#${id('trEmblem')}`} fill="#000" />
                </mask>
                <clipPath id={id('trFaceClip')}>
                  <circle r="128.5" />
                </clipPath>
                <path id={id('trArcTextPath')} d={TR_ARC_TEXT_D} />
                <path
                  id={id('trRibbon')}
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d={TR_RIBBON_D}
                />
                <g id={id('trFiligree')}>
                  {Array.from({ length: 12 }, (_, k) => (
                    <use key={k} href={`#${id('trRibbon')}`} transform={`rotate(${15 + 30 * k}) translate(0 -115)`} />
                  ))}
                </g>
                <mask id={id('trIndexSpace')} maskUnits="userSpaceOnUse" x="-129" y="-129" width="258" height="258">
                  <circle r="125" fill="#fff" />
                  {TR_ROMANS.map(([deg, label, width]) => {
                    const [x, y] = polar(0, 0, 115.2, deg);
                    return (
                      <rect
                        key={label}
                        x={x - width / 2 - 1.6}
                        y={y - 8}
                        width={width + 3.2}
                        height="16"
                        rx="1"
                        fill="#000"
                      />
                    );
                  })}
                  {TR_BATON_HOURS.map((h) => (
                    <rect key={h} x="-2.6" y="-124" width="5.2" height="17" fill="#000" transform={`rotate(${h * 30})`} />
                  ))}
                </mask>
                <mask id={id('trBands')} maskUnits="userSpaceOnUse" x="0" y="0" width="340" height="340">
                  {memberRingData.flatMap((cfg) =>
                    cfg.runs.map((r, ri) => (
                      <path
                        key={`${cfg.idx}-${ri}`}
                        d={r.path}
                        fill="none"
                        stroke="#fff"
                        strokeWidth="2.95"
                      />
                    )),
                  )}
                </mask>
              </defs>

              <g aria-hidden="true" pointerEvents="none">
                {/* Mirror-polished steel case + dark chapter ring */}
                <circle cx={cx} cy={cy} r="155" fill={`url(#${id('trCase')})`} filter={`url(#${id('trCaseShadow')})`} />
                <circle cx={cx} cy={cy} r="154.5" fill="none" stroke="#fcfaf5" strokeWidth=".62" />
                <circle cx={cx} cy={cy} r="149.7" fill={`url(#${id('trChapter')})`} stroke="#727380" strokeWidth=".55" />

                <g transform={`translate(${cx} ${cy})`}>
                  {TR_PRISM_FACETS.map(f => (
                    <g key={f.angle} transform={`rotate(${f.angle})`}>
                      <polygon points={f.body} fill={`url(#${id(f.tint)})`} opacity={f.opacity} />
                      <polygon points={f.bevel} fill={isNightFace ? '#d1c9ff' : '#ffebc9'} opacity={f.opacity * 0.48} />
                      <polygon points={f.returnFace} fill="#424768" opacity=".32" />
                      <path d={f.edge} fill="none" stroke="#fffdfd" strokeWidth=".78" opacity={f.opacity} />
                    </g>
                  ))}
                </g>

                {/* 60 outer minute ticks + 4 cardinal triangles */}
                {Array.from({ length: 60 }, (_, m) => {
                  const deg = m * 6;
                  if (m % 15 === 0) {
                    return (
                      <path
                        key={m}
                        transform={`translate(${cx} ${cy}) rotate(${deg})`}
                        d="M0 -130.2 l-2.55 -4.4 h5.1 Z"
                        fill="#edeaf2"
                      />
                    );
                  }
                  const [x1, y1] = polar(cx, cy, 130.1, deg);
                  const [x2, y2] = polar(cx, cy, m % 5 ? 132.2 : 134.2, deg);
                  return (
                    <path
                      key={m}
                      d={`M${x1.toFixed(2)} ${y1.toFixed(2)} L${x2.toFixed(2)} ${y2.toFixed(2)}`}
                      stroke="#d4d4e1"
                      strokeWidth={m % 5 ? 0.53 : 0.92}
                    />
                  );
                })}

                {/* Unified brushed silver plate stamped over sparkling midnight Aventurine */}
                <g transform={`translate(${cx} ${cy})`}>
                  <g clipPath={`url(#${id('trFaceClip')})`}>
                    <circle r="89.6" fill={`url(#${id('trStone')})`} />
                    {isNightFace && <rect x="-89" y="-89" width="178" height="178" filter={`url(#${id('trStoneGrain')})`} opacity=".68" />}
                    {isNightFace && TR_FLAKE_PATHS.map((f, i) => (
                      <path
                        key={i}
                        d={f.d}
                        fill="none"
                        stroke={f.tone}
                        strokeWidth={f.strokeWidth}
                        strokeLinecap="round"
                        opacity={f.opacity}
                      />
                    ))}
                    {isNightFace && TR_GLINTS.map((g, i) => (
                      <path key={i} className={g.cls} d={g.d} fill="#e2dcff" />
                    ))}
                    {isNightFace ? (
                      <g fill="#efe8ff" transform="translate(1 -50)">
                        <path d="M3 -8 A8 8 0 1 0 8 4 A8 8 0 0 1 3 -8Z" />
                        <path d={starPath(15, -4, 2.4, .65)} />
                        <path d={starPath(-15, 9, 1.8, .5)} />
                      </g>
                    ) : (
                      <g transform="translate(1 -50)">
                        <g fill="none" stroke="#fff0c4">
                          <circle r="10.4" strokeWidth=".85" />
                          {Array.from({ length: 16 }, (_, k) => (
                            <path key={k} d="M0 -13 V-23" strokeWidth=".65" opacity=".68" transform={`rotate(${k * 22.5})`} />
                          ))}
                        </g>
                        <circle r="7.2" fill="#ffe1a0" stroke="#fff4ce" strokeWidth=".9" />
                      </g>
                    )}
                    <use href={`#${id('trEmblem')}`} fill="#141420" opacity=".78" />
                    <g filter={`url(#${id('trRecess')})`}>
                      <g mask={`url(#${id('trStamp')})`}>
                        <circle r="128.5" fill={`url(#${id('trSilver')})`} />
                        <rect x="-129" y="-129" width="258" height="258" filter={`url(#${id('trBrushing')})`} />
                      </g>
                    </g>
                  </g>

                  <circle r="128.5" fill="none" stroke="#c9c7c9" strokeWidth=".45" />
                  <circle r="125.2" fill="none" stroke="#a8a6a9" strokeWidth=".45" opacity=".66" />
                  <circle r="124.65" fill="none" stroke="#fff" strokeWidth=".55" />

                  <g mask={`url(#${id('trIndexSpace')})`}>
                    <use
                      href={`#${id('trFiligree')}`}
                      transform="translate(.16 .46)"
                      stroke="#97949d"
                      strokeWidth=".9"
                      opacity=".48"
                    />
                    <use
                      href={`#${id('trFiligree')}`}
                      transform="translate(-.12 -.27)"
                      stroke="#fff"
                      strokeWidth=".82"
                      opacity=".86"
                    />
                  </g>

                  {TR_BATON_HOURS.map((h) => (
                    <g key={h} transform={`rotate(${h * 30})`}>
                      <path d="M-1.8 -123.4 H1.8 L1.3 -108.1 H-1.3 Z" fill="#30313b" stroke="#777785" strokeWidth=".45" />
                      <path d="M-1.45 -123 L-.78 -122.35 L-.5 -108.7 L-1 -108.6 Z" fill="#b8b8c2" />
                      <path d="M-.7 -122.7 H1.35 L.83 -110.5 Z" fill="#464752" />
                    </g>
                  ))}

                  {TR_ROMANS.map(([deg, label, width]) => {
                    const [x, y] = polar(0, 0, 115.2, deg);
                    return (
                      <text
                        key={label}
                        x={x.toFixed(2)}
                        y={(y + 5.3).toFixed(2)}
                        textAnchor="middle"
                        fontFamily="Georgia, 'Times New Roman', serif"
                        fontWeight="bold"
                        fontSize="17"
                        textLength={width}
                        lengthAdjust="spacingAndGlyphs"
                        fill="#282833"
                        stroke="#aaa8ae"
                        strokeWidth=".6"
                        paintOrder="stroke"
                      >
                        {label}
                      </text>
                    );
                  })}
                </g>

                {/* Active half-hour highlight + 3 slender concentric schedule arcs */}
                <path
                  d={wedgePath(cx, cy, 89.7, 103.9, slotDeg(picked.idx), slotDeg(picked.idx + 1))}
                  fill="#7960ad"
                  opacity=".23"
                />
                {memberRingData.map((cfg) => (
                  <g key={cfg.idx}>
                    <circle
                      cx={cx}
                      cy={cy}
                      r={cfg.r}
                      fill="none"
                      stroke="#83808e"
                      strokeOpacity=".21"
                      strokeWidth=".48"
                    />
                    {cfg.runs.map((r, ri) => (
                      <g key={ri}>
                        <path d={r.path} fill="none" stroke={`url(#${cfg.grad})`} strokeWidth="2.95" />
                        <path
                          d={arcPath(cx, cy, cfg.r + 0.99, r.a0, r.a1)}
                          fill="none"
                          stroke={cfg.rim}
                          strokeWidth=".42"
                          opacity=".78"
                        />
                      </g>
                    ))}
                  </g>
                ))}

                <g mask={`url(#${id('trBands')})`} opacity=".49">
                  <g className="dialSweep sweepMetal">
                    <rect
                      x={cx - 14}
                      y={cy - 105}
                      width="28"
                      height="210"
                      fill={`url(#${id('trSweep')})`}
                      transform={`rotate(96 ${cx} ${cy})`}
                    />
                  </g>
                </g>

                {/* Outer 3-player full-overlap lavender crown arc */}
                {fullRuns.map(([a, b], idx) => {
                  const crownR = 127.8;
                  const dA = slotDeg(a);
                  const dB = slotDeg(b);
                  const [x, y] = polar(cx, cy, crownR, (dA + dB) / 2);
                  return (
                    <g key={idx}>
                      <path
                        d={arcPath(cx, cy, crownR, dA + 0.8, dB - 0.8)}
                        fill="none"
                        stroke="#8670ca"
                        strokeWidth="2.15"
                      />
                      <path d={starPath(x, y, 2.65, 1.05)} fill="#fffaf5" stroke="#7761ba" strokeWidth=".53" />
                    </g>
                  );
                })}

                <path
                  d={arcPath(cx, cy, 104, slotDeg(picked.idx) + 0.8, slotDeg(picked.idx + 1) - 0.8)}
                  fill="none"
                  stroke="#674795"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />

                {/* Authentic Time-Runner center-pivoted hands + engraved curved arc text */}
                <g transform={`translate(${cx} ${cy})`}>
                  <g filter={`url(#${id('trHandShadow')})`}>
                    {renderTimeRunnerSword(ring1.handDeg, 79, 15.7, 3.15, id('trLilacLume'))}
                    {renderTimeRunnerSword(ring0.handDeg, 60.8, 13, 4.05, id('trRoseLume'))}
                    {ring2.handDeg !== null && (
                      <g transform={`rotate(${ring2.handDeg})`}>
                        <path
                          d="M0 -103.1 L.62 -40 L.89 25.8 Q0 26.8 -.89 25.8 L-.62 -40 Z"
                          fill={`url(#${id('trSwordSteel')})`}
                          stroke="#6c6b7c"
                          strokeWidth=".34"
                        />
                        <circle cy="20.7" r="4.65" fill={`url(#${id('trCase')})`} stroke="#656472" strokeWidth=".46" />
                        <circle cy="20.7" r="3.35" fill={`url(#${id('trGem')})`} />
                      </g>
                    )}
                    <circle r="5.45" fill={`url(#${id('trCase')})`} stroke="#73717c" strokeWidth=".53" />
                    <circle r="3.5" fill={`url(#${id('trSwordSteel')})`} stroke="#fcfaf5" strokeWidth=".48" />
                    <circle r="1.92" fill={`url(#${id('trGem')})`} stroke="#767082" strokeWidth=".34" />
                  </g>
                  <text
                    fontFamily="Georgia, 'Times New Roman', serif"
                    fontSize="5.7"
                    fontWeight="bold"
                    letterSpacing=".58"
                    fill="#eeebf4"
                    stroke="#242435"
                    strokeWidth=".52"
                    paintOrder="stroke"
                  >
                    <textPath href={`#${id('trArcTextPath')}`} startOffset="50%" textAnchor="middle">
                      QIDONG SQUAD · TIME RUNNER
                    </textPath>
                  </text>
                </g>

                {nowInRing && (
                  <g className="nowNeedle" transform={`rotate(${nowDeg.toFixed(2)} ${cx} ${cy})`}>
                    <circle className="nowHalo" cx={cx} cy={cy - 131} r="1.8" fill="#f2ab70" />
                    <path
                      d={`M${cx} ${cy - 128.8} l-2.2 -4.25 h4.4 Z`}
                      fill="#be474d"
                      stroke="#ffe0a0"
                      strokeWidth=".8"
                      strokeLinejoin="round"
                    />
                  </g>
                )}

                <g
                  className="tabular"
                  textAnchor="middle"
                  fontWeight="800"
                  stroke="#262635"
                  strokeWidth="1.2"
                  strokeOpacity=".8"
                  paintOrder="stroke"
                >
                  {hourNums.map((h) => {
                    const [x, y] = polar(cx, cy, 140.7, h.deg);
                    return (
                      <text
                        key={h.deg}
                        x={x.toFixed(2)}
                        y={(y + 3).toFixed(2)}
                        fontSize={h.major ? 10.1 : 9.2}
                        fill={h.midnight ? '#ffd1e5' : '#f7f6ff'}
                      >
                        {h.txt}
                      </text>
                    );
                  })}
                </g>
              </g>

              {sharedArc}
              {slots.map((s) => {
                const c = Number(s.m[0]) + Number(s.m[1]) + Number(s.m[2]);
                return (
                  <path
                    key={s.idx}
                    className="dialHit"
                    role="button"
                    tabIndex={s.idx === picked.idx ? 0 : -1}
                    aria-pressed={s.idx === picked.idx}
                    aria-label={`${s.nextDay ? '次日 ' : ''}${s.t}至${s.e === '00:00' ? '次日 ' : ''}${s.e}，${c}人有空`}
                    d={wedgePath(cx, cy, 18, 155, slotDeg(s.idx), slotDeg(s.idx + 1))}
                    fill="transparent"
                    onClick={() => handlePickWedge(s.idx)}
                    onKeyDown={(e) => handleWedgeKeyDown(e, s.idx)}
                  >
                    <title>
                      {s.nextDay ? '次日 ' : ''}
                      {s.t}–{s.e === '00:00' ? '次日 ' : ''}
                      {s.e}
                    </title>
                  </path>
                );
              })}
            </svg>
          </>
        )}

        <div className="scheduleReading" aria-live="polite" aria-atomic="true">
          <div className="readingTimes">
            <span className="readingCaption">所选半小时</span>
            <strong>{picked.nextDay ? '次日 ' : ''}{picked.t}<i>–</i>{picked.e === '00:00' ? '次日 ' : ''}{picked.e}</strong>
          </div>
          <div className="readingOverlap" data-full={span > 0}>
            <span className="readingCaption">{span > 0 ? '三人共同空闲' : '这个时段'}</span>
            <strong>{span > 0 ? '至 ' + until : count + ' / 3 人有空'}</strong>
            {span > 0 && <small>连续 {duration}</small>}
          </div>
        </div>

        <div className="ringLegend">
          {legendRows.map((row, idx) => (
            <span
              key={idx}
              className={`ringKey ${row.free ? 'isFree' : ''}`}
              style={{ '--ring': row.color } as CSSProperties}
            >
              <b>
                {row.name}
                {row.isMe ? ' (我)' : ''}
              </b>
              <span>
                {row.handName} · {row.free ? '有空' : '忙'}
              </span>
              <small className="tabular">{row.startLbl}</small>
            </span>
          ))}
        </div>

        <div className="dialStatusBar">
          <span className="tabular">{nowStatusText}</span>
          <div className="dialStatusActions">
            {canJumpNow && (
              <button type="button" className="dialNowBtn" onClick={handleJumpNowClick}>
                {nowBtnText}
              </button>
            )}
            <button
              type="button"
              className="dialMotionBtn"
              aria-pressed={motionPaused}
              onClick={() => setMotionPaused((v) => !v)}
            >
              {motionPaused ? '开启流光' : '暂停流光'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
