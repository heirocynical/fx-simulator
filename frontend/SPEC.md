# fx-simulator Frontend Specification

## Purpose
`fx-simulator` is an educational forex and precious-metals prediction, backtesting, and chart-reading practice web application. Its goal is to help learners **build skill with measurable practice** through cost-aware historical replay, simulated Monte Carlo risk distributions, forward paper trading, and structured chart-reading drills.

No strategy or practice score guarantees future trading profits. Every simulation, rate feed, and practice module is clearly labeled with its data source, delay status, and simulation status.

## Pages & Routes (Hash Routing)
All routes use hash routing (`createHashRouter`) so the static production bundle works from any origin or static host without server rewrite rules, while supporting route-level code splitting via `React.lazy`.

1. **Home (`/`)** — Product overview pitching *"Build skill with measurable practice"*, live snapshot preview cards, quick navigation to all four modules, engineering transparency notes, and a visible risk & education disclaimer.
2. **Live Rates Board (`/rates`)** — Searchable, sortable board of USD against world currencies (G10 + major emerging markets) plus precious metals (`XAU` Gold, `XAG` Silver, `XPT` Platinum). Features:
   - Instant search and asset-class filter (All, Majors, Crosses/EM, Metals, Favorites)
   - Persistent favorites in `localStorage`
   - 24h change, pip/point spread, inline SVG sparkline
   - Explicit `Delayed / indicative` badge, `as_of` timestamp, and `data_source` label
3. **Strategy Tester (`/tester`)** — Multi-mode strategy workbench with three tabs:
   - **Historical Replay**: Select pair, timeframe, past date/time range, Buy/Sell side, hold duration, position size (lots), leverage, stop-loss (pips) and take-profit (pips). Renders an interactive TradingView Lightweight Charts candlestick replay with play/pause/step/reset controls, entry/exit/SL/TP price lines & markers, P&L summary cards (gross, spread cost, net P&L, ROE, max drawdown, exit reason), equity curve, and drawdown chart.
   - **Monte Carlo (SIMULATED)**: Runs N simulated paths over a chosen horizon with drift/volatility assumptions, rendering a percentile fan chart (P5/P25/P50/P75/P95), P&L distribution histogram, percentile table, and probability-of-loss readout. Explicitly labeled `SIMULATED`.
   - **Future / Paper Trading (SIMULATED)**: Forward paper-trading session on the live/mock tick feed with open positions, unrealized P&L, close controls, and realized trade log.
4. **Chart-Reading Practice Game (`/practice`)** — Interactive candlestick chart where future candles after a cutoff are hidden. The user:
   - Predicts direction (`UP` / `DOWN`) and optional target move (pips)
   - Checks an evidence checklist (Trend structure, Support/Resistance, Candlestick pattern, Momentum/Volatility, Risk-Reward)
   - Triggers an animated reveal (respecting `prefers-reduced-motion`) showing the hidden future candles, outcome feedback, and R-multiple/pip move
   - Tracks progress on a **Progress Dashboard** (overall accuracy, current & best streak, accuracy broken down by evidence checklist item, and recent round history persisted in `localStorage`).
5. **Learning Library (`/learn` and `/learn/:slug`)** — Clean, readable documentation reader fed by `GET /api/docs` and `GET /api/docs/{slug}` (authored by Artemis in `docs/`). Features a guide index, auto-generated Table of Contents with active heading links, reading time, and refined prose typography.
6. **404 Not Found (`*`)** — Clear recovery page linking back to Home and key modules.

## Data Contract & Offline Mode
- Consumes Artemis's FastAPI REST JSON contract under `/api` (proxied to `http://127.0.0.1:8000` in Vite dev mode).
- Source of truth: `backend/openapi.json`, `CONTRACT.md`, and `backend/fixtures/` once committed. Draft TypeScript types live in `web/src/api/types.ts`.
- Every API response carries `data_source`, `delayed` (with `delay_note` / expected delay), `as_of`, and `simulated` where applicable.
- Ships with a deterministic, seeded offline mock adapter (`VITE_API_MODE=mock`, default when backend is unreachable or in static preview) so unit tests, Playwright smoke tests, and screenshot captures work with zero external network calls. Switching to the real backend is a single config toggle (`VITE_API_MODE=http`).

## Performance Budget
- **Initial route JS (gzipped):** <= 120 KB (main entry + React router shell; heavy charting libraries `lightweight-charts` and `recharts` split into lazy-loaded vendor chunks).
- **Total JS across all lazy chunks (gzipped):** <= 350 KB.
- **Total CSS (gzipped):** <= 20 KB.
- **External runtime requests in default mock mode:** 0 (system font stack, inline SVG favicon, zero CDN calls).
- **Layout stability:** Fixed aspect/height containers for charts to prevent CLS; zero horizontal overflow down to 320px viewport width.

## Accessibility & CSS Craft Bar
- Semantic HTML5 landmarks (`header`, `nav`, `main`, `section`, `article`, `aside`, `footer`) and strict heading hierarchy.
- Custom-property design token layer (colors, spacing, radii, fluid typography via `clamp()`) layered cleanly with Tailwind v4.
- CSS Grid, Flexbox, and `@container` queries for adaptive cards and toolbars.
- Dark and light themes initialized from `prefers-color-scheme` with a persistent `localStorage` toggle and a synchronous inline head script to prevent flash of wrong theme (FOWT).
- WCAG 2.2 AA contrast in both themes, visible `:focus-visible` rings, `prefers-reduced-motion` support, and `forced-colors` media query support.
- Keyboard-accessible controls and screen-reader text alternatives (`aria-label`, `sr-only` data summaries) for all charts.

## Non-Goals
- Real-money trading, broker API integration, order routing, or account authentication.
- Financial advice, live trade recommendations, or profit guarantees.
- Server-side rendering or user accounts/databases (local persistence uses `localStorage` only).
