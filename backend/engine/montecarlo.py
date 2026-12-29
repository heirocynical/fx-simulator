"""Seeded Monte Carlo path simulator (block bootstrap, GBM, GARCH-lite)."""

from __future__ import annotations

from typing import Any

import numpy as np

from backend.config import DISCLAIMER, SIMULATION_WARNING
from backend.engine.backtest import compute_pnl_usd, notional_usd
from backend.providers.registry import pip_size_for_pair
from backend.schemas import (
    FanChartPoint,
    HistogramBin,
    MonteCarloRequest,
    MonteCarloResponse,
)


def _simulate_log_returns(
    hist_log_rets: np.ndarray,
    horizon: int,
    num_paths: int,
    method: str,
    block_size: int,
    rng: np.random.Generator,
) -> np.ndarray:
    """Return array of shape (num_paths, horizon) of simulated log returns."""
    n = len(hist_log_rets)
    if n < 5:
        raise ValueError("Need at least 5 historical returns to calibrate Monte Carlo.")

    if method == "block_bootstrap":
        blk = min(block_size, n)
        num_blocks = int(np.ceil(horizon / blk))
        max_start = max(1, n - blk + 1)
        starts = rng.integers(0, max_start, size=(num_paths, num_blocks))
        offsets = np.arange(blk)
        idx = starts[:, :, None] + offsets[None, None, :]
        sampled = hist_log_rets[idx].reshape(num_paths, num_blocks * blk)
        return sampled[:, :horizon]

    mu = float(np.mean(hist_log_rets))
    sigma = float(np.std(hist_log_rets, ddof=1))
    if sigma <= 0:
        sigma = 1e-4

    if method == "gbm":
        z = rng.standard_normal(size=(num_paths, horizon))
        return mu + sigma * z

    if method == "garch_lite":
        alpha = 0.08
        beta = 0.88
        var_uncond = sigma**2
        omega = (1.0 - alpha - beta) * var_uncond
        rets = np.empty((num_paths, horizon), dtype=np.float64)
        var_t = np.full(num_paths, var_uncond, dtype=np.float64)
        prev_shock = np.zeros(num_paths, dtype=np.float64)
        for t in range(horizon):
            if t > 0:
                var_t = omega + alpha * (prev_shock**2) + beta * var_t
            vol_t = np.sqrt(np.maximum(var_t, 1e-12))
            z_t = rng.standard_normal(size=num_paths)
            shock = vol_t * z_t
            rets[:, t] = mu + shock
            prev_shock = shock
        return rets

    raise ValueError(f"Unsupported Monte Carlo method: {method}")


def run_montecarlo(
    bars: list[dict[str, Any]],
    req: MonteCarloRequest,
    *,
    data_source: str,
    delayed: bool,
    delay_note: str,
    as_of: str,
) -> MonteCarloResponse:
    """Run seeded Monte Carlo simulation and evaluate P&L distribution & risk metrics."""
    if len(bars) < 10:
        raise ValueError("At least 10 historical bars are required for Monte Carlo simulation.")

    closes = np.array([float(b["close"]) for b in bars], dtype=np.float64)
    hist_log_rets = np.diff(np.log(closes))
    start_price = float(closes[-1])

    rng = np.random.default_rng(req.seed)
    sim_rets = _simulate_log_returns(
        hist_log_rets=hist_log_rets,
        horizon=req.horizon_steps,
        num_paths=req.num_paths,
        method=req.method,
        block_size=req.block_size,
        rng=rng,
    )

    cum_rets = np.cumsum(sim_rets, axis=1)
    prices = np.empty((req.num_paths, req.horizon_steps + 1), dtype=np.float64)
    prices[:, 0] = start_price
    prices[:, 1:] = start_price * np.exp(cum_rets)

    fan_chart: list[FanChartPoint] = []
    for step in range(req.horizon_steps + 1):
        col = prices[:, step]
        p5, p25, p50, p75, p95 = np.percentile(col, [5, 25, 50, 75, 95])
        fan_chart.append(
            FanChartPoint(
                step=step,
                p5=round(float(p5), 6),
                p25=round(float(p25), 6),
                p50=round(float(p50), 6),
                p75=round(float(p75), 6),
                p95=round(float(p95), 6),
            )
        )

    pip_size = pip_size_for_pair(req.pair)
    one_way_cost = (0.5 * req.costs.spread_pips + req.costs.slippage_pips) * pip_size
    entry_fill = (
        start_price + one_way_cost
        if req.direction == "long"
        else max(start_price - one_way_cost, 1e-9)
    )
    notional = notional_usd(req.pair, entry_fill, req.position_size)
    margin_req = notional / req.leverage
    maint_margin = 0.5 * margin_req

    stop_price = None
    if req.stop_loss_pct is not None:
        stop_price = (
            entry_fill * (1.0 - req.stop_loss_pct / 100.0)
            if req.direction == "long"
            else entry_fill * (1.0 + req.stop_loss_pct / 100.0)
        )
    target_price = None
    if req.take_profit_pct is not None:
        target_price = (
            entry_fill * (1.0 + req.take_profit_pct / 100.0)
            if req.direction == "long"
            else entry_fill * (1.0 - req.take_profit_pct / 100.0)
        )

    pnls = np.empty(req.num_paths, dtype=np.float64)
    hit_stop = 0
    hit_target = 0
    hit_liq = 0

    for idx in range(req.num_paths):
        path = prices[idx]
        exit_raw = float(path[-1])
        for step in range(1, req.horizon_steps + 1):
            px = float(path[step])
            mtm = compute_pnl_usd(req.pair, req.direction, entry_fill, px, req.position_size)
            if req.initial_capital + mtm <= maint_margin:
                exit_raw = px
                hit_liq += 1
                break
            if stop_price is not None and (
                (req.direction == "long" and px <= stop_price)
                or (req.direction == "short" and px >= stop_price)
            ):
                exit_raw = stop_price
                hit_stop += 1
                break
            if target_price is not None and (
                (req.direction == "long" and px >= target_price)
                or (req.direction == "short" and px <= target_price)
            ):
                exit_raw = target_price
                hit_target += 1
                break

        exit_fill = (
            max(exit_raw - one_way_cost, 1e-9)
            if req.direction == "long"
            else exit_raw + one_way_cost
        )
        net = (
            compute_pnl_usd(req.pair, req.direction, entry_fill, exit_fill, req.position_size)
            - req.costs.commission_per_trade
        )
        pnls[idx] = net

    counts, edges = np.histogram(pnls, bins=min(20, max(8, int(np.sqrt(req.num_paths)))))
    histogram = [
        HistogramBin(
            bin_start=round(float(edges[i]), 2),
            bin_end=round(float(edges[i + 1]), 2),
            count=int(counts[i]),
        )
        for i in range(len(counts))
    ]

    q05 = float(np.percentile(pnls, 5))
    q01 = float(np.percentile(pnls, 1))
    tail_95 = pnls[pnls <= q05]
    tail_99 = pnls[pnls <= q01]
    var_95 = max(0.0, -q05)
    cvar_95 = max(0.0, -float(np.mean(tail_95))) if len(tail_95) > 0 else var_95
    var_99 = max(0.0, -q01)
    cvar_99 = max(0.0, -float(np.mean(tail_99))) if len(tail_99) > 0 else var_99

    sample_count = min(25, req.num_paths)
    sample_paths = [
        [round(float(x), 6) for x in prices[i].tolist()] for i in range(sample_count)
    ]

    return MonteCarloResponse(
        data_source=data_source,
        delayed=delayed,
        delay_note=f"SIMULATED paths calibrated on historical returns ({delay_note})",
        as_of=as_of,
        simulated=True,
        simulation_warning=SIMULATION_WARNING,
        pair=req.pair.upper().replace("/", ""),
        interval=req.interval,
        method=req.method,
        seed=req.seed,
        start_price=round(start_price, 6),
        horizon_steps=req.horizon_steps,
        num_paths=req.num_paths,
        sample_paths=sample_paths,
        fan_chart=fan_chart,
        pnl_histogram=histogram,
        mean_pnl=round(float(np.mean(pnls)), 2),
        median_pnl=round(float(np.median(pnls)), 2),
        std_pnl=round(float(np.std(pnls, ddof=1)), 2),
        prob_profit_pct=round(float(np.mean(pnls > 0) * 100.0), 2),
        prob_hit_stop_pct=round(hit_stop / req.num_paths * 100.0, 2),
        prob_hit_target_pct=round(hit_target / req.num_paths * 100.0, 2),
        prob_liquidation_pct=round(hit_liq / req.num_paths * 100.0, 2),
        var_95=round(var_95, 2),
        cvar_95=round(cvar_95, 2),
        var_99=round(var_99, 2),
        cvar_99=round(cvar_99, 2),
        disclaimer=DISCLAIMER,
    )
