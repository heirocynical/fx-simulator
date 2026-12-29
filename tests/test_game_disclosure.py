"""Game rounds disclose proxy data without revealing dates before the reveal."""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.engine.game import ChartGameStore
from backend.main import app
from backend.providers.base import DiskCache, HistoryResult
from backend.providers.yfinance_provider import METAL_PROXIES
from backend.schemas import GameRevealRequest, GameRoundRequest
from tests.conftest import make_synthetic_bars
from tests.test_api import FakeMarketService


@pytest.fixture
def game_api(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    market = FakeMarketService(DiskCache(tmp_path / "cache"))

    async def history(pair, **kwargs):
        ticker_note = METAL_PROXIES.get(pair)
        proxy = ticker_note is not None or pair == "USDCHF"
        note = ticker_note[1] if ticker_note else ("Generic proxy series." if proxy else None)
        return HistoryResult(
            bars=make_synthetic_bars(120),
            data_source="yfinance",
            delayed=True,
            delay_note="Delayed market data.",
            as_of="2025-12-31T00:00:00Z",
            is_proxy=proxy,
            proxy_note=note,
        )

    monkeypatch.setattr(market, "get_history", history)
    monkeypatch.setattr(app.state, "market", market, raising=False)
    store = ChartGameStore(tmp_path / "game.db")
    monkeypatch.setattr(app.state, "game", store, raising=False)
    return TestClient(app), store


@pytest.mark.parametrize("pair", ["XAUUSD", "XAGUSD", "XPTUSD", "USDCHF", "EURUSD"])
def test_round_discloses_proxy_and_only_reveal_has_dates(game_api, pair: str) -> None:
    client, _ = game_api
    bars = make_synthetic_bars(120)
    res = client.post(
        "/api/game/round",
        json={"user_id": "u", "pair": pair, "lookback_bars": 40, "horizon_bars": 5, "seed": 3},
    )
    assert res.status_code == 200
    rnd = res.json()
    assert rnd["is_proxy"] is (pair != "EURUSD")
    if pair in METAL_PROXIES:
        assert rnd["proxy_note"] == METAL_PROXIES[pair][1]
    elif pair == "USDCHF":
        assert rnd["proxy_note"] == "Generic proxy series."
    else:
        assert rnd["proxy_note"] is None

    assert "visible_dates" not in rnd and "cutoff_date" not in rnd
    serialized = json.dumps(rnd)
    for bar in bars:
        assert bar["timestamp"][:10] not in serialized
    # The only timestamp allowed is the common provenance field for the whole dataset.
    without_provenance = {k: v for k, v in rnd.items() if k != "as_of"}
    assert not re.search(r"\d{4}-\d{2}-\d{2}", json.dumps(without_provenance))

    rev = client.post(
        "/api/game/reveal",
        json={"round_id": rnd["round_id"], "user_id": "u", "prediction": "up"},
    )
    assert rev.status_code == 200
    data = rev.json()
    dates = data["visible_dates"]
    assert len(dates) == len(rnd["visible_bars"]) == 40
    assert dates[-1] == data["cutoff_date"]
    assert dates < [b["timestamp"] for b in data["revealed_bars"]]
    start = next(i for i, b in enumerate(bars) if b["timestamp"] == dates[0])
    assert dates == [b["timestamp"] for b in bars[start : start + 40]]
    assert data["is_proxy"] is (pair != "EURUSD")
    assert data["proxy_note"] == rnd["proxy_note"]


def test_existing_database_is_migrated_for_visible_dates(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    store = ChartGameStore(db)
    bars = make_synthetic_bars(120)
    rnd = store.create_round(
        bars,
        GameRoundRequest(pair="XAUUSD", seed=1),
        data_source="yfinance",
        delayed=True,
        delay_note="test",
        as_of="2025-12-31T00:00:00Z",
        is_proxy=True,
        proxy_note="Futures proxy",
    )
    with store._connect() as conn:
        conn.execute("ALTER TABLE rounds DROP COLUMN visible_dates_json")
    migrated = ChartGameStore(db)
    rev = migrated.reveal_round(GameRevealRequest(round_id=rnd.round_id, prediction="down"))
    assert rev.visible_dates is None
    new = migrated.create_round(
        bars,
        GameRoundRequest(pair="EURUSD", seed=1),
        data_source="yfinance",
        delayed=True,
        delay_note="test",
        as_of="2025-12-31T00:00:00Z",
    )
    rev2 = migrated.reveal_round(GameRevealRequest(round_id=new.round_id, prediction="down"))
    assert rev2.visible_dates and len(rev2.visible_dates) == 60
