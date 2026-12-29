"""FastAPI endpoint integration tests with mocked market data service."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from backend.engine.game import ChartGameStore
from backend.engine.paper import PaperTradingStore
from backend.main import app
from backend.providers.base import DiskCache, HistoryResult
from backend.providers.registry import MarketDataService
from backend.schemas import (
    Instrument,
    InstrumentsResponse,
    LatestRatesResponse,
    ProviderHealth,
    ProvidersStatusResponse,
    RateQuote,
)
from tests.conftest import make_synthetic_bars


class FakeMarketService(MarketDataService):
    def __init__(self, cache: DiskCache) -> None:
        super().__init__(cache)
        self._bars = make_synthetic_bars(150, start_price=1.08, seed=11)

    async def get_instruments(self, asset_class=None, client=None):
        items = [
            Instrument(
                pair="EURUSD",
                base="EUR",
                quote="USD",
                name="Euro / US Dollar",
                asset_class="fx",
                pip_size=0.0001,
                is_proxy=False,
                providers=["yfinance"],
            ),
            Instrument(
                pair="XAUUSD",
                base="XAU",
                quote="USD",
                name="Gold / US Dollar",
                asset_class="metal",
                pip_size=0.01,
                is_proxy=True,
                proxy_symbol="GC=F",
                proxy_note="Futures proxy",
                providers=["gold_api", "yfinance"],
            ),
        ]
        if asset_class:
            items = [i for i in items if i.asset_class == asset_class]
        return InstrumentsResponse(
            count=len(items), instruments=items, disclaimer="Educational only"
        )

    async def get_providers_status(self, client=None):
        return ProvidersStatusResponse(
            checked_at="2026-12-29T16:00:00Z",
            providers=[
                ProviderHealth(
                    name="frankfurter",
                    url="https://api.frankfurter.dev/v1",
                    status="ok",
                    delay_note="daily",
                    supports=["daily_history"],
                    last_checked="2026-12-29T16:00:00Z",
                    latency_ms=50.0,
                )
            ],
        )

    async def get_latest_rates(self, base="USD", symbols=None, client=None):
        return LatestRatesResponse(
            data_source="mock",
            delayed=True,
            delay_note="mock",
            as_of="2026-12-29T16:00:00Z",
            simulated=False,
            base=base,
            disclaimer="Educational only",
            quotes=[
                RateQuote(
                    pair="USDEUR",
                    base="USD",
                    quote="EUR",
                    rate=0.938,
                    asset_class="fx",
                    data_source="mock",
                    delayed=True,
                    delay_note="mock",
                    as_of="2026-12-29T16:00:00Z",
                )
            ],
        )

    async def get_pair_spot(self, pair, client=None):
        return 1.085, "mock", "2026-12-29T16:00:00Z"

    async def get_history(self, pair, interval="1d", start=None, end=None, limit=None, client=None):
        bars = self._bars[-limit:] if limit else list(self._bars)
        return HistoryResult(
            bars=bars,
            data_source="mock_yf",
            delayed=True,
            delay_note="mock",
            as_of=bars[-1]["timestamp"],
            is_proxy=(pair == "XAUUSD"),
            proxy_note="Futures proxy" if pair == "XAUUSD" else None,
        )


def test_all_api_endpoints_roundtrip(tmp_path: Path) -> None:
    app.state.market = FakeMarketService(DiskCache(tmp_path / "cache"))
    app.state.paper = PaperTradingStore(tmp_path / "paper.db")
    app.state.game = ChartGameStore(tmp_path / "game.db")

    client = TestClient(app)

    assert client.get("/health").status_code == 200

    meta = client.get("/api/meta").json()
    assert "Educational only" in meta["disclaimer"]

    inst = client.get("/api/instruments?asset_class=metal").json()
    assert inst["count"] == 1 and inst["instruments"][0]["is_proxy"] is True

    assert client.get("/api/providers/status").status_code == 200
    assert client.get("/api/rates/latest?base=USD&symbols=EUR").status_code == 200

    hist = client.get(
        "/api/history?pair=EURUSD&interval=1d&limit=50&include_indicators=true"
    ).json()
    assert len(hist["bars"]) == 50
    assert hist["indicators"] is not None

    bt = client.post(
        "/api/backtest",
        json={
            "pair": "EURUSD",
            "interval": "1d",
            "start": "2025-01-02",
            "end": "2025-05-30",
            "strategy": "sma_crossover",
            "hold_bars": 5,
        },
    )
    assert bt.status_code == 200
    assert bt.json()["simulated"] is False

    mc = client.post(
        "/api/montecarlo",
        json={"pair": "EURUSD", "horizon_steps": 15, "num_paths": 100, "seed": 42},
    )
    assert mc.status_code == 200
    assert mc.json()["simulated"] is True

    # Paper trading open -> portfolio -> close
    opened = client.post(
        "/api/paper/positions",
        json={
            "account_id": "u1",
            "pair": "EURUSD",
            "direction": "long",
            "units": 5000,
            "leverage": 10,
        },
    )
    assert opened.status_code == 200
    pos_id = opened.json()["open_positions"][0]["position_id"]
    closed = client.post(f"/api/paper/positions/{pos_id}/close?account_id=u1")
    assert closed.status_code == 200
    assert len(closed.json()["closed_trades"]) == 1

    # Game round -> reveal -> stats
    rnd = client.post("/api/game/round", json={"user_id": "u1", "pair": "EURUSD", "seed": 5})
    assert rnd.status_code == 200
    round_id = rnd.json()["round_id"]
    rev = client.post(
        "/api/game/reveal",
        json={"round_id": round_id, "user_id": "u1", "prediction": "up", "evidence": ["trend"]},
    )
    assert rev.status_code == 200
    stats = client.get("/api/game/stats?user_id=u1")
    assert stats.status_code == 200 and stats.json()["total_rounds"] == 1

    # Docs
    docs = client.get("/api/docs").json()
    assert docs["count"] == 13
    doc = client.get(f"/api/docs/{docs['docs'][0]['slug']}")
    assert doc.status_code == 200 and len(doc.json()["content_markdown"]) > 100
    assert client.get("/api/docs/nonexistent").status_code == 404
