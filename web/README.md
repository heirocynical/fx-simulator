# fx-simulator Web Frontend

React + TypeScript + Tailwind CSS v4 frontend for **fx-simulator** — an educational forex and precious-metals prediction, strategy replay, Monte Carlo simulation, and chart-reading practice app.

> **Disclaimer:** Educational and research simulation only. Not financial advice. Past performance and simulated outcomes do not guarantee future results.

## Quick Start

```bash
cd web
npm ci
npm run dev      # starts Vite on http://localhost:5173 with /api proxied to http://127.0.0.1:8000
```

## Verification & Capture

```bash
npm run lint          # oxlint static checks
npm test              # Vitest unit tests
npm run build         # TypeScript check + production Vite bundle
npm run test:e2e      # Playwright smoke tests (all routes, 320px overflow, 0 external requests, theme toggle)
npm run privacy-scan  # Verify no credentials, account numbers, or broker order code
npm run capture       # Save dark + light PNG screenshots to /workspace/fx-simulator-preview/
```

## API Contract Consumption

The UI consumes Artemis's FastAPI backend under `/api` via a typed client interface in `src/api/client.ts` and draft types in `src/api/types.ts` (to be aligned/generated from `backend/openapi.json` once committed).

### Mode Switching (Config Only)
- **Offline Mock Mode (default in static builds & tests):** Set `VITE_API_MODE=mock` (or omit when no backend is running). Uses a deterministic, seeded mock adapter (`src/api/mockAdapter.ts`) with realistic synthetic OHLC, rates, backtest, Monte Carlo, paper-trading, practice rounds, and minimal placeholder docs clearly labeled as demo/offline data.
- **Live Backend Mode:** Set `VITE_API_MODE=http` (and optionally `VITE_API_BASE_URL=/api` or `http://localhost:8000/api`). To re-capture screenshots against the live backend in one command:
  ```bash
  VITE_API_MODE=http VITE_API_BASE_URL=http://127.0.0.1:8000/api npm run build && npm run capture
  ```

### Endpoints Consumed
- `GET /api/meta` — disclaimer text, app version, and global provenance metadata
- `GET /api/instruments` — supported FX pairs and metals (`XAUUSD`, `XAGUSD`, `XPTUSD`)
- `GET /api/rates/latest?base=USD` — latest indicative rates, 24h change, sparkline, `as_of`, `delayed`
- `GET /api/history?pair=EURUSD&timeframe=1d|1h|15m&start=&end=` — OHLC candles
- `GET /api/providers/status` — upstream provider health and expected delay
- `POST /api/backtest` — historical strategy replay, trade result, equity & drawdown series
- `POST /api/montecarlo` — N-path Monte Carlo fan percentiles, P&L histogram, probability of loss
- `GET/POST /api/paper/*` — paper-trading session, open/close positions, unrealized/realized P&L
- `GET /api/game/round`, `POST /api/game/reveal`, `GET /api/game/stats` — chart-reading practice rounds, reveal, and stats
- `GET /api/docs`, `GET /api/docs/{slug}` — learning library index and markdown guides (authored in `docs/`)

### Provenance Fields
Every response renders `data_source`, `delayed` (with `delay_note` / expected delay), `as_of`, and `simulated` badges so users always know whether they are viewing delayed indicative rates, simulated paths, or offline demo fixtures.

### Notes / Requests for Artemis
1. Once `backend/openapi.json`, `CONTRACT.md`, and `backend/fixtures/` land, we can run `openapi-typescript` to generate exact types and hydrate `mockAdapter.ts` directly from `backend/fixtures/`.
2. For `GET /api/rates/latest`, including an optional 12-to-24-point `sparkline` array and `change_24h_pct` per quote avoids N+1 `/api/history` calls on the Live Rates Board.
3. For `GET /api/game/round`, returning both `visible_candles` and a `round_id` (keeping hidden future candles server-side until `POST /api/game/reveal`) prevents accidental look-ahead in browser DevTools.
