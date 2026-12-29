"""FastAPI application for the FX Simulator backend."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from backend.config import APP_NAME, APP_VERSION, CORS_ORIGINS, DISCLAIMER, SIMULATION_WARNING
from backend.schemas import (
    BacktestRequest,
    BacktestResponse,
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
    raise HTTPException(status_code=501, detail="Not implemented yet")


@app.get("/api/providers/status", response_model=ProvidersStatusResponse, tags=["market"])
async def get_providers_status() -> ProvidersStatusResponse:
    raise HTTPException(status_code=501, detail="Not implemented yet")


@app.get("/api/rates/latest", response_model=LatestRatesResponse, tags=["market"])
async def get_latest_rates(
    base: str = Query("USD", min_length=3, max_length=3),
    symbols: str | None = Query(
        None, description="Comma-separated quote symbols, e.g. EUR,GBP,JPY,XAU,XAG,XPT"
    ),
) -> LatestRatesResponse:
    raise HTTPException(status_code=501, detail="Not implemented yet")


@app.get("/api/history", response_model=HistoryResponse, tags=["market"])
async def get_history(
    pair: str = Query("EURUSD", min_length=6, max_length=6),
    interval: str = Query("1d", pattern="^(1d|1h|15m|5m)$"),
    start: str | None = Query(None, description="YYYY-MM-DD"),
    end: str | None = Query(None, description="YYYY-MM-DD"),
    limit: int = Query(250, ge=10, le=2000),
    include_indicators: bool = Query(False),
) -> HistoryResponse:
    raise HTTPException(status_code=501, detail="Not implemented yet")


@app.post("/api/backtest", response_model=BacktestResponse, tags=["simulation"])
async def run_backtest_endpoint(payload: BacktestRequest) -> BacktestResponse:
    raise HTTPException(status_code=501, detail="Not implemented yet")


@app.post("/api/montecarlo", response_model=MonteCarloResponse, tags=["simulation"])
async def run_montecarlo_endpoint(payload: MonteCarloRequest) -> MonteCarloResponse:
    raise HTTPException(status_code=501, detail="Not implemented yet")


@app.get("/api/paper/portfolio", response_model=PaperPortfolioResponse, tags=["paper"])
async def get_paper_portfolio(
    account_id: str = Query("default", min_length=1, max_length=64),
) -> PaperPortfolioResponse:
    raise HTTPException(status_code=501, detail="Not implemented yet")


@app.post("/api/paper/positions", response_model=PaperPortfolioResponse, tags=["paper"])
async def open_paper_position(payload: PaperOpenRequest) -> PaperPortfolioResponse:
    raise HTTPException(status_code=501, detail="Not implemented yet")


@app.post(
    "/api/paper/positions/{position_id}/close",
    response_model=PaperPortfolioResponse,
    tags=["paper"],
)
async def close_paper_position(
    position_id: str,
    account_id: str = Query("default", min_length=1, max_length=64),
) -> PaperPortfolioResponse:
    raise HTTPException(status_code=501, detail="Not implemented yet")


@app.post("/api/paper/reset", response_model=PaperPortfolioResponse, tags=["paper"])
async def reset_paper_portfolio(
    account_id: str = Query("default", min_length=1, max_length=64),
    starting_balance: float = Query(10000.0, gt=0.0),
) -> PaperPortfolioResponse:
    raise HTTPException(status_code=501, detail="Not implemented yet")


@app.post("/api/game/round", response_model=GameRoundResponse, tags=["game"])
async def start_game_round(payload: GameRoundRequest) -> GameRoundResponse:
    raise HTTPException(status_code=501, detail="Not implemented yet")


@app.post("/api/game/reveal", response_model=GameRevealResponse, tags=["game"])
async def reveal_game_round(payload: GameRevealRequest) -> GameRevealResponse:
    raise HTTPException(status_code=501, detail="Not implemented yet")


@app.get("/api/game/stats", response_model=GameStatsResponse, tags=["game"])
async def get_game_stats(
    user_id: str = Query("default", min_length=1, max_length=64),
) -> GameStatsResponse:
    raise HTTPException(status_code=501, detail="Not implemented yet")


@app.get("/api/docs", response_model=DocsListResponse, tags=["docs"])
async def list_docs() -> DocsListResponse:
    raise HTTPException(status_code=501, detail="Not implemented yet")


@app.get("/api/docs/{slug}", response_model=DocDetailResponse, tags=["docs"])
async def get_doc(slug: str) -> DocDetailResponse:
    raise HTTPException(status_code=501, detail="Not implemented yet")


@app.get("/health", tags=["meta"])
async def health() -> dict[str, str]:
    return {"status": "ok", "time": datetime.now(timezone.utc).isoformat()}
