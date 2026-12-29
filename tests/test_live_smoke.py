"""Optional live provider smoke tests (skipped by default; run with pytest -m live)."""

from __future__ import annotations

import asyncio
from pathlib import Path

import pytest

from backend.providers.base import DiskCache
from backend.providers.registry import MarketDataService


@pytest.mark.live
def test_live_providers_smoke(tmp_path: Path) -> None:
    svc = MarketDataService(DiskCache(tmp_path / "live_cache"))
    rates = asyncio.run(svc.get_latest_rates("USD", ["EUR", "JPY", "XAU", "XAG", "XPT"]))
    assert len(rates.quotes) >= 4

    hist = asyncio.run(svc.get_history("EURUSD", interval="1d", limit=30))
    assert len(hist.bars) >= 10

    gold_hist = asyncio.run(svc.get_history("XAUUSD", interval="1d", limit=20))
    assert gold_hist.is_proxy is True
    assert len(gold_hist.bars) >= 10
