# FX Simulator API Contract

- **Base URL (local dev):** `http://localhost:8000`
- **OpenAPI Spec (source of truth):** `backend/openapi.json`
- **Offline Mock Fixtures:** `backend/fixtures/*.json`
- **CORS:** Enabled for Vite dev/preview servers (`localhost:5173`, `127.0.0.1:5173`, `localhost:4173`, `localhost:3000`).

## Provenance & Honesty Metadata

Every market-data and simulation response includes:
- `data_source` (`string`): provider name (e.g. `"open_er_api"`, `"frankfurter"`, `"gold_api"`, `"yfinance"`).
- `delayed` (`boolean`): `true` whenever data is delayed, EOD/reference, or futures-proxy priced.
- `delay_note` (`string`): human-readable delay/proxy disclosure to show as a badge in the UI.
- `as_of` (`string`): ISO-8601 UTC timestamp of the underlying data.
- `simulated` (`boolean`): `true` for Monte Carlo responses, `false` for historical/live feeds.
- `disclaimer` (`string`): prominent educational-only / risk-of-loss disclaimer (also on `GET /api/meta`).

## Endpoints

| Method | Path | Fixture | Purpose |
|---|---|---|---|
| `GET` | `/api/meta` | `meta.json` | App metadata, disclaimer, simulation warning, supported intervals |
| `GET` | `/api/instruments` | `instruments.json` | Supported FX pairs (USD vs world currencies) & metals (XAU, XAG, XPT) with proxy flags |
| `GET` | `/api/providers/status` | `providers_status.json` | Live health & latency of each keyless provider |
| `GET` | `/api/rates/latest` | `rates_latest.json` | Latest rates for `base` (default `USD`) & comma-separated `symbols` |
| `GET` | `/api/history` | `history.json` | Historical OHLC bars (`pair`, `interval`, `start`, `end`, `limit`, `include_indicators`) |
| `POST` | `/api/backtest` | `backtest.json` | No-lookahead strategy backtest (SMA crossover, RSI, breakout, or manual) |
| `POST` | `/api/montecarlo` | `montecarlo.json` | Seeded Monte Carlo (block bootstrap, GBM, GARCH-lite), clearly labeled `simulated: true` |
| `GET` | `/api/paper/portfolio` | `paper_portfolio.json` | Forward paper trading portfolio marked to market on live rates |
| `POST` | `/api/paper/positions` | `paper_portfolio.json` | Open a paper position; returns updated portfolio |
| `POST` | `/api/paper/positions/{position_id}/close` | `paper_portfolio.json` | Close an open paper position at live market price; returns updated portfolio |
| `POST` | `/api/paper/reset` | `paper_portfolio.json` | Reset a paper account to starting balance |
| `POST` | `/api/game/round` | `game_round.json` | Start hidden-cutoff candlestick replay round (zero date/future leakage) |
| `POST` | `/api/game/reveal` | `game_reveal.json` | Submit prediction + evidence checklist, reveal outcome & score |
| `GET` | `/api/game/stats` | `game_stats.json` | Per-user accuracy, streaks, calibration, per-pair & per-evidence stats |
| `GET` | `/api/docs` | `docs_list.json` | List of learning guides |
| `GET` | `/api/docs/{slug}` | `doc_detail.json` | Single learning guide in Markdown |

## Important Engine Guarantees

1. **No Lookahead:** Signals computed on bar `t` close are filled at bar `t+1` open.
2. **Conservative Same-Bar Ordering:** If both stop-loss and take-profit lie inside the same bar's `[low, high]`, stop-loss triggers first.
3. **Metals Proxy Labeling:** Intraday/historical OHLC for XAU/XAG/XPT from `yfinance` uses COMEX/NYMEX futures proxies (`GC=F`, `SI=F`, `PL=F`), flagged via `is_proxy: true` and `proxy_note`. Live spot metals quotes come from `gold_api`.
4. **Game No-Leakage:** `/api/game/round` returns `AnonymousBar` objects indexed `0..N-1` with real timestamps stripped; dates are revealed only in `/api/game/reveal`.
5. **Error Format:** Standard FastAPI `{"detail": "..."}` JSON with HTTP 400/404/422/502/503 status codes.
