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
| `GET` | `/api/docs` | `docs_list.json` | List of learning guides; optional `?category=` filter |
| `GET` | `/api/docs/{slug}` | `doc_detail.json` | Single learning guide in Markdown |

## Latest rates

- Omit `symbols` to get the default set: EUR, GBP, JPY, CHF, CAD, AUD, NZD, MXN, XAU, XAG, XPT.
- `GET /api/rates/latest?symbols=ALL` returns every available instrument (168 with the USD base). The value is case-insensitive.
- Because `ALL` is reserved for this purpose, request only the Albanian lek with a six-letter pair, for example `symbols=USDALL` (or `EURALL` with `base=EUR`). Currencies are returned relative to the requested base, for example `USDEUR` with `base=USD`. Metals are always quoted in USD.
- Changes and sparklines are optional and computed only when requested: `GET /api/rates/latest?symbols=ALL&include=change,sparkline`. Request `include=change` or `include=sparkline` for just one of them. Unknown `include` values return HTTP 422.

| Quote field | Type | Meaning |
|---|---|---|
| `change_24h` | number or null | Last daily close minus the previous daily close, in quote units |
| `change_pct_24h` | number or null | The same change in percent (`1.5` means +1.5%) |
| `sparkline` | number[] or null | Up to 30 recent daily closes, oldest first |
| `sparkline_interval` | string or null | `"1d"` when change or sparkline data is present |
| `sparkline_source` | string or null | `"frankfurter"` or `"yfinance"` |
| `sparkline_is_proxy` | boolean or null | `true` for metals futures data; the UI should disclose this |

These fields are `null` when not requested or when fewer than two daily values are available. Missing trend data does not fail the request. The `24h` fields are approximations: they compare two consecutive observations from the same daily series, not the latest live quote against a point exactly 24 hours earlier. After a weekend or holiday the previous observation can be older, and the latest observation may be from the current day.

They are lazy to keep default requests fast. When requested, the backend fetches one batch of Frankfurter v2 daily rates (falling back to v1) and, if metals are included, one batched yfinance download for all three metals. Metals fall back to Frankfurter v2. The number of upstream requests does not grow with the number of quotes. Results are cached on disk for one hour; failures are cached for two minutes. Fetching has a 12-second overall timeout, with one possible additional fallback for metals-only requests.

`backend/fixtures/rates_latest.json` shows the enriched response (`include=change,sparkline`).

## Chart game

- `/api/game/round` includes `is_proxy` (`boolean`) and `proxy_note` (`string` or `null`) for every instrument. For XAUUSD, XAGUSD, and XPTUSD, and for any other proxy instrument, `is_proxy` is `true` and `proxy_note` explains the source. The UI should display this note. For direct data, the values are `false` and `null`. The note contains no dates. `/api/game/reveal` repeats both fields.
- Only `/api/game/reveal` returns `visible_dates`: timestamps corresponding one-to-one and in order to the round's `visible_bars`. The last entry equals `cutoff_date`. For a round created before this field was added, it is `null`. Existing SQLite databases are migrated automatically.
- `/api/game/round` never returns `visible_dates`, `cutoff_date`, or timestamps on individual bars. Its existing `as_of` field describes the dataset as a whole, not the selected window.
- `backend/fixtures/game_round.json` is a direct FX example; `backend/fixtures/game_round_proxy.json` is a gold example with proxy disclosure.

## Market news

| Method | Path | Fixture | Purpose |
|---|---|---|---|
| `GET` | `/api/news` | `news.json` | Aggregated FX and metals headlines |
| `GET` | `/api/news/calendar` | `news_calendar.json` | This week's and next week's economic calendar events, earliest first |
| `GET` | `/api/news/sources` | `news_sources.json` | News provider status, attribution, and terms notes |

`GET /api/news` query parameters, all optional:

- `instrument`: a six-letter pair (`EURUSD`, `XAUUSD`) or a currency/metal code (`JPY`, `XAU`). A pair matches items tagged with the pair or either leg; a code matches items tagged with that currency or instrument.
- `category`: `central_bank`, `inflation`, `jobs`, `growth`, `trade`, `geopolitics`, `commodities`, `risk_sentiment`, `admin`, or `other`.
- `impact`: `high`, `med`, or `low`.
- `source`: provider id (`fed`, `ecb`, `boe`, `boj`, `snb`, `rba`, `boc`, `cnbc_markets`, `cnbc_economy`, `silver_institute`, `gdelt`, `finnhub`, `alphavantage`, `newsapi`) or source name, case-insensitive.
- `since`: ISO-8601 date or datetime; keeps items published at or after that time.
- `limit`: 1–200, default 50.
- `q`: case-insensitive substring search in title and summary.
- `refresh`: `true` bypasses fresh caches. GDELT ignores this flag and keeps its own cache and cooldown to respect rate limits.
- `include_routine`: `true` includes routine central-bank items; `false` hides them.

Invalid `category`, `impact`, `since`, or `limit` returns HTTP 422.

With no filters, high- and medium-impact items come first, followed by low-impact items; each group is newest first. This default view hides routine items unless `include_routine=true`. Filtered requests return matching items newest first and include routine items unless `include_routine=false`. Routine central-bank notices, schedules, statistical releases, personnel notices, and speeches unrelated to policy are tagged `category=admin`, `impact=low`, and `is_routine=true`.

Each item in `items`:

| Field | Type | Meaning |
|---|---|---|
| `id` | string | Stable 16-character hash of the normalized URL |
| `title` | string | Headline |
| `source` | string | Publisher, e.g. "Bank of England news" or a domain for GDELT |
| `source_url` | string | Publisher homepage |
| `url` | string | Link to the original item |
| `published_at` | string | UTC ISO-8601 ending in `Z` |
| `summary` | string or null | Feed description, HTML stripped, at most ~300 characters; null when the feed has none or it repeats the title |
| `instruments` | string[] | Pairs and metals, e.g. `EURUSD`, `XAU`, `XAUUSD` |
| `currencies` | string[] | Currency and metal codes, e.g. `USD`, `XAU` |
| `category` | string | One of the categories above |
| `impact` | string | `high`, `med`, or `low` |
| `impact_reason` | string or null | Rule that set the impact; null if no rule matched |
| `is_routine` | boolean | True for routine central-bank items |
| `sentiment_hint` | object | `score` (-1 to 1), `label` (`positive`, `negative`, `neutral`), `heuristic: true` |
| `provider` | string | Provider id that supplied the item |

The response also has `count`, `total_matched` (before `limit`), `providers`, `sentiment_disclaimer`, `disclaimer`, and the usual `data_source`, `delayed`, `delay_note`, `as_of`. The top-level `data_source` is a short label built from the providers that answered, such as "7 central-bank feeds + 3 market feeds + GDELT"; the full list remains in `providers`. Each `providers` entry has `provider`, `status` (`ok`, `stale`, `refreshing`, `error`, `timeout`, `disabled`), `items`, `cached`, `error`, `note`, and `fetched_at`. Providers considered but not used are listed with `enabled: false` by `/api/news/sources`, with the reason in `terms_note`. If some providers fail, the response is still HTTP 200 with partial results. If every enabled news provider fails and no stale data exists, it returns HTTP 502.

Tagging is rule-based. Examples: Fed/FOMC/Powell → USD, ECB/Lagarde → EUR, BoJ/Ueda → JPY, gold/bullion → XAU, silver → XAG, platinum → XPT, palladium → XPD, precious metals → XAU/XAG/XPT, LBMA/COMEX → XAU/XAG, oil → CAD and NOK, iron ore → AUD. Central-bank feeds also carry their home currency. Impact is high for central-bank rate decisions, CPI, nonfarm payrolls, wars, and sanctions; medium for other central-bank communication and macro releases; otherwise low.

`GET /api/news/calendar` accepts `currency` (one code or comma-separated codes) and `impact` (`high`, `med`, `low`, `holiday`, or a comma-separated list such as `high,med`), and `range`. `range=this_week` returns the current week, `range=next_week` the following week, and `range=both` (default) merges the two without duplicates. The response includes the selected `range`. If the next-week file is not published, `both` still returns this week's events and reports the next-week error in `providers`. Each event has `id`, `time_utc`, `time_iso` (as published, with offset), `country`, `currency`, `title`, `impact`, `forecast`, `previous`, `actual`, and `source`. The weekly feed does not include `actual`, so it is usually null. `stale: true` means the cached calendar is being served because a refresh failed.

Providers are fetched concurrently with a 15-second overall budget, a 6-second request timeout, and one retry with backoff on 5xx or network errors (429 responses are not retried). Successful news feeds are cached for 15 minutes (one hour for The Silver Institute and GDELT), keyed providers for 30 minutes, and each calendar week for 6 hours. Failures are cached for 5 minutes (one hour for an unavailable next-week calendar), and the last good result is kept for up to 7 days to serve as `stale`.

GDELT refreshes in the background, separately from the other providers, which return without waiting for it. Each refresh sends one combined query covering currencies and precious metals. Requests are at least 6 seconds apart, and a retryable failure gets one retry with jittered backoff. If the DOC API fails, the backend reads GDELT's published 15-minute data files and records this in the provider's `note`. Failed background refreshes cool down for 5 minutes up to about an hour. GDELT's last good result is kept for 14 days. Items are deduplicated by normalized URL (tracking parameters removed) and by near-duplicate titles.

Optional keyed providers are enabled only when `FINNHUB_API_KEY`, `ALPHAVANTAGE_API_KEY`, or `NEWSAPI_KEY` is set; otherwise they are reported as `disabled` and never called. FXStreet and ForexLive/investingLive RSS are not used: FXStreet's terms prohibit redistribution without authorization, and investingLive's terms do not clearly allow aggregation.

## Important Engine Guarantees

1. **No Lookahead:** Signals computed on bar `t` close are filled at bar `t+1` open.
2. **Conservative Same-Bar Ordering:** If both stop-loss and take-profit lie inside the same bar's `[low, high]`, stop-loss triggers first.
3. **Metals Proxy Labeling:** Intraday/historical OHLC for XAU/XAG/XPT from `yfinance` uses COMEX/NYMEX futures proxies (`GC=F`, `SI=F`, `PL=F`), flagged via `is_proxy: true` and `proxy_note`. Live spot metals quotes come from `gold_api`.
4. **Game No-Leakage:** `/api/game/round` returns `AnonymousBar` objects indexed `0..N-1` with real timestamps stripped; dates are revealed only in `/api/game/reveal`.
5. **Error Format:** Standard FastAPI `{"detail": "..."}` JSON with HTTP 400/404/422/502/503 status codes.

## Learning docs navigation

`GET /api/docs` returns every guide sorted by ascending `order`. Each item, and the detail response from `GET /api/docs/{slug}`, includes:

- `category` (`string`): display name of the navigation group, either `"Learn"` or `"Market drivers"`.
- `section` (`string`): stable identifier for the same group, either `"learn"` or `"market-drivers"`.
- `order` (`integer`): existing field; unique across the bundled guides and ascending. Use it to sort guides within each group.

To build a grouped navigation, group items by `category`, show **Learn** before **Market drivers**, and sort each group by `order`. The `08-guide-index` guide lists every guide.

Optional filtering: `GET /api/docs?category=learn` or `GET /api/docs?category=market-drivers`. The parameter also accepts the display names (`Learn`, `Market drivers`), ignoring case. An unknown value returns HTTP 422.

Compatibility: no existing fields or slugs were removed or renamed. Calling `/api/docs` without parameters returns the full list as before, and `01-forex-basics` remains the first guide. Files without a frontmatter `category` default to `Learn`. Markdown frontmatter sets `category: Learn` or `category: Market drivers`; a `section` key is also accepted as a fallback.

Cross-links between guides use relative Markdown links such as `[Docs index](08-guide-index.md)`. The UI can map a link ending in `.md` to the guide whose slug is the filename without the extension (for example, `/learn/08-guide-index`).
