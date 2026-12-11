/**
 * Single source of time for the Hero Challenge attract loop.
 *
 * Every animated part of the cycle (drum timer, price chart, mascot pose)
 * reads the same `Frame` emitted from one requestAnimationFrame loop, so they
 * can never drift apart. Ambient decoration (breathing, coin glint) is the
 * only thing driven by plain CSS animations.
 */

export const TIMING = {
  /** Mascot starts the switch to the thumbs-up pose (ms from cycle start). */
  likeAt: 6_000,
  /** Real countdown length, 00:15 → 00:00. The mascot returns to "hold" here. */
  countdown: 15_000,
  /** Final pause at 00:00 (chart stopped) before the reset. */
  result: 1_500,
  /** Return-to-start transition (chart fades, drums roll back to 00:15). */
  reset: 800,
  /** Duration of one mechanical digit change; it lands exactly on the second boundary. */
  digitRoll: 260,
  /** Drums roll 00:00 → 00:15 during reset. */
  resetRoll: 620,
  /** Chart fade-out during reset. */
  chartFade: 420,
} as const;

export const CYCLE_MS = TIMING.countdown + TIMING.result + TIMING.reset;
export const RESULT_START = TIMING.countdown;
export const RESET_START = TIMING.countdown + TIMING.result;

export type Phase = 'countdown' | 'result' | 'reset';

export interface Frame {
  /** ms since the start of the current cycle, 0 ≤ t < CYCLE_MS */
  t: number;
  phase: Phase;
  /** cycle counter since start(); increments on every loop */
  cycle: number;
}

export function phaseAt(t: number): Phase {
  if (t < RESULT_START) return 'countdown';
  if (t < RESET_START) return 'result';
  return 'reset';
}

type FrameListener = (f: Frame) => void;
type PhaseListener = (phase: Phase, f: Frame) => void;

export class CycleClock {
  private origin = 0;
  private raf = 0;
  private running = false;
  private cycle = 0;
  private lastPhase: Phase | null = null;
  private lastFrame: Frame = { t: 0, phase: 'countdown', cycle: 0 };
  private frameListeners = new Set<FrameListener>();
  private phaseListeners = new Set<PhaseListener>();

  get isRunning() {
    return this.running;
  }

  get frame(): Frame {
    return this.lastFrame;
  }

  /** Start a fresh cycle (optionally from an offset, used by dev tooling). */
  start(fromMs = 0) {
    cancelAnimationFrame(this.raf);
    this.origin = performance.now() - fromMs;
    this.cycle = 0;
    this.lastPhase = null;
    this.running = true;
    this.tick(performance.now());
  }

  /** Freeze on the current frame (e.g. while the game scenario is open). */
  pause() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  /** Jump inside the current cycle (dev / QA only). */
  seek(ms: number) {
    this.origin = performance.now() - ms;
    if (!this.running) this.emit(performance.now());
  }

  onFrame(fn: FrameListener) {
    this.frameListeners.add(fn);
    fn(this.lastFrame);
    return () => void this.frameListeners.delete(fn);
  }

  onPhase(fn: PhaseListener) {
    this.phaseListeners.add(fn);
    return () => void this.phaseListeners.delete(fn);
  }

  private tick = (now: number) => {
    if (!this.running) return;
    this.emit(now);
    this.raf = requestAnimationFrame(this.tick);
  };

  private emit(now: number) {
    let t = now - this.origin;
    if (t < 0) t = 0;
    while (t >= CYCLE_MS) {
      this.origin += CYCLE_MS;
      t -= CYCLE_MS;
      this.cycle += 1;
    }
    const frame: Frame = { t, phase: phaseAt(t), cycle: this.cycle };
    this.lastFrame = frame;
    if (frame.phase !== this.lastPhase) {
      this.lastPhase = frame.phase;
      this.phaseListeners.forEach((fn) => fn(frame.phase, frame));
    }
    this.frameListeners.forEach((fn) => fn(frame));
  }
}

/* ---------- shared easing helpers ---------- */

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export const easeInOutCubic = (x: number) =>
  x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

/** Smooth roll with a small overshoot that settles — reads as a mechanical detent. */
export const easeOutBackSoft = (x: number) => {
  const over = 0.035;
  return x < 0.75
    ? (1 + over) * easeInOutCubic(x / 0.75)
    : 1 + over - over * easeInOutCubic((x - 0.75) / 0.25);
};
