"""Unit tests for the no-lookahead backtester: P&L, leverage, stop/target ordering, causality."""

from __future__ import annotations

import copy

import pytest

from backend.engine.backtest import compute_pnl_usd, run_backtest
from backend.schemas import BacktestRequest, CostAssumptions, ManualEntry
from tests.conftest import make_synthetic_bars


def test_pnl_math_quote_usd_and_base_usd() -> None:
    # EURUSD long 10,000 units from 1.0800 to 1.0900 -> +$100
    assert compute_pnl_usd("EURUSD", "long", 1.0800, 1.0900, 10000.0) == pytest.approx(100.0)
    assert compute_pnl_usd("EURUSD", "short", 1.0800, 1.0900, 10000.0) == pytest.approx(-100.0)
    # USDJPY long 10,000 USD from 150.00 to 153.00 -> (3/153)*10000 = $196.0784
    assert compute_pnl_usd("USDJPY", "long", 150.0, 153.0, 10000.0) == pytest.approx(
        (3.0 / 153.0) * 10000.0
    )


def test_next_bar_open_fill_and_costs() -> None:
    bars = [
        {
            "timestamp": "2026-01-01T00:00:00Z",
            "open": 1.0000,
            "high": 1.0050,
            "low": 0.9950,
            "close": 1.0000,
        },
        {
            "timestamp": "2026-01-02T00:00:00Z",
            "open": 1.0100,
            "high": 1.0250,
            "low": 1.0090,
            "close": 1.0200,
        },
        {
            "timestamp": "2026-01-03T00:00:00Z",
            "open": 1.0200,
            "high": 1.0250,
            "low": 1.0150,
            "close": 1.0200,
        },
    ]
    req = BacktestRequest(
        pair="EURUSD",
        interval="1d",
        start="2026-01-01",
        end="2026-01-03",
        strategy="manual",
        manual_entries=[ManualEntry(timestamp="2026-01-01", direction="long")],
        hold_bars=1,
        position_size=10000.0,
        initial_capital=10000.0,
        leverage=10.0,
        stop_loss_pct=None,
        take_profit_pct=None,
        costs=CostAssumptions(spread_pips=2.0, commission_per_trade=5.0, slippage_pips=0.0),
    )
    res = run_backtest(
        bars, req, data_source="test", delayed=True, delay_note="test", as_of="2026-01-03T00:00:00Z"
    )
    assert len(res.trades) == 1
    t = res.trades[0]
    # Signal on Jan 1 -> filled at Jan 2 open (1.0100) + half spread (0.0001) = 1.0101
    assert t.entry_time == "2026-01-02T00:00:00Z"
    assert t.entry_price == pytest.approx(1.0101)
    # Exited at Jan 2 close (1.0200) - half spread (0.0001) = 1.0199
    assert t.exit_price == pytest.approx(1.0199)
    # Gross = (1.0200 - 1.0100) * 10000 = $100; spread cost = $2; commission = $5 -> net = $93
    assert t.gross_pnl == pytest.approx(100.0)
    assert t.net_pnl == pytest.approx(93.0)
    assert t.costs_paid == pytest.approx(7.0)


@pytest.mark.parametrize("direction", ["long", "short"])
def test_conservative_same_bar_stop_and_target(direction: str) -> None:
    """When BOTH stop-loss and take-profit lie inside the same bar, stop-loss MUST win."""
    bars = [
        {
            "timestamp": "2026-01-01T00:00:00Z",
            "open": 1.00,
            "high": 1.01,
            "low": 0.99,
            "close": 1.00,
        },
        # Wide bar spanning [0.95, 1.05] hits both 1% SL and 1% TP simultaneously
        {
            "timestamp": "2026-01-02T00:00:00Z",
            "open": 1.00,
            "high": 1.05,
            "low": 0.95,
            "close": 1.00,
        },
    ]
    req = BacktestRequest(
        pair="EURUSD",
        interval="1d",
        start="2026-01-01",
        end="2026-01-02",
        strategy="manual",
        manual_entries=[ManualEntry(timestamp="2026-01-01", direction=direction)],
        hold_bars=5,
        position_size=10000.0,
        initial_capital=10000.0,
        leverage=5.0,
        stop_loss_pct=1.0,
        take_profit_pct=1.0,
        costs=CostAssumptions(spread_pips=0.0, commission_per_trade=0.0, slippage_pips=0.0),
    )
    res = run_backtest(
        bars, req, data_source="test", delayed=True, delay_note="test", as_of="2026-01-02T00:00:00Z"
    )
    assert len(res.trades) == 1
    assert res.trades[0].exit_reason == "stop_loss"
    assert res.trades[0].net_pnl < 0


def test_leverage_margin_liquidation() -> None:
    """High leverage with a sharp adverse move must trigger liquidation."""
    bars = [
        {
            "timestamp": "2026-01-01T00:00:00Z",
            "open": 1.00,
            "high": 1.00,
            "low": 1.00,
            "close": 1.00,
        },
        # -15% crash on 50x leverage with 100,000 units ($2,000 margin) on $2,500 account
        {
            "timestamp": "2026-01-02T00:00:00Z",
            "open": 1.00,
            "high": 1.00,
            "low": 0.85,
            "close": 0.85,
        },
    ]
    req = BacktestRequest(
        pair="EURUSD",
        interval="1d",
        start="2026-01-01",
        end="2026-01-02",
        strategy="manual",
        manual_entries=[ManualEntry(timestamp="2026-01-01", direction="long")],
        hold_bars=5,
        position_size=100000.0,
        initial_capital=2500.0,
        leverage=50.0,
        stop_loss_pct=None,
        take_profit_pct=None,
        costs=CostAssumptions(spread_pips=0.0, commission_per_trade=0.0, slippage_pips=0.0),
    )
    res = run_backtest(
        bars, req, data_source="test", delayed=True, delay_note="test", as_of="2026-01-02T00:00:00Z"
    )
    assert res.summary.liquidated is True
    assert res.summary.margin_call_events >= 1
    assert res.trades[0].exit_reason == "liquidation"


@pytest.mark.parametrize("strategy", ["sma_crossover", "rsi_threshold", "breakout"])
def test_strict_no_lookahead_future_perturbation(strategy: str) -> None:
    """Perturbing bars after index K MUST NOT change equity or trades up through bar K."""
    bars = make_synthetic_bars(140, start_price=1.08, vol=0.008, seed=42)
    cutoff = 90
    perturbed = copy.deepcopy(bars)
    for j in range(cutoff + 1, len(perturbed)):
        # Violently shock future bars
        perturbed[j]["open"] *= 1.8
        perturbed[j]["high"] *= 1.9
        perturbed[j]["low"] *= 0.5
        perturbed[j]["close"] *= 1.7

    req = BacktestRequest(
        pair="EURUSD",
        interval="1d",
        start=bars[0]["timestamp"][:10],
        end=bars[-1]["timestamp"][:10],
        strategy=strategy,
        hold_bars=5,
        position_size=10000.0,
        initial_capital=10000.0,
        leverage=10.0,
        stop_loss_pct=1.5,
        take_profit_pct=3.0,
    )
    r_orig = run_backtest(
        bars, req, data_source="test", delayed=True, delay_note="test", as_of="2026-01-01T00:00:00Z"
    )
    r_pert = run_backtest(
        perturbed,
        req,
        data_source="test",
        delayed=True,
        delay_note="test",
        as_of="2026-01-01T00:00:00Z",
    )

    assert r_orig.equity_curve[: cutoff + 1] == r_pert.equity_curve[: cutoff + 1]
    cutoff_ts = bars[cutoff]["timestamp"]
    orig_trades_before = [t for t in r_orig.trades if t.exit_time <= cutoff_ts]
    pert_trades_before = [t for t in r_pert.trades if t.exit_time <= cutoff_ts]
    assert orig_trades_before == pert_trades_before
