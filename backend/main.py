"""FastAPI application for the FX Simulator backend."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from backend.config import APP_NAME, APP_VERSION, CORS_ORIGINS, DISCLAIMER, SIMULATION_WARNING
from backend.docs_service import DocsService
from backend.engine.backtest import run_backtest
from backend.engine.game import ChartGameStore
from backend.engine.indicators import compute_indicators
from backend.engine.montecarlo import run_montecarlo
from backend.engine.paper import PaperTradingStore
from backend.news.service import NewsService, parse_since
from backend.providers.base import ProviderError
from backend.providers.registry import MarketDataService, normalize_pair
from backend.schemas import (
    BacktestRequest,
    BacktestResponse,
    CalendarResponse,
    DocDetailResponse,
    DocsListResponse,
    GameRevealRequest,
    GameRevealResponse,
    GameRoundRequest,
    GameRoundResponse,
    GameStatsResponse,
    HistoryResponse,
    InstrumentsResponse,
    LatestRatesResponse,
    MetaResponse,
    MonteCarloRequest,
    MonteCarloResponse,
    NewsCategory,
    NewsImpact,
    NewsResponse,
    NewsSourcesResponse,
    OHLCBar,
    PaperOpenRequest,
    PaperPortfolioResponse,
    ProvidersStatusResponse,
)

app = FastAPI(
    title=APP_NAME,
    version=APP_VERSION,
    description=(
        "Educational forex & precious metals (XAU/XAG/XPT) simulator, "
        "no-lookahead backtester, seeded Monte Carlo engine, and chart-reading practice API. "
        f"{DISCLAIMER}"
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Default service singletons (overridable on app.state in tests)
app.state.market = MarketDataService()
app.state.paper = PaperTradingStore()
app.state.game = ChartGameStore()
app.state.docs = DocsService()
app.state.news = NewsService()


def _market() -> MarketDataService:
    return app.state.market


def _paper() -> PaperTradingStore:
    return app.state.paper


def _game() -> ChartGameStore:
    return app.state.game


def _docs() -> DocsService:
    return app.state.docs


def _news() -> NewsService:
    return app.state.news


@app.get("/api/meta", response_model=MetaResponse, tags=["meta"])
async def get_meta() -> MetaResponse:
    return MetaResponse(
        app_name=APP_NAME,
        version=APP_VERSION,
        disclaimer=DISCLAIMER,
        simulation_warning=SIMULATION_WARNING,
        supported_intervals=["1d", "1h", "15m", "5m"],
        asset_classes=["fx", "metal"],
        providers=["frankfurter", "open_er_api", "gold_api", "yfinance"],
    )


@app.get("/api/instruments", response_model=InstrumentsResponse, tags=["market"])
async def get_instruments(
    asset_class: str | None = Query(None, pattern="^(fx|metal)$"),
) -> InstrumentsResponse:
    return await _market().get_instruments(asset_class=asset_class)


@app.get("/api/providers/status", response_model=ProvidersStatusResponse, tags=["market"])
async def get_providers_status() -> ProvidersStatusResponse:
    return await _market().get_providers_status()


@app.get("/api/rates/latest", response_model=LatestRatesResponse, tags=["market"])
async def get_latest_rates(
    base: str = Query("USD", min_length=3, max_length=3),
    symbols: str | None = Query(
        None,
        description=(
            "Comma-separated quote symbols, e.g. EUR,GBP,JPY,XAU,XAG,XPT. "
            "ALL (case-insensitive) returns every instrument; omit for the default set. "
            "Use a six-letter pair such as USDALL for the Albanian lek only."
        ),
    ),
    include: str | None = Query(
        None,
        description=(
            "Optional comma-separated extras: change, sparkline. "
            "Both use cached daily closes; omitted extras are null."
        ),
    ),
) -> LatestRatesResponse:
    sym_list = [s.strip().upper() for s in symbols.split(",") if s.strip()] if symbols else None
    extras = {s.strip().lower() for s in (include or "").split(",") if s.strip()}
    unknown = extras - {"change", "sparkline"}
    if unknown:
        raise HTTPException(
            status_code=422,
            detail=f"Unknown include value(s): {', '.join(sorted(unknown))}. "
            "Use 'change' and/or 'sparkline'.",
        )
    try:
        result = await _market().get_latest_rates(base=base.upper(), symbols=sym_list)
        if extras:
            result = await _market().include_trends(result, extras)
        return result
    except ProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/history", response_model=HistoryResponse, tags=["market"])
async def get_history(
    pair: str = Query("EURUSD", min_length=6, max_length=7),
    interval: str = Query("1d", pattern="^(1d|1h|15m|5m)$"),
    start: str | None = Query(None, description="YYYY-MM-DD"),
    end: str | None = Query(None, description="YYYY-MM-DD"),
    limit: int = Query(250, ge=10, le=2000),
    include_indicators: bool = Query(False),
) -> HistoryResponse:
    try:
        clean_pair, _, _ = normalize_pair(pair)
        res = await _market().get_history(
            pair=clean_pair, interval=interval, start=start, end=end, limit=limit
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except ProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    indicators = compute_indicators(res.bars) if include_indicators else None
    return HistoryResponse(
        data_source=res.data_source,
        delayed=res.delayed,
        delay_note=res.delay_note,
        as_of=res.as_of,
        simulated=False,
        pair=clean_pair,
        interval=interval,
        is_proxy=res.is_proxy,
        proxy_note=res.proxy_note,
        bars=[OHLCBar(**b) for b in res.bars],
        indicators=indicators,
    )


@app.post("/api/backtest", response_model=BacktestResponse, tags=["simulation"])
async def run_backtest_endpoint(payload: BacktestRequest) -> BacktestResponse:
    try:
        clean_pair, _, _ = normalize_pair(payload.pair)
        hist = await _market().get_history(
            pair=clean_pair,
            interval=payload.interval,
            start=payload.start,
            end=payload.end,
        )
        return run_backtest(
            hist.bars,
            payload,
            data_source=hist.data_source,
            delayed=hist.delayed,
            delay_note=hist.delay_note,
            as_of=hist.as_of,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except ProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/api/montecarlo", response_model=MonteCarloResponse, tags=["simulation"])
async def run_montecarlo_endpoint(payload: MonteCarloRequest) -> MonteCarloResponse:
    try:
        clean_pair, _, _ = normalize_pair(payload.pair)
        now = datetime.now(UTC)
        end_str = now.strftime("%Y-%m-%d")
        start_str = (now - timedelta(days=payload.lookback_days)).strftime("%Y-%m-%d")
        hist = await _market().get_history(
            pair=clean_pair,
            interval=payload.interval,
            start=start_str,
            end=end_str,
        )
        return run_montecarlo(
            hist.bars,
            payload,
            data_source=hist.data_source,
            delayed=hist.delayed,
            delay_note=hist.delay_note,
            as_of=hist.as_of,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except ProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/paper/portfolio", response_model=PaperPortfolioResponse, tags=["paper"])
async def get_paper_portfolio(
    account_id: str = Query("default", min_length=1, max_length=64),
) -> PaperPortfolioResponse:
    return await _paper().get_portfolio(account_id, _market())


@app.post("/api/paper/positions", response_model=PaperPortfolioResponse, tags=["paper"])
async def open_paper_position(payload: PaperOpenRequest) -> PaperPortfolioResponse:
    try:
        return await _paper().open_position(payload, _market())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except ProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post(
    "/api/paper/positions/{position_id}/close",
    response_model=PaperPortfolioResponse,
    tags=["paper"],
)
async def close_paper_position(
    position_id: str,
    account_id: str = Query("default", min_length=1, max_length=64),
) -> PaperPortfolioResponse:
    try:
        return await _paper().close_position(account_id, position_id, _market())
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/api/paper/reset", response_model=PaperPortfolioResponse, tags=["paper"])
async def reset_paper_portfolio(
    account_id: str = Query("default", min_length=1, max_length=64),
    starting_balance: float = Query(10000.0, gt=0.0),
) -> PaperPortfolioResponse:
    return await _paper().reset_account(account_id, starting_balance, _market())


@app.post("/api/game/round", response_model=GameRoundResponse, tags=["game"])
async def start_game_round(payload: GameRoundRequest) -> GameRoundResponse:
    try:
        clean_pair, _, _ = normalize_pair(payload.pair)
        now = datetime.now(UTC)
        end_str = now.strftime("%Y-%m-%d")
        lookback_days = 730 if payload.interval == "1d" else 60
        start_str = (now - timedelta(days=lookback_days)).strftime("%Y-%m-%d")
        hist = await _market().get_history(
            pair=clean_pair,
            interval=payload.interval,
            start=start_str,
            end=end_str,
        )
        return _game().create_round(
            hist.bars,
            payload,
            data_source=hist.data_source,
            delayed=hist.delayed,
            delay_note=hist.delay_note,
            as_of=hist.as_of,
            is_proxy=hist.is_proxy,
            proxy_note=hist.proxy_note,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except ProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/api/game/reveal", response_model=GameRevealResponse, tags=["game"])
async def reveal_game_round(payload: GameRevealRequest) -> GameRevealResponse:
    try:
        return _game().reveal_round(payload)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/game/stats", response_model=GameStatsResponse, tags=["game"])
async def get_game_stats(
    user_id: str = Query("default", min_length=1, max_length=64),
) -> GameStatsResponse:
    return _game().get_stats(user_id)


@app.get("/api/docs", response_model=DocsListResponse, tags=["docs"])
async def list_docs(
    category: str | None = Query(
        None,
        description="Optional filter: 'Learn' / 'learn' or 'Market drivers' / 'market-drivers'.",
    ),
) -> DocsListResponse:
    try:
        return _docs().list_docs(category=category)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.get("/api/docs/{slug}", response_model=DocDetailResponse, tags=["docs"])
async def get_doc(slug: str) -> DocDetailResponse:
    try:
        return _docs().get_doc(slug)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/health", tags=["meta"])
async def health() -> dict[str, str]:
    return {"status": "ok", "time": datetime.now(UTC).isoformat()}


@app.get("/api/news", response_model=NewsResponse, tags=["news"])
async def get_news(
    instrument: str | None = Query(
        None, description="Pair such as EURUSD or XAUUSD, or a currency such as JPY.", max_length=12
    ),
    category: NewsCategory | None = Query(None),
    impact: NewsImpact | None = Query(None),
    source: str | None = Query(None, description="Provider id (e.g. fed, gdelt) or source name."),
    since: str | None = Query(None, description="ISO-8601 date or datetime; keep newer items."),
    limit: int = Query(50, ge=1, le=200),
    q: str | None = Query(None, description="Case-insensitive text search in title and summary."),
    refresh: bool = Query(
        False, description="Bypass fresh caches (still subject to provider limits)."
    ),
    include_routine: bool | None = Query(
        None,
        description=(
            "Include routine central-bank items. The unfiltered view excludes them by default; "
            "filtered views include them unless this is false."
        ),
    ),
) -> NewsResponse:
    try:
        since_utc = parse_since(since)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    try:
        return await _news().get_news(
            instrument=instrument,
            category=category,
            impact=impact,
            source=source,
            since=since_utc,
            limit=limit,
            q=q,
            refresh=refresh,
            include_routine=include_routine,
        )
    except ProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/news/calendar", response_model=CalendarResponse, tags=["news"])
async def get_news_calendar(
    currency: str | None = Query(None, description="Currency code or comma-separated codes."),
    impact: str | None = Query(
        None,
        pattern="^(high|med|low|holiday)(,(high|med|low|holiday))*$",
        description="Impact level or comma-separated levels, e.g. high,med.",
    ),
    refresh: bool = Query(False),
    range_: Literal["this_week", "next_week", "both"] = Query(
        "both", alias="range", description="Calendar week: this_week, next_week, or both."
    ),
) -> CalendarResponse:
    try:
        return await _news().get_calendar(
            currency=currency, impact=impact, refresh=refresh, range_=range_
        )
    except ProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/news/sources", response_model=NewsSourcesResponse, tags=["news"])
async def get_news_sources() -> NewsSourcesResponse:
    return _news().sources()
