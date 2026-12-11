import { useEffect, useRef } from 'react';
import {
  CycleClock,
  Frame,
  RESET_START,
  TIMING,
  clamp01,
  easeInOutCubic,
  easeOutBackSoft,
} from './clock';

/** Row height of one digit on the drum and visible window height (artboard px). */
const ROW = 64;
const WINDOW = 99; // 111 capsule − 2 × 6 rim
/** Strip rows from top to bottom: 11, 10, …, 0, -1  (labels are value mod 10). */
const TOP_VALUE = 11;
const STRIP_VALUES = Array.from({ length: 13 }, (_, i) => TOP_VALUE - i);

const mod = (v: number, m: number) => ((v % m) + m) % m;

/**
 * Continuous counter value for the current frame. Integer values are the
 * sharp resting states; fractional values are drums mid-roll.
 */
export function timerValue(f: Frame, reduced: boolean): number {
  if (f.phase === 'countdown') {
    const remaining = TIMING.countdown - f.t;
    if (reduced) return Math.ceil(remaining / 1000);
    if (remaining <= 0) return 0;
    // The roll k+1 → k runs in the last `digitRoll` ms before the boundary,
    // so the drum rests on k exactly when k seconds remain.
    const k = Math.ceil(remaining / 1000) - 1;
    const intoRoll = 1 - clamp01((remaining - k * 1000) / TIMING.digitRoll);
    return k + 1 - easeOutBackSoft(intoRoll);
  }
  if (f.phase === 'result') return 0;
  // reset: roll back up 00:00 → 00:15
  const p = clamp01((f.t - RESET_START) / TIMING.resetRoll);
  if (reduced) return p > 0.5 ? 15 : 0;
  return 15 * easeInOutCubic(p);
}

/** Odometer mapping: the tens drum only moves while the units drum passes 9 → 0. */
export function drumPositions(value: number): [number, number] {
  const units = mod(value, 10);
  const tens = Math.floor(value / 10) + Math.max(0, units - 9);
  return [tens, units];
}

function stripOffset(position: number) {
  // centre of row for `position` aligned with the window centre
  return WINDOW / 2 - ((TOP_VALUE - position) * ROW + ROW / 2);
}

function Drum({ stripRef, initial }: { stripRef?: React.Ref<HTMLDivElement>; initial: number }) {
  return (
    <div className="drum">
      <div
        className="drum__strip"
        ref={stripRef}
        style={{ transform: `translate3d(0, ${stripOffset(initial)}px, 0)` }}
      >
        {STRIP_VALUES.map((v) => (
          <span className="drum__digit" key={v} style={{ height: ROW }}>
            {mod(v, 10)}
          </span>
        ))}
      </div>
    </div>
  );
}

interface Props {
  clock: CycleClock;
  reduced: boolean;
}

export function DrumTimer({ clock, reduced }: Props) {
  const tensRef = useRef<HTMLDivElement>(null);
  const unitsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let last: [number, number] = [NaN, NaN];
    return clock.onFrame((f) => {
      const pos = drumPositions(timerValue(f, reduced));
      const refs = [tensRef.current, unitsRef.current];
      pos.forEach((p, i) => {
        const el = refs[i];
        if (!el) return;
        if (p === last[i]) {
          // resting drum: keep it sharp, never re-render a static digit
          if (el.style.filter) el.style.filter = '';
          return;
        }
        const speed = Number.isNaN(last[i]) ? 0 : Math.abs(p - last[i]);
        el.style.transform = `translate3d(0, ${stripOffset(p).toFixed(2)}px, 0)`;
        // faint vertical motion blur only while a drum is moving fast
        el.style.filter = speed > 0.04 && !reduced ? `blur(${Math.min(1.4, speed * 6).toFixed(2)}px)` : '';
      });
      last = pos;
    });
  }, [clock, reduced]);

  return (
    <div className="drum-timer" role="img" aria-label="15 second countdown timer">
      <div className="drum-timer__window" aria-hidden="true">
        <Drum initial={0} />
        <span className="drum-timer__sep" />
        <Drum initial={0} />
        <span className="drum-timer__colon">:</span>
        <Drum initial={1} stripRef={tensRef} />
        <span className="drum-timer__sep" />
        <Drum initial={5} stripRef={unitsRef} />
        <span className="drum-timer__shade" />
      </div>
    </div>
  );
}
