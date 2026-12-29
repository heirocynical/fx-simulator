# FX Simulator

> **Disclaimer:** Educational only, not financial advice. Trading forex and leveraged products carries a high risk of loss. Most retail forex and CFD accounts lose money. No simulator or practice tool can guarantee profitability or trading proficiency.

An educational forex and precious-metals (XAU, XAG, XPT) trading simulator, strategy backtester, Monte Carlo risk explorer, and candlestick chart-reading practice app.

## Screenshots

![Strategy tester showing a historical gold backtest with trades and market news](docs/images/strategy-tester.png)

![Chart-reading practice game with drawing tools](docs/images/practice-game.png)

![Live currency and precious-metals rates board](docs/images/live-rates.png)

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

6. **Market News and Economic Calendar**
   - Headlines from central banks and market-news sources, tagged by affected instrument and impact, with links to the original articles.
   - Filters by instrument, category, impact and source; upcoming economic events; and news markers on the strategy tester chart. The practice game hides news until the round is revealed.

## Quickstart

Requires Python 3.11 or later and Node.js 24. The following commands are for macOS and Linux.

```bash
git clone https://github.com/heirocynical/fx-simulator.git
cd fx-simulator
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt ruff
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

The API runs at http://localhost:8000, with interactive API documentation at http://localhost:8000/docs.

In a second terminal, from the repository root, start the web interface:

```bash
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173. To try the interface without the backend, run `VITE_API_MODE=mock npm run dev` in `frontend/`; it uses synthetic demo data. See the [frontend README](frontend/README.md) for more details.

Run checks from the repository root with the virtual environment activated and `PYTHONPATH=.` set (on macOS and Linux, run `export PYTHONPATH=.`):

```bash
# Run unit tests (mocked network calls)
python -m pytest

# Run optional live provider smoke tests
python -m pytest -m live

# Lint backend & tests
ruff check backend tests

# Lint, test, and build the frontend
cd frontend && npm run lint && npm test && npm run build
```

**Optional:** Add FINNHUB_API_KEY to .env for richer metals and market news (personal use only; Finnhub's terms prohibit redistribution). See [.env.example](.env.example) for the available settings, and export the variables before starting the server.

## Data sources and attribution

Market data: Frankfurter (ECB reference rates), Open ExchangeRate-API (open.er-api.com), gold-api.com, and Yahoo Finance via `yfinance`.

News (`/api/news`, `/api/news/calendar`, `/api/news/sources`) uses headlines, short feed descriptions, and links only. Full articles are never fetched or republished.

| Provider | Source | Notes |
|---|---|---|
| Federal Reserve | https://www.federalreserve.gov/feeds/press_all.xml | Source: Board of Governors of the Federal Reserve System |
| ECB | https://www.ecb.europa.eu/rss/press.html | Source: European Central Bank |
| Bank of England | https://www.bankofengland.co.uk/rss/news | Source: Bank of England |
| Bank of Japan | https://www.boj.or.jp/en/rss/whatsnew.xml | Source: Bank of Japan |
| Swiss National Bank | https://www.snb.ch/public/en/rss/pressrel | Source: Swiss National Bank |
| RBA | https://www.rba.gov.au/rss/rss-cb-media-releases.xml | Source: Reserve Bank of Australia (most site material CC BY 4.0) |
| Bank of Canada | https://www.bankofcanada.ca/content_type/press-releases/feed/ | Source: Bank of Canada |
| CNBC Markets | https://www.cnbc.com/id/15839069/device/rss/rss.html | Source: CNBC. Public RSS; terms are ambiguous about aggregation |
| CNBC Economy | https://www.cnbc.com/id/20910258/device/rss/rss.html | Source: CNBC. Public RSS; terms are ambiguous about aggregation |
| The Silver Institute | https://silverinstitute.org/feed/ | Source: The Silver Institute. Public RSS; terms are ambiguous about aggregation |
| GDELT DOC 2.0 | https://api.gdeltproject.org/api/v2/doc/doc | Source: The GDELT Project. Refreshed in the background; falls back to GDELT's 15-minute data files |
| ForexFactory calendar | https://nfs.faireconomy.media/ff_calendar_thisweek.json | Source: ForexFactory. Cached for 6 hours because the export is rate-limited |
| Finnhub, Alpha Vantage, NewsAPI | optional | Enabled only when `FINNHUB_API_KEY`, `ALPHAVANTAGE_API_KEY`, or `NEWSAPI_KEY` is set. See `.env.example`. Finnhub terms restrict redistribution to personal use |

Not included: FXStreet RSS (terms prohibit redistribution without prior authorization), ForexLive/investingLive RSS (no RSS-specific aggregation allowance found), Kitco and Investing.com RSS (terms restrict reproduction), Yahoo Finance and MarketWatch RSS (robots.txt disallows automated access), Mining.com (HTTP 403), World Gold Council (outdated feed and restricted reuse), and LBMA (no public RSS feed found). The reason for each is also returned by `/api/news/sources` for disabled sources.

## API Contract

See [`CONTRACT.md`](./CONTRACT.md), the OpenAPI schema at [`backend/openapi.json`](./backend/openapi.json), and offline mock fixtures in [`backend/fixtures/`](./backend/fixtures/).

## License

MIT — see [`LICENSE`](./LICENSE).
