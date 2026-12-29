"""No-lookahead bar-by-bar FX & metals strategy backtester."""

from __future__ import annotations

from typing import Any, Literal

import pandas as pd

from backend.config import DISCLAIMER
from backend.engine.indicators import compute_rsi, compute_sma
from backend.providers.registry import normalize_pair, pip_size_for_pair
from backend.schemas import (
    BacktestRequest,
    BacktestResponse,
    BacktestSummary,
    EquityPoint,
    TradeRecord,
)


def compute_pnl_usd(
    pair: str,
    direction: Literal["long", "short"],
    entry_price: float,
    exit_price: float,
    units: float,
) -> float:
    """Compute gross P&L in USD for a BASE/QUOTE pair."""
    _, base, quote = normalize_pair(pair)
    sign = 1.0 if direction == "long" else -1.0
    delta = (exit_price - entry_price) * sign
    if quote == "USD":
        return delta * units
    if base == "USD":
        return (delta / exit_price) * units if exit_price > 0 else 0.0
    # Cross pair fallback: approximate in quote units scaled by 1
    return delta * units


def notional_usd(pair: str, entry_price: float, units: float) -> float:
    _, base, quote = normalize_pair(pair)
    if base == "USD":
        return units
    if quote == "USD":
        return entry_price * units
    return entry_price * units


def _generate_signals(
    bars: list[dict[str, Any]],
    req: BacktestRequest,
) -> dict[int, Literal["long", "short"]]:
    """Generate causal signals indexed by bar t (to be filled at bar t+1 open)."""
    signals: dict[int, Literal["long", "short"]] = {}
    if not bars:
        return signals

    if req.strategy == "manual":
        for entry in req.manual_entries:
            target_ts = entry.timestamp.strip()
            for idx, b in enumerate(bars):
                if b["timestamp"] == target_ts or b["timestamp"].startswith(target_ts):
                    signals[idx] = entry.direction
                    break
        return signals

    closes = pd.Series([float(b["close"]) for b in bars], dtype="float64")
    highs = pd.Series([float(b["high"]) for b in bars], dtype="float64")
    lows = pd.Series([float(b["low"]) for b in bars], dtype="float64")

    if req.strategy == "sma_crossover":
        fast_p = int(req.strategy_params.get("fast", 10))
        slow_p = int(req.strategy_params.get("slow", 30))
        if fast_p >= slow_p:
            fast_p, slow_p = 10, 30
        fast = compute_sma(closes, fast_p)
        slow = compute_sma(closes, slow_p)
        for i in range(1, len(bars)):
            if pd.isna(fast.iloc[i]) or pd.isna(slow.iloc[i]):
                continue
            if pd.isna(fast.iloc[i - 1]) or pd.isna(slow.iloc[i - 1]):
                continue
            if fast.iloc[i - 1] <= slow.iloc[i - 1] and fast.iloc[i] > slow.iloc[i]:
                signals[i] = "long"
            elif fast.iloc[i - 1] >= slow.iloc[i - 1] and fast.iloc[i] < slow.iloc[i]:
                signals[i] = "short"

    elif req.strategy == "rsi_threshold":
        period = int(req.strategy_params.get("period", 14))
        oversold = float(req.strategy_params.get("oversold", 30.0))
        overbought = float(req.strategy_params.get("overbought", 70.0))
        rsi = compute_rsi(closes, period)
        for i in range(1, len(bars)):
            if pd.isna(rsi.iloc[i]) or pd.isna(rsi.iloc[i - 1]):
                continue
            if rsi.iloc[i - 1] >= oversold and rsi.iloc[i] < oversold:
                signals[i] = "long"
            elif rsi.iloc[i - 1] <= overbought and rsi.iloc[i] > overbought:
                signals[i] = "short"

    elif req.strategy == "breakout":
        lookback = int(req.strategy_params.get("lookback", 20))
        # Strictly prior `lookback` bars (shift(1)) so no lookahead
        prior_high = highs.shift(1).rolling(window=lookback, min_periods=lookback).max()
        prior_low = lows.shift(1).rolling(window=lookback, min_periods=lookback).min()
        for i in range(lookback, len(bars)):
            if pd.isna(prior_high.iloc[i]) or pd.isna(prior_low.iloc[i]):
                continue
            if closes.iloc[i] > prior_high.iloc[i]:
                signals[i] = "long"
            elif closes.iloc[i] < prior_low.iloc[i]:
                signals[i] = "short"

    return signals


def run_backtest(
    bars: list[dict[str, Any]],
    req: BacktestRequest,
    *,
    data_source: str,
    delayed: bool,
    delay_note: str,
    as_of: str,
) -> BacktestResponse:
    """Replay historical OHLC bars with strict no-lookahead next-open execution."""
    if len(bars) < 2:
        raise ValueError("At least 2 OHLC bars are required to run a backtest.")

    pip_size = pip_size_for_pair(req.pair)
    one_way_cost_price = (0.5 * req.costs.spread_pips + req.costs.slippage_pips) * pip_size
    signals = _generate_signals(bars, req)

    cash = float(req.initial_capital)
    peak_equity = cash
    max_drawdown_pct = 0.0
    margin_call_events = 0
    liquidated = False

    trades: list[TradeRecord] = []
    equity_curve: list[EquityPoint] = []
    bars_in_position = 0

    # Active position state
    pos: dict[str, Any] | None = None
    pending_signal: tuple[int, Literal["long", "short"]] | None = None

    for i, bar in enumerate(bars):
        o = float(bar["open"])
        h = float(bar["high"])
        lo = float(bar["low"])
        c = float(bar["close"])
        ts = bar["timestamp"]

        # 1. Fill pending signal from bar i-1 at bar i open (no lookahead)
        if pos is None and pending_signal is not None and not liquidated:
            sig_idx, direction = pending_signal
            pending_signal = None
            raw_entry = o
            fill_entry = (
                raw_entry + one_way_cost_price
                if direction == "long"
                else max(raw_entry - one_way_cost_price, 1e-9)
            )
            notional = notional_usd(req.pair, fill_entry, req.position_size)
            margin_req = notional / req.leverage
            if cash >= margin_req and cash > 0:
                stop_price = None
                target_price = None
                if req.stop_loss_pct is not None:
                    stop_price = (
                        fill_entry * (1.0 - req.stop_loss_pct / 100.0)
                        if direction == "long"
                        else fill_entry * (1.0 + req.stop_loss_pct / 100.0)
                    )
                if req.take_profit_pct is not None:
                    target_price = (
                        fill_entry * (1.0 + req.take_profit_pct / 100.0)
                        if direction == "long"
                        else fill_entry * (1.0 - req.take_profit_pct / 100.0)
                    )
                pos = {
                    "direction": direction,
                    "signal_time": bars[sig_idx]["timestamp"],
                    "entry_time": ts,
                    "entry_idx": i,
                    "raw_entry": raw_entry,
                    "entry_price": fill_entry,
                    "units": req.position_size,
                    "margin_req": margin_req,
                    "stop_price": stop_price,
                    "target_price": target_price,
                }

        # 2. Evaluate open position on bar i
        if pos is not None:
            bars_in_position += 1
            direction = pos["direction"]
            entry_price = pos["entry_price"]
            margin_req = pos["margin_req"]
            maint_margin = 0.5 * margin_req
            exit_reason: (
                Literal["stop_loss", "take_profit", "hold_time", "end_of_data", "liquidation"]
                | None
            ) = None
            raw_exit: float | None = None

            # Check worst-case intrabar price for margin liquidation first
            worst_price = lo if direction == "long" else h
            worst_unrealized = compute_pnl_usd(
                req.pair, direction, entry_price, worst_price, pos["units"]
            )
            if cash + worst_unrealized <= maint_margin:
                margin_call_events += 1
                exit_reason = "liquidation"
                raw_exit = worst_price
                liquidated = True
            else:
                # Conservative same-bar ordering: check STOP-LOSS before TAKE-PROFIT
                stop_p = pos["stop_price"]
                target_p = pos["target_price"]
                stop_hit = False
                target_hit = False
                if stop_p is not None:
                    stop_hit = (lo <= stop_p) if direction == "long" else (h >= stop_p)
                if target_p is not None:
                    target_hit = (h >= target_p) if direction == "long" else (lo <= target_p)

                if stop_hit:
                    exit_reason = "stop_loss"
                    # Gap-aware fill: if bar opened beyond stop, fill at open
                    raw_exit = min(o, stop_p) if direction == "long" else max(o, stop_p)
                elif target_hit:
                    exit_reason = "take_profit"
                    raw_exit = max(o, target_p) if direction == "long" else min(o, target_p)
                elif (i - pos["entry_idx"] + 1) >= req.hold_bars:
                    exit_reason = "hold_time"
                    raw_exit = c
                elif i == len(bars) - 1:
                    exit_reason = "end_of_data"
                    raw_exit = c

            if exit_reason is not None and raw_exit is not None:
                fill_exit = (
                    max(raw_exit - one_way_cost_price, 1e-9)
                    if direction == "long"
                    else raw_exit + one_way_cost_price
                )
                gross_pnl = compute_pnl_usd(
                    req.pair, direction, pos["raw_entry"], raw_exit, pos["units"]
                )
                net_before_comm = compute_pnl_usd(
                    req.pair, direction, entry_price, fill_exit, pos["units"]
                )
                net_pnl = net_before_comm - req.costs.commission_per_trade
                costs_paid = max(0.0, gross_pnl - net_pnl)

                cash = max(0.0, cash + net_pnl)
                ret_pct = (net_pnl / margin_req * 100.0) if margin_req > 0 else 0.0
                trades.append(
                    TradeRecord(
                        trade_id=len(trades) + 1,
                        direction=direction,
                        signal_time=pos["signal_time"],
                        entry_time=pos["entry_time"],
                        exit_time=ts,
                        entry_price=round(entry_price, 6),
                        exit_price=round(fill_exit, 6),
                        units=pos["units"],
                        gross_pnl=round(gross_pnl, 4),
                        costs_paid=round(costs_paid, 4),
                        net_pnl=round(net_pnl, 4),
                        return_pct=round(ret_pct, 2),
                        exit_reason=exit_reason,
                    )
                )
                pos = None
                if cash <= 0.0:
                    liquidated = True

        # 3. Record equity curve point (mark-to-market at bar close)
        if pos is not None:
            mtm = compute_pnl_usd(req.pair, pos["direction"], pos["entry_price"], c, pos["units"])
            curr_equity = max(0.0, cash + mtm)
            pos_label: Literal["flat", "long", "short"] = pos["direction"]
        else:
            curr_equity = cash
            pos_label = "flat"

        if curr_equity > peak_equity:
            peak_equity = curr_equity
        dd_pct = ((peak_equity - curr_equity) / peak_equity * 100.0) if peak_equity > 0 else 0.0
        if dd_pct > max_drawdown_pct:
            max_drawdown_pct = dd_pct

        equity_curve.append(
            EquityPoint(
                timestamp=ts,
                equity=round(curr_equity, 2),
                drawdown_pct=round(dd_pct, 2),
                position=pos_label,
            )
        )

        # 4. Queue signal computed on bar i close for bar i+1 open
        if pos is None and not liquidated and i in signals and i + 1 < len(bars):
            pending_signal = (i, signals[i])

    final_equity = equity_curve[-1].equity if equity_curve else req.initial_capital
    net_total = final_equity - req.initial_capital
    total_return_pct = (net_total / req.initial_capital) * 100.0
    wins = [t for t in trades if t.net_pnl > 0]
    losses = [t for t in trades if t.net_pnl <= 0]
    gross_profit = sum(t.net_pnl for t in wins)
    gross_loss = abs(sum(t.net_pnl for t in losses))
    profit_factor = round(gross_profit / gross_loss, 3) if gross_loss > 0 else None
    win_rate = (len(wins) / len(trades) * 100.0) if trades else 0.0
    avg_pnl = (sum(t.net_pnl for t in trades) / len(trades)) if trades else 0.0
    exposure_pct = (bars_in_position / len(bars) * 100.0) if bars else 0.0

    summary = BacktestSummary(
        initial_capital=round(req.initial_capital, 2),
        final_equity=round(final_equity, 2),
        net_pnl=round(net_total, 2),
        total_return_pct=round(total_return_pct, 2),
        max_drawdown_pct=round(max_drawdown_pct, 2),
        total_trades=len(trades),
        winning_trades=len(wins),
        losing_trades=len(losses),
        win_rate_pct=round(win_rate, 2),
        profit_factor=profit_factor,
        avg_trade_pnl=round(avg_pnl, 2),
        exposure_pct=round(exposure_pct, 2),
        margin_call_events=margin_call_events,
        liquidated=liquidated,
    )

    return BacktestResponse(
        data_source=data_source,
        delayed=delayed,
        delay_note=delay_note,
        as_of=as_of,
        simulated=False,
        pair=req.pair.upper().replace("/", ""),
        interval=req.interval,
        strategy=req.strategy,
        cost_assumptions=req.costs,
        summary=summary,
        trades=trades,
        equity_curve=equity_curve,
        disclaimer=DISCLAIMER,
    )
