"""Unit tests for SQLite forward paper trading and zero-leakage chart practice game."""

from __future__ import annotations

import asyncio
import copy
import json
from pathlib import Path

import pytest

from backend.engine.game import ChartGameStore
from backend.engine.paper import PaperTradingStore
from backend.providers.base import DiskCache
from backend.providers.registry import MarketDataService
from backend.schemas import GameRevealRequest, GameRoundRequest, PaperOpenRequest


def test_paper_trading_lifecycle_and_persistence(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    db_path = tmp_path / "paper.db"
    market = MarketDataService(DiskCache(tmp_path / "cache"))

    price_box = {"price": 1.0800}

    async def fake_spot(pair: str, client=None):
        return price_box["price"], "mock_feed", "2026-12-29T16:00:00Z"

    monkeypatch.setattr(market, "get_pair_spot", fake_spot)

    store = PaperTradingStore(db_path)
    p1 = asyncio.run(
        store.open_position(
            PaperOpenRequest(
                account_id="student1",
                pair="EURUSD",
                direction="long",
                units=10000.0,
                leverage=10.0,
                note="test trade",
            ),
            market,
        )
    )
    assert len(p1.open_positions) == 1
    assert p1.margin_used == pytest.approx(1080.0, abs=0.05)

    # Price moves up by 100 pips -> +$100 unrealized P&L
    price_box["price"] = 1.0900
    # Reload fresh store instance to verify SQLite persistence
    store2 = PaperTradingStore(db_path)
    p2 = asyncio.run(store2.get_portfolio("student1", market))
    assert p2.unrealized_pnl == pytest.approx(100.0, abs=0.05)
    assert p2.equity == pytest.approx(10100.0, abs=0.05)

    pos_id = p2.open_positions[0].position_id
    p3 = asyncio.run(store2.close_position("student1", pos_id, market))
    assert len(p3.open_positions) == 0
    assert len(p3.closed_trades) == 1
    assert p3.realized_pnl == pytest.approx(100.0, abs=0.05)
    assert p3.cash_balance == pytest.approx(10100.0, abs=0.05)

    # Reset restores starting balance
    p4 = asyncio.run(store2.reset_account("student1", 5000.0, market))
    assert p4.cash_balance == pytest.approx(5000.0)
    assert len(p4.closed_trades) == 0


def test_game_no_leakage_and_stats(tmp_path: Path, sample_bars: list[dict]) -> None:
    store = ChartGameStore(tmp_path / "game.db")
    req = GameRoundRequest(
        user_id="alice",
        pair="EURUSD",
        interval="1d",
        lookback_bars=40,
        horizon_bars=10,
        include_hints=True,
        seed=77,
    )
    rnd = store.create_round(
        sample_bars,
        req,
        data_source="test",
        delayed=True,
        delay_note="test",
        as_of="2026-12-29T00:00:00Z",
    )

    # 1. Verify NO timestamps or real dates appear in visible_bars
    serialized = json.dumps(rnd.model_dump())
    assert "2025-" not in serialized
    assert "timestamp" not in json.dumps([b.model_dump() for b in rnd.visible_bars])
    assert len(rnd.visible_bars) == 40
    assert rnd.hints is not None
    assert len(rnd.hints.indicators.rsi_14) == 40

    # 2. Verify hints do NOT leak future bars: perturb all bars after cutoff in a second store
    # Using the same seed, cutoff_idx is identical; let's check via round_id independence
    store_b = ChartGameStore(tmp_path / "game_b.db")
    bars_mut = copy.deepcopy(sample_bars)
    # Find cutoff by revealing round 1 first
    rev = store.reveal_round(
        GameRevealRequest(
            round_id=rnd.round_id,
            user_id="alice",
            prediction="up",
            confidence=0.7,
            evidence=["trend", "indicators"],
        )
    )
    cutoff_ts = rev.cutoff_date
    cutoff_idx = next(i for i, b in enumerate(bars_mut) if b["timestamp"] == cutoff_ts)
    for j in range(cutoff_idx + 1, len(bars_mut)):
        bars_mut[j]["open"] *= 2.5
        bars_mut[j]["high"] *= 2.5
        bars_mut[j]["low"] *= 0.2
        bars_mut[j]["close"] *= 2.5

    rnd_b = store_b.create_round(
        bars_mut,
        req,
        data_source="test",
        delayed=True,
        delay_note="test",
        as_of="2026-12-29T00:00:00Z",
    )
    assert [b.model_dump() for b in rnd.visible_bars] == [
        b.model_dump() for b in rnd_b.visible_bars
    ]
    assert rnd.hints.model_dump() == rnd_b.hints.model_dump()

    # 3. Double-reveal must raise ValueError
    with pytest.raises(ValueError, match="already been revealed"):
        store.reveal_round(
            GameRevealRequest(round_id=rnd.round_id, user_id="alice", prediction="down")
        )

    # 4. Stats updated
    stats = store.get_stats("alice")
    assert stats.total_rounds == 1
    assert len(stats.by_pair) == 1
    assert stats.by_pair[0].key == "EURUSD"
    ev_keys = {b.key for b in stats.by_evidence}
    assert ev_keys == {"trend", "indicators"}
