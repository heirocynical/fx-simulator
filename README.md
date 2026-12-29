# FX Simulator

> **Disclaimer:** Educational only, not financial advice. Trading forex and leveraged products carries a high risk of loss. Most retail forex and CFD accounts lose money. No simulator or practice tool can guarantee profitability or trading proficiency.

An educational forex and precious-metals (XAU, XAG, XPT) trading simulator, strategy backtester, Monte Carlo risk explorer, and candlestick chart-reading practice app.

## Features

1. **Pluggable Market Data Layer (Keyless APIs)**
   - **Frankfurter (ECB):** Daily historical and reference fiat exchange rates (`https://api.frankfurter.dev/v1`).
   - **Open ExchangeRate-API:** Latest USD rates across 160+ world currencies (`https://open.er-api.com/v6/latest/USD`).
   - **Gold-API:** Live spot precious metals quotes for XAU, XAG, and XPT (`https://api.gold-api.com/price/{symbol}`).
   - **Yahoo Finance (`yfinance`):** Intraday and historical OHLC bars for FX pairs (`EURUSD=X`, `USDJPY=X`, etc.) and precious metals futures proxies (`GC=F`, `SI=F`, `PL=F`, explicitly labeled as futures proxies).
   - Disk caching with TTLs, exponential backoff, timeouts, automatic fallbacks, and explicit `data_source`, `delayed`, `as_of`, and `simulated` metadata on every response.

2. **No-Lookahead Strategy Backtester**
   - Replays real historical OHLC bars with next-bar open execution.
   - Rule-based strategies (SMA crossover, RSI threshold, Donchian breakout) and manual entry markers.
   - Leverage, stop-loss, take-profit, hold time, spread, commission, slippage, conservative same-bar stop/target ordering, margin-call / liquidation checks, equity curve, drawdown, win rate, profit factor, and exposure.

3. **Forward Paper Trading & Monte Carlo Simulation**
   - **Paper trading:** Open/close positions on live feeds, mark to market, persisted locally in SQLite (`data/paper.db`, gitignored).
   - **Monte Carlo:** Seeded block bootstrap of historical returns, Geometric Brownian Motion (GBM), and GARCH(1,1)-lite paths. Returns sample paths, fan-chart percentiles, P&L distribution, stop/target hit probabilities, and VaR/CVaR — clearly labeled as **SIMULATED**, never a forecast.

4. **Chart-Reading Practice Game**
   - Candlestick replay up to a hidden random cutoff with zero future-bar or date leakage.
   - Predict direction (`up`/`down`) or a price target with an evidence checklist (`trend`, `support_resistance`, `patterns`, `indicators`).
   - Optional indicator hints (SMA/EMA, RSI, MACD, Bollinger, ATR) and candlestick pattern detection (engulfing, doji, hammer).
   - Tracks accuracy over time, streaks, calibration, and per-pair / per-evidence-type stats.

5. **Honest Learning Docs**
   - In-app markdown guides in `docs/`, listed in the [docs index](docs/08-guide-index.md). **Learn** covers forex basics, risk management, position sizing, candlestick patterns, technical and fundamental analysis, trading psychology, and reading an economic calendar. **Market drivers** covers what moves currencies and precious metals.

## Quickstart

```bash
# Run the API server on port 8000
make run

# Run unit tests (mocked network calls)
make test

# Run optional live provider smoke tests
make test-live

# Lint backend & tests
make lint
```

## API Contract

See [`CONTRACT.md`](./CONTRACT.md), the OpenAPI schema at [`backend/openapi.json`](./backend/openapi.json), and offline mock fixtures in [`backend/fixtures/`](./backend/fixtures/).

## License

MIT — see [`LICENSE`](./LICENSE).
