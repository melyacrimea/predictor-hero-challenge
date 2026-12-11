import { useEffect, useMemo, useRef } from 'react';
import { CycleClock, RESET_START, TIMING, clamp01 } from './clock';
import { LAYOUT, STAGE } from './layout';

/**
 * Prepared demo trajectory (artboard px). The hero covers roughly x 160–920
 * below y ≈ 620, so the big swings happen at the sides and the middle section
 * runs above the head, keeping the active point visible most of the time.
 */
const BASE_Y = 700; // dashed start level
const TRAJECTORY: [number, number][] = [
  [40, 700],
  [100, 646],
  [160, 690],
  [222, 606],
  [282, 762],
  [340, 690],
  [404, 566],
  [482, 522],
  [560, 588],
  [640, 506],
  [720, 556],
  [792, 676],
  [852, 790],
  [910, 742],
  [962, 842],
  [1010, 724],
  [1050, 640],
];
const X0 = TRAJECTORY[0][0];
const X1 = TRAJECTORY[TRAJECTORY.length - 1][0];

/**
 * Path progress vs. time (ms → 0..1). Uneven pace: gentle start, slow stretch,
 * fast run, slow again, fast, then easing into 00:00. The timer is unaffected —
 * it still counts real seconds from the same clock.
 */
const PACE: [number, number][] = [
  [0, 0],
  [3000, 0.12],
  [5000, 0.35],
  [9000, 0.48],
  [11000, 0.78],
  [15000, 1],
];

/**
 * Monotone cubic Hermite (PCHIP) slopes: velocity is continuous (no jumps
 * between segments), never negative, and the point never stops mid-way.
 * End slopes are 0 so the point eases in at 00:15 and settles at 00:00.
 */
function pchipSlopes(pts: [number, number][]) {
  const n = pts.length;
  const h = pts.slice(1).map((p, i) => p[0] - pts[i][0]);
  const d = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / h[i]);
  const m = new Array<number>(n).fill(0);
  for (let k = 1; k < n - 1; k++) {
    if (d[k - 1] * d[k] <= 0) continue;
    const w1 = 2 * h[k] + h[k - 1];
    const w2 = h[k] + 2 * h[k - 1];
    m[k] = (w1 + w2) / (w1 / d[k - 1] + w2 / d[k]);
  }
  return m;
}
const PACE_SLOPES = pchipSlopes(PACE);

export function pathProgress(t: number) {
  if (t <= 0) return 0;
  const last = PACE[PACE.length - 1];
  if (t >= last[0]) return 1;
  let i = 0;
  while (t > PACE[i + 1][0]) i++;
  const [x0, y0] = PACE[i];
  const [x1, y1] = PACE[i + 1];
  const h = x1 - x0;
  const s = (t - x0) / h;
  const s2 = s * s;
  const s3 = s2 * s;
  return (
    (2 * s3 - 3 * s2 + 1) * y0 +
    (s3 - 2 * s2 + s) * h * PACE_SLOPES[i] +
    (-2 * s3 + 3 * s2) * y1 +
    (s3 - s2) * h * PACE_SLOPES[i + 1]
  );
}

/** Catmull–Rom → cubic Bézier path, plus dense samples for y(x) lookup. */
function buildCurve(pts: [number, number][]) {
  let d = `M${pts[0][0]},${pts[0][1]}`;
  const samples: [number, number][] = [pts[0]];
  const k = 0.18; // tension: soft but without big overshoots
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1: [number, number] = [p1[0] + (p2[0] - p0[0]) * k, p1[1] + (p2[1] - p0[1]) * k];
    const c2: [number, number] = [p2[0] - (p3[0] - p1[0]) * k, p2[1] - (p3[1] - p1[1]) * k];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0]},${p2[1]}`;
    for (let s = 1; s <= 40; s++) {
      const t = s / 40;
      const mt = 1 - t;
      samples.push([
        mt ** 3 * p1[0] + 3 * mt * mt * t * c1[0] + 3 * mt * t * t * c2[0] + t ** 3 * p2[0],
        mt ** 3 * p1[1] + 3 * mt * mt * t * c1[1] + 3 * mt * t * t * c2[1] + t ** 3 * p2[1],
      ]);
    }
  }
  return { d, samples };
}

function yAt(samples: [number, number][], x: number) {
  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid][0] < x) lo = mid;
    else hi = mid;
  }
  const [ax, ay] = samples[lo];
  const [bx, by] = samples[hi];
  return bx === ax ? ay : ay + ((by - ay) * (x - ax)) / (bx - ax);
}

interface Props {
  clock: CycleClock;
}

export function PriceChart({ clock }: Props) {
  const { d, samples } = useMemo(() => buildCurve(TRAJECTORY), []);
  const areaD = `${d} L${X1},${BASE_Y} L${X0},${BASE_Y} Z`;

  const revealRef = useRef<SVGRectElement>(null);
  const seriesRef = useRef<SVGGElement>(null);
  const dotRef = useRef<SVGGElement>(null);

  useEffect(() => {
    return clock.onFrame((f) => {
      // one progress value drives the line reveal, its fill and the active point
      const progress = clamp01(pathProgress(f.t));
      const x = X0 + (X1 - X0) * progress;
      const y = yAt(samples, x);
      const fade = f.phase === 'reset' ? 1 - clamp01((f.t - RESET_START) / TIMING.chartFade) : 1;
      revealRef.current?.setAttribute('width', String(x + 2));
      seriesRef.current?.setAttribute('opacity', fade.toFixed(3));
      const dot = dotRef.current;
      if (dot) {
        dot.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
        dot.dataset.side = y <= BASE_Y ? 'up' : 'down';
        dot.dataset.state = f.phase === 'countdown' ? 'live' : 'stopped';
      }
    });
  }, [clock, samples]);

  const { top, bottom } = LAYOUT.chart;
  const gridX = Array.from({ length: 11 }, (_, i) => 54 + i * 108);
  const gridY = Array.from({ length: 10 }, (_, i) => top + 20 + i * 88).filter((y) => y < bottom);

  return (
    <svg
      className="price-chart"
      viewBox={`0 0 ${STAGE.width} ${STAGE.height}`}
      width={STAGE.width}
      height={STAGE.height}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="pc-fade-x" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.12" stopColor="#fff" stopOpacity="1" />
          <stop offset="0.88" stopColor="#fff" stopOpacity="1" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="pc-fade-y" x1="0" x2="0" y1={top} y2={bottom} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.15" stopColor="#fff" stopOpacity="1" />
          <stop offset="0.8" stopColor="#fff" stopOpacity="1" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id="pc-grid-mask" maskUnits="userSpaceOnUse" x="0" y={top} width={STAGE.width} height={bottom - top}>
          <rect x="0" y={top} width={STAGE.width} height={bottom - top} fill="url(#pc-fade-y)" />
        </mask>
        <mask id="pc-grid-mask-x" maskUnits="userSpaceOnUse" x="0" y={top} width={STAGE.width} height={bottom - top}>
          <rect x="0" y={top} width={STAGE.width} height={bottom - top} fill="url(#pc-fade-x)" />
        </mask>
        <clipPath id="pc-reveal">
          <rect ref={revealRef} x="0" y="0" width="0" height={STAGE.height} />
        </clipPath>
        <clipPath id="pc-above">
          <rect x="0" y="0" width={STAGE.width} height={BASE_Y} />
        </clipPath>
        <clipPath id="pc-below">
          <rect x="0" y={BASE_Y} width={STAGE.width} height={STAGE.height - BASE_Y} />
        </clipPath>
        <linearGradient id="pc-fill-up" x1="0" x2="0" y1="480" y2={BASE_Y} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#7fc90f" stopOpacity="0.2" />
          <stop offset="1" stopColor="#7fc90f" stopOpacity="0.02" />
        </linearGradient>
        <linearGradient id="pc-fill-down" x1="0" x2="0" y1={BASE_Y} y2="880" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#d4515c" stopOpacity="0.02" />
          <stop offset="1" stopColor="#d4515c" stopOpacity="0.17" />
        </linearGradient>
        <radialGradient id="pc-dot-glow-up">
          <stop offset="0" stopColor="#a6ef2c" stopOpacity="0.55" />
          <stop offset="1" stopColor="#a6ef2c" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="pc-dot-glow-down">
          <stop offset="0" stopColor="#e0606b" stopOpacity="0.5" />
          <stop offset="1" stopColor="#e0606b" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* thin grid */}
      <g mask="url(#pc-grid-mask)">
        <g mask="url(#pc-grid-mask-x)" stroke="#ffffff" strokeOpacity="0.07" strokeWidth="1.5">
          {gridX.map((x) => (
            <line key={`x${x}`} x1={x} x2={x} y1={top} y2={bottom} />
          ))}
          {gridY.map((y) => (
            <line key={`y${y}`} x1="0" x2={STAGE.width} y1={y} y2={y} />
          ))}
        </g>
      </g>

      {/* dashed start level */}
      <line
        className="price-chart__base"
        x1="0"
        x2={STAGE.width}
        y1={BASE_Y}
        y2={BASE_Y}
        mask="url(#pc-grid-mask-x)"
      />

      <g ref={seriesRef}>
        <g clipPath="url(#pc-reveal)">
          <g clipPath="url(#pc-above)">
            <path d={areaD} fill="url(#pc-fill-up)" />
            <path d={d} className="price-chart__glow price-chart__glow--up" />
            <path d={d} className="price-chart__line price-chart__line--up" />
          </g>
          <g clipPath="url(#pc-below)">
            <path d={areaD} fill="url(#pc-fill-down)" />
            <path d={d} className="price-chart__glow price-chart__glow--down" />
            <path d={d} className="price-chart__line price-chart__line--down" />
          </g>
        </g>
        <g ref={dotRef} className="price-chart__dot" data-side="up" transform={`translate(${X0} ${BASE_Y})`}>
          <circle className="price-chart__dot-glow price-chart__dot-glow--up" r="34" fill="url(#pc-dot-glow-up)" />
          <circle className="price-chart__dot-glow price-chart__dot-glow--down" r="34" fill="url(#pc-dot-glow-down)" />
          <circle className="price-chart__dot-ring" r="12" />
          <circle className="price-chart__dot-core" r="8" />
        </g>
      </g>
    </svg>
  );
}
