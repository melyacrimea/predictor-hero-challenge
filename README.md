# Hero Challenge — attract screen (Predictor by Slotegrator)

Portrait 1080×1920 screen from Figma frame "Hero challenge" (node 5125:9100), scaled uniformly to any screen with letterboxing.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
npm run assets     # regenerate public/assets from design/source (WebP + coin masks)
```

## Structure
- `src/hero/clock.ts` — the one rAF clock that drives the timer, chart and pose (15 s countdown → 1.5 s result → 0.8 s reset).
- `src/hero/DrumTimer.tsx` — mechanical drums with odometer carry; only changing drums move.
- `src/hero/PriceChart.tsx` — prepared trajectory, grid, dashed start level, green/red split.
- `src/hero/Mascot.tsx` — breathing, pose swap aligned on the head, coin glint masked to the coin.
- `src/hero/StartButton.tsx` — vector button + decorative cursor (`pointer-events: none`).
- `src/App.tsx` — `handleStart` / `handleClose`: where the superpower modal plugs in (currently a stub).

## Background variants
- `/?variant=line` (or no parameter) — A, price line (`PriceChart.tsx`).
- `/?variant=candles` — B, animated candlesticks (`CandleChart.tsx`).

## Deploy (GitHub Pages)
Push to `main` → `.github/workflows/pages.yml` builds with `BASE_PATH=/<repo>/` and publishes `dist/`.
Asset URLs use `import.meta.env.BASE_URL`, so the same code works at `/` locally and under `/<repo>/` on Pages.
Links: `https://<user>.github.io/<repo>/?variant=line` and `?variant=candles`.
`design/` (source renders, Figma exports) is git-ignored; `npm run assets` needs it locally.

## Dev QA
- `?t=5.7` starts the first cycle 5.7 s in (dev only).
- `window.__hero.clock.pause() / .seek(ms) / .start()` in the console (dev only).
