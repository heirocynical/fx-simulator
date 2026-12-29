"""Unit tests for seeded Monte Carlo simulation reproducibility and risk sanity."""

from __future__ import annotations

import pytest

from backend.engine.montecarlo import run_montecarlo
from backend.schemas import MonteCarloRequest


@pytest.mark.parametrize("method", ["block_bootstrap", "gbm", "garch_lite"])
def test_montecarlo_reproducibility_and_percentiles(sample_bars: list[dict], method: str) -> None:
    req = MonteCarloRequest(
        pair="EURUSD",
        interval="1d",
        lookback_days=150,
        horizon_steps=20,
        num_paths=300,
        method=method,
        seed=2026,
        direction="long",
        position_size=10000.0,
        initial_capital=10000.0,
        leverage=10.0,
        stop_loss_pct=1.5,
        take_profit_pct=3.0,
    )
    r1 = run_montecarlo(
        sample_bars,
        req,
        data_source="test",
        delayed=True,
        delay_note="test",
        as_of="2026-12-29T00:00:00Z",
    )
    r2 = run_montecarlo(
        sample_bars,
        req,
        data_source="test",
        delayed=True,
        delay_note="test",
        as_of="2026-12-29T00:00:00Z",
    )

    assert r1.simulated is True
    assert "SIMULATED" in r1.simulation_warning
    assert r1.model_dump() == r2.model_dump()

    # Fan chart percentile monotonicity at every step
    assert len(r1.fan_chart) == req.horizon_steps + 1
    for pt in r1.fan_chart:
        assert pt.p5 <= pt.p25 <= pt.p50 <= pt.p75 <= pt.p95

    # VaR / CVaR sanity
    assert r1.var_95 >= 0.0
    assert r1.cvar_95 >= r1.var_95
    assert r1.var_99 >= r1.var_95
    assert r1.cvar_99 >= r1.var_99

    # Different seed produces different sample paths
    req_diff = req.model_copy(update={"seed": 9999})
    r3 = run_montecarlo(
        sample_bars,
        req_diff,
        data_source="test",
        delayed=True,
        delay_note="test",
        as_of="2026-12-29T00:00:00Z",
    )
    assert r3.sample_paths != r1.sample_paths
