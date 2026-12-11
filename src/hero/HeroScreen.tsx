import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CycleClock } from './clock';
import { DrumTimer } from './DrumTimer';
import { LAYOUT, STAGE } from './layout';
import { MASCOT_ASSETS, Mascot } from './Mascot';
import { CandleChart } from './CandleChart';
import { PriceChart } from './PriceChart';
import { StartButton } from './StartButton';
import './hero.css';

/**
 * Background variant for side-by-side review:
 *   /?variant=line     → A, price line (default, also without the parameter)
 *   /?variant=candles  → B, animated candlesticks
 * Mascot, timer, button, sizes and timings are shared; only the chart differs.
 */
export type ChartVariant = 'line' | 'candles';
export function chartVariantFromUrl(search = window.location.search): ChartVariant {
  return new URLSearchParams(search).get('variant') === 'candles' ? 'candles' : 'line';
}

function useReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const fn = () => setReduced(mq.matches);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, []);
  return reduced;
}

/** Uniform fit of the 1080×1920 artboard into the viewport (letterboxed, never distorted). */
function useStageScale() {
  const compute = () => Math.min(window.innerWidth / STAGE.width, window.innerHeight / STAGE.height);
  const [scale, setScale] = useState(compute);
  useLayoutEffect(() => {
    const fn = () => setScale(compute());
    fn();
    window.addEventListener('resize', fn);
    return () => window.removeEventListener('resize', fn);
  }, []);
  return scale;
}

/** Wait for fonts and pose images so the first frame never reflows or pops. */
function useAssetsReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    const images = Object.values(MASCOT_ASSETS).map((src) => {
      const img = new Image();
      img.src = src;
      return img.decode().catch(() => undefined);
    });
    Promise.all([document.fonts.ready, ...images]).then(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, []);
  return ready;
}

interface Props {
  /** True while the game scenario (superpower modal) is open: the loop freezes. */
  paused: boolean;
  /** Called by START CHALLENGE — integration point for the superpower-selection modal. */
  onStart: () => void;
  startButtonRef?: React.Ref<HTMLButtonElement>;
}

export function HeroScreen({ paused, onStart, startButtonRef }: Props) {
  const [clock] = useState(() => new CycleClock());
  const reduced = useReducedMotion();
  const scale = useStageScale();
  const ready = useAssetsReady();
  const wasPaused = useRef(false);
  const [variant] = useState(chartVariantFromUrl);

  useEffect(() => {
    if (!ready) return;
    if (paused) {
      clock.pause();
      wasPaused.current = true;
      return;
    }
    // first start, or returning from the game: always a fresh cycle from 00:15
    const params = new URLSearchParams(window.location.search);
    const from = import.meta.env.DEV && !wasPaused.current ? Number(params.get('t') ?? 0) * 1000 : 0;
    clock.start(from || 0);
    wasPaused.current = false;
    return () => clock.pause();
  }, [clock, paused, ready]);

  // QA hook (dev builds only): window.__hero.clock.seek(ms)
  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as { __hero: unknown }).__hero = { clock };
  }, [clock]);

  const { header, timer } = LAYOUT;

  return (
    <div className="hero-viewport">
      <main
        className="hero-stage"
        data-ready={ready}
        data-paused={paused}
        data-reduced={reduced}
        data-variant={variant}
        style={
          {
            width: STAGE.width,
            height: STAGE.height,
            transform: `translate(-50%, -50%) scale(${scale})`,
            '--stage-scale': scale,
          } as React.CSSProperties
        }
      >
        {variant === 'candles' ? <CandleChart clock={clock} reduced={reduced} /> : <PriceChart clock={clock} />}
        {/* variant B keeps the coin pose all loop; the chart stays behind the mascot (z-index 0 < 1) */}
        <Mascot clock={clock} reduced={reduced} holdOnly={variant === 'candles'} />

        <header className="hero-header" style={{ left: header.left, top: header.top, width: header.width }}>
          <h1 className="hero-title">Hero challenge</h1>
          <p className="hero-subtitle">Will Bitcoin go up or down in 15 seconds?</p>
        </header>

        <div
          className="hero-timer"
          style={{ left: timer.left, top: timer.top, width: timer.width, height: timer.height }}
        >
          <DrumTimer clock={clock} reduced={reduced} />
        </div>

        <StartButton ref={startButtonRef} onStart={onStart} />
      </main>
    </div>
  );
}
