"""Shared pytest fixtures for the FX Simulator test suite."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import numpy as np
import pytest


def make_synthetic_bars(
    n: int = 120,
    start_price: float = 1.0800,
    drift: float = 0.0002,
    vol: float = 0.004,
    seed: int = 123,
) -> list[dict[str, Any]]:
    """Generate realistic synthetic daily OHLC bars for deterministic tests."""
    rng = np.random.default_rng(seed)
    base_dt = datetime(2025, 1, 2, tzinfo=UTC)
    bars: list[dict[str, Any]] = []
    price = start_price
    for i in range(n):
        ret = drift + vol * float(rng.standard_normal())
        o = price
        c = max(0.01, o * float(np.exp(ret)))
        spread = abs(c - o) + o * vol * 0.5
        h = max(o, c) + spread * 0.4
        lo = max(0.005, min(o, c) - spread * 0.4)
        ts = (base_dt + timedelta(days=i)).strftime("%Y-%m-%dT00:00:00Z")
        bars.append(
            {
                "timestamp": ts,
                "open": round(o, 6),
                "high": round(h, 6),
                "low": round(lo, 6),
                "close": round(c, 6),
                "volume": 1000.0,
            }
        )
        price = c
    return bars


@pytest.fixture
def sample_bars() -> list[dict[str, Any]]:
    return make_synthetic_bars(150, start_price=1.08, seed=7)
