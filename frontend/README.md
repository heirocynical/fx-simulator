# fx-simulator Web Frontend

React + TypeScript + Tailwind CSS v4 frontend for **fx-simulator** — an educational forex and precious-metals prediction, strategy replay, Monte Carlo simulation, and chart-reading practice app.

> **Disclaimer:** Educational and research simulation only. Not financial advice. Past performance and simulated outcomes do not guarantee future results.

## Quick Start

Start the backend first by following the [main README](../README.md#quickstart). Then, from the repository root:

```bash
cd frontend
npm ci
npm run dev      # starts Vite on http://localhost:5173 and connects to http://localhost:8000/api
```

## Verification & Capture

```bash
npm run lint          # oxlint static checks
npm test              # Vitest unit tests
npm run build         # TypeScript check + production Vite bundle
npm run test:e2e      # Playwright smoke tests (all routes, 320px overflow, 0 external requests, theme toggle)
npm run privacy-scan  # Verify no credentials, account numbers, or broker order code
npm run capture       # Capture screenshots; set CAPTURE_OUT_DIR to choose the output directory
```

## API Contract Consumption

The UI consumes the FastAPI backend under `/api` through a typed client interface in `src/api/client.ts` and types in `src/api/types.ts`. The API definition is in [the contract](../CONTRACT.md) and [the OpenAPI schema](../backend/openapi.json).

### Mode Switching (Config Only)
- **Live Backend Mode (default):** Set `VITE_API_MODE=http` or leave it unset. The frontend connects to `http://localhost:8000/api` by default. Set `VITE_API_BASE_URL` to use another API address, such as `/api` for the development server's proxy.
- **Offline Mock Mode:** Set `VITE_API_MODE=mock`. Uses a deterministic, seeded mock adapter (`src/api/mockAdapter.ts`) with synthetic OHLC data, rates, backtests, Monte Carlo simulations, paper trading, practice rounds, and demo docs.

To capture screenshots of the current design against the live backend:

```bash
VITE_API_MODE=http VITE_API_BASE_URL=http://127.0.0.1:8000/api npm run build
CAPTURE_OUT_DIR=./screenshots node scripts/capture-v2.mjs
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
