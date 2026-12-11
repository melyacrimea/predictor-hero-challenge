import { useEffect, useMemo, useRef } from 'react';
import { CYCLE_MS, CycleClock, RESET_START, TIMING, clamp01 } from './clock';
import { STAGE } from './layout';

/**
 * Variant B background: a live-market candlestick chart behind the mascot.
 *
 * - One candle forms at a time (0.6–1 s): it opens at the previous close, its price
 *   swings up and down a few times, the body/colour follow the current price and the
 *   wicks keep the extremes reached so far. Then it closes and freezes.
 * - On every new candle the whole chart slides one slot left (SHIFT_MS), so the
 *   active candle always sits at ACTIVE_X, to the right of the head.
 * - The price path is a connected series of regimes (rallies, corrections, drops,
 *   chop): short strong impulses alternate with small oscillations.
 * - The vertical scale follows the visible candles and is smoothed over time.
 *
 * Everything is deterministic (fixed seed) and driven by the shared clock.
 */

const BODY_W = 14;
const PITCH = 62;
const WICK_W = 2.5;
const ACTIVE_X = 872;
const SHIFT_MS = 200;
/** vertical band the prices are mapped into (behind head, shoulders and upper torso) */
const PLOT = { top: 470, bottom: 1070 };
const GRID_Y = [470, 600, 730, 860, 990, 1120];
const GREEN = '#60c516';
const RED = '#df4150';
const HISTORY = 18;
/** candles counted for the auto scale (those visible left of / at the active one) */
const SCALE_WINDOW = 16;
const SCALE_TAU = 380;

type Candle = {
  start: number; // ms in cycle (history: negative)
  end: number;
  open: number;
  /** price keyframes after the open; the last one is the close */
  keys: number[];
};
type Shape = { open: number; close: number; high: number; low: number };

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** regimes: drift per candle (price units), swing amplitude, impulse = short & fast */
const REGIMES = {
  rally: { drift: 2.3, amp: 1.7, impulse: true },
  drop: { drift: -2.5, amp: 1.8, impulse: true },
  correctionUp: { drift: 0.9, amp: 1.0, impulse: false },
  correctionDown: { drift: -0.9, amp: 1.0, impulse: false },
  chop: { drift: 0, amp: 0.9, impulse: false },
} as const;
type Regime = keyof typeof REGIMES;
const SCRIPT: [Regime, number][] = [
  ['chop', 3],
  ['rally', 4],
  ['correctionDown', 2],
  ['chop', 2],
  ['drop', 4],
  ['correctionUp', 2],
  ['rally', 3],
  ['chop', 2],
  ['drop', 3],
  ['correctionUp', 2],
  ['rally', 4],
  ['correctionDown', 2],
  ['chop', 2],
  ['drop', 3],
];

function buildCandles(): { candles: Candle[]; firstLive: number } {
  const rnd = mulberry32(20271502);
  const regimes: Regime[] = SCRIPT.flatMap(([r, n]) => Array<Regime>(n).fill(r));
  const out: Candle[] = [];
  let price = 100;
  let k = 0;
  const make = (start: number, dur: number): Candle => {
    const reg = REGIMES[regimes[k++ % regimes.length]];
    const open = price;
    // soft pull towards 100 keeps the range compact, so single candles read large
    const drift = reg.drift * (0.7 + rnd() * 0.6) + (rnd() - 0.5) * 0.5 + (100 - open) * 0.1;
    const amp = reg.amp * (0.6 + rnd() * 0.8);
    const n = 3 + Math.floor(rnd() * (reg.impulse ? 2 : 3));
    const keys: number[] = [];
    let sign = rnd() < 0.5 ? 1 : -1;
    for (let i = 1; i <= n; i++) {
      const base = open + (drift * i) / n;
      // swings around the drift line; the last key lands near the regime target
      const swing = i === n ? (rnd() - 0.5) * amp * 0.5 : sign * amp * (0.5 + rnd() * 0.7);
      keys.push(base + swing);
      sign = -sign;
    }
    price = keys[keys.length - 1];
    return { start, end: start + dur, open, keys };
  };
  const nextDur = () => (REGIMES[regimes[k % regimes.length]].impulse ? 600 + rnd() * 160 : 820 + rnd() * 180);
  // history: same generator, laid out before t = 0
  for (let i = 0; i < HISTORY; i++) out.push(make((i - HISTORY) * 800, 800));
  // live candles until the end of the loop
  let t = 0;
  while (t < CYCLE_MS) {
    const c = make(t, nextDur());
    t = c.end;
    out.push(c);
  }
  return { candles: out, firstLive: HISTORY };
}

/** shape of a candle at progress s ∈ [0,1]; cosine-smoothed between keyframes */
function shapeAt(c: Candle, s: number): Shape {
  const pts = [c.open, ...c.keys];
  const seg = pts.length - 1;
  const x = clamp01(s) * seg;
  const i = Math.min(seg - 1, Math.floor(x));
  const f = x - i;
  const close = pts[i] + (pts[i + 1] - pts[i]) * ((1 - Math.cos(Math.PI * f)) / 2);
  // segments are monotone: extremes so far are the passed keys and the current price
  let high = Math.max(c.open, close);
  let low = Math.min(c.open, close);
  for (let k = 1; k <= i; k++) {
    high = Math.max(high, pts[k]);
    low = Math.min(low, pts[k]);
  }
  return { open: c.open, close, high, low };
}

interface Slot {
  g: SVGGElement | null;
  wick: SVGLineElement | null;
  body: SVGRectElement | null;
}

export function CandleChart({ clock, reduced = false }: { clock: CycleClock; reduced?: boolean }) {
  const { candles, firstLive } = useMemo(buildCandles, []);
  const finals = useMemo(() => candles.map((c) => shapeAt(c, 1)), [candles]);
  const slots = useRef<Slot[]>(candles.map(() => ({ g: null, wick: null, body: null })));
  const glowRef = useRef<SVGRectElement>(null);
  const fadeRef = useRef<SVGGElement>(null);

  useEffect(() => {
    let lo = NaN;
    let hi = NaN;
    let lastT = NaN;
    let shown = new Set<number>();
    return clock.onFrame((f) => {
      const t = f.t;
      let a = candles.findIndex((c, i) => i >= firstLive && t < c.end);
      if (a === -1) a = candles.length - 1;
      const active = candles[a];
      const live = shapeAt(active, (t - active.start) / (active.end - active.start));

      // one-slot slide to the left when a new candle opens
      const slide = reduced ? 0 : 1 - clamp01((t - active.start) / SHIFT_MS);
      const slideEased = slide * slide * (3 - 2 * slide); // smoothstep
      const xOf = (i: number) => ACTIVE_X + (i - a) * PITCH + PITCH * slideEased;

      // target price range from the visible candles, smoothed over time
      let tLo = Infinity;
      let tHi = -Infinity;
      for (let i = Math.max(0, a - SCALE_WINDOW); i <= a; i++) {
        const s = i === a ? live : finals[i];
        tLo = Math.min(tLo, s.low);
        tHi = Math.max(tHi, s.high);
      }
      const minSpan = 7;
      if (tHi - tLo < minSpan) {
        const m = (tHi + tLo) / 2;
        tLo = m - minSpan / 2;
        tHi = m + minSpan / 2;
      }
      const dt = t - lastT;
      if (!(dt > 0 && dt < 250)) {
        lo = tLo;
        hi = tHi;
      } else {
        const k = 1 - Math.exp(-dt / SCALE_TAU);
        lo += (tLo - lo) * k;
        hi += (tHi - hi) * k;
      }
      lastT = t;
      const y = (p: number) => PLOT.bottom - ((p - lo) / (hi - lo)) * (PLOT.bottom - PLOT.top);

      const nowShown = new Set<number>();
      for (let i = Math.max(0, a - SCALE_WINDOW - 2); i <= a; i++) {
        const x = xOf(i);
        const slot = slots.current[i];
        if (x < -PITCH || !slot.g || !slot.body || !slot.wick) continue;
        nowShown.add(i);
        const s = i === a ? live : finals[i];
        const yo = y(s.open);
        const yc = y(s.close);
        const h = Math.max(4, Math.abs(yc - yo));
        const top = (yo + yc) / 2 - h / 2;
        const color = s.close >= s.open ? GREEN : RED;
        slot.g.style.display = '';
        slot.g.setAttribute('transform', `translate(${x.toFixed(2)} 0)`);
        slot.body.setAttribute('y', top.toFixed(1));
        slot.body.setAttribute('height', h.toFixed(1));
        slot.body.setAttribute('fill', color);
        slot.wick.setAttribute('y1', y(s.high).toFixed(1));
        slot.wick.setAttribute('y2', y(s.low).toFixed(1));
        if (i === a && glowRef.current) {
          const g = glowRef.current;
          g.setAttribute('x', (x - BODY_W / 2 - 3).toFixed(2));
          g.setAttribute('y', (top - 3).toFixed(1));
          g.setAttribute('height', (h + 6).toFixed(1));
          g.setAttribute('fill', color);
        }
      }
      shown.forEach((i) => {
        const g = slots.current[i].g;
        if (!nowShown.has(i) && g) g.style.display = 'none';
      });
      shown = nowShown;

      // fade out during the reset, fade back in at the start of the next loop
      const fade =
        f.phase === 'reset' ? 1 - clamp01((t - RESET_START) / TIMING.chartFade) : clamp01(t / TIMING.chartFade);
      fadeRef.current?.setAttribute('opacity', fade.toFixed(3));
    });
  }, [clock, candles, finals, firstLive, reduced]);

  return (
    <svg
      className="price-chart candle-chart"
      viewBox={`0 0 ${STAGE.width} ${STAGE.height}`}
      width={STAGE.width}
      height={STAGE.height}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="cc-fade-x" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.13" stopColor="#fff" stopOpacity="1" />
          <stop offset="0.88" stopColor="#fff" stopOpacity="1" />
          <stop offset="0.99" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="cc-fade-y" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.1" stopColor="#fff" stopOpacity="1" />
          <stop offset="0.88" stopColor="#fff" stopOpacity="1" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id="cc-mask-x" maskUnits="userSpaceOnUse" x="0" y="400" width={STAGE.width} height="840">
          <rect x="0" y="400" width={STAGE.width} height="840" fill="url(#cc-fade-x)" />
        </mask>
        <mask id="cc-mask-y" maskUnits="userSpaceOnUse" x="0" y="430" width={STAGE.width} height="780">
          <rect x="0" y="430" width={STAGE.width} height="780" fill="url(#cc-fade-y)" />
        </mask>
        <filter id="cc-glow" x="-200%" y="-50%" width="500%" height="200%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>

      <g ref={fadeRef}>
        {/* thin muted grid */}
        <g mask="url(#cc-mask-x)" stroke="#ffffff" strokeOpacity="0.07" strokeWidth="1.5">
          {GRID_Y.map((gy) => (
            <line key={gy} x1="0" x2={STAGE.width} y1={gy} y2={gy} />
          ))}
        </g>
        <g mask="url(#cc-mask-x)">
          <g mask="url(#cc-mask-y)">
            {/* soft glow under the active candle */}
            <rect
              ref={glowRef}
              className="candle-chart__glow"
              x="-100"
              y="0"
              width={BODY_W + 6}
              height="0"
              rx={(BODY_W + 6) / 2}
              filter="url(#cc-glow)"
            />
            {candles.map((c, i) => (
              <g
                key={i}
                style={{ display: 'none' }}
                ref={(el) => {
                  slots.current[i].g = el;
                }}
              >
                <line
                  ref={(el) => {
                    slots.current[i].wick = el;
                  }}
                  className="candle-chart__wick"
                  x1="0"
                  x2="0"
                  strokeWidth={WICK_W}
                  strokeLinecap="round"
                />
                <rect
                  ref={(el) => {
                    slots.current[i].body = el;
                  }}
                  x={-BODY_W / 2}
                  width={BODY_W}
                  rx={BODY_W / 2}
                  fill={finals[i].close >= c.open ? GREEN : RED}
                />
              </g>
            ))}
          </g>
        </g>
      </g>
    </svg>
  );
}
