"""Technical indicators and candlestick pattern detection (strictly causal / no lookahead)."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from backend.schemas import IndicatorSeries, PatternDetection


def _to_clean_list(series: pd.Series, decimals: int = 6) -> list[float | None]:
    out: list[float | None] = []
    for val in series:
        if pd.isna(val) or not np.isfinite(val):
            out.append(None)
        else:
            out.append(round(float(val), decimals))
    return out


def compute_sma(closes: pd.Series, period: int) -> pd.Series:
    return closes.rolling(window=period, min_periods=period).mean()


def compute_ema(closes: pd.Series, period: int) -> pd.Series:
    return closes.ewm(span=period, adjust=False, min_periods=period).mean()


def compute_rsi(closes: pd.Series, period: int = 14) -> pd.Series:
    delta = closes.diff()
    gain = delta.clip(lower=0.0)
    loss = -delta.clip(upper=0.0)
    avg_gain = gain.ewm(alpha=1.0 / period, adjust=False, min_periods=period).mean()
    avg_loss = loss.ewm(alpha=1.0 / period, adjust=False, min_periods=period).mean()
    rs = avg_gain / avg_loss.replace(0.0, np.nan)
    rsi = 100.0 - (100.0 / (1.0 + rs))
    # When avg_loss == 0 and avg_gain > 0 -> RSI = 100; when both 0 -> RSI = 50
    rsi = rsi.where(avg_loss != 0.0, np.where(avg_gain > 0.0, 100.0, 50.0))
    rsi.iloc[:period] = np.nan
    return rsi


def compute_macd(
    closes: pd.Series, fast: int = 12, slow: int = 26, signal: int = 9
) -> tuple[pd.Series, pd.Series, pd.Series]:
    ema_fast = closes.ewm(span=fast, adjust=False, min_periods=fast).mean()
    ema_slow = closes.ewm(span=slow, adjust=False, min_periods=slow).mean()
    macd_line = ema_fast - ema_slow
    signal_line = macd_line.ewm(span=signal, adjust=False, min_periods=signal).mean()
    hist = macd_line - signal_line
    return macd_line, signal_line, hist


def compute_bollinger(
    closes: pd.Series, period: int = 20, num_std: float = 2.0
) -> tuple[pd.Series, pd.Series, pd.Series]:
    mid = closes.rolling(window=period, min_periods=period).mean()
    std = closes.rolling(window=period, min_periods=period).std(ddof=0)
    upper = mid + num_std * std
    lower = mid - num_std * std
    return upper, mid, lower


def compute_atr(
    highs: pd.Series, lows: pd.Series, closes: pd.Series, period: int = 14
) -> pd.Series:
    prev_close = closes.shift(1)
    tr = pd.concat(
        [
            highs - lows,
            (highs - prev_close).abs(),
            (lows - prev_close).abs(),
        ],
        axis=1,
    ).max(axis=1)
    return tr.ewm(alpha=1.0 / period, adjust=False, min_periods=period).mean()


def compute_indicators(bars: list[dict[str, Any]]) -> IndicatorSeries:
    """Compute standard indicator bundle on OHLC bar dicts."""
    if not bars:
        return IndicatorSeries()
    closes = pd.Series([float(b["close"]) for b in bars], dtype="float64")
    highs = pd.Series([float(b["high"]) for b in bars], dtype="float64")
    lows = pd.Series([float(b["low"]) for b in bars], dtype="float64")

    sma_20 = compute_sma(closes, 20)
    ema_20 = compute_ema(closes, 20)
    rsi_14 = compute_rsi(closes, 14)
    macd, macd_sig, macd_hist = compute_macd(closes)
    bb_up, bb_mid, bb_lo = compute_bollinger(closes, 20, 2.0)
    atr_14 = compute_atr(highs, lows, closes, 14)

    return IndicatorSeries(
        sma_20=_to_clean_list(sma_20),
        ema_20=_to_clean_list(ema_20),
        rsi_14=_to_clean_list(rsi_14, 2),
        macd=_to_clean_list(macd),
        macd_signal=_to_clean_list(macd_sig),
        macd_hist=_to_clean_list(macd_hist),
        bb_upper=_to_clean_list(bb_up),
        bb_middle=_to_clean_list(bb_mid),
        bb_lower=_to_clean_list(bb_lo),
        atr_14=_to_clean_list(atr_14),
    )


def detect_patterns(bars: list[dict[str, Any]]) -> list[PatternDetection]:
    """Detect simple candlestick patterns (engulfing, doji, hammer) using only current/prior bar."""
    detections: list[PatternDetection] = []
    for i, bar in enumerate(bars):
        o = float(bar["open"])
        h = float(bar["high"])
        lo = float(bar["low"])
        c = float(bar["close"])
        full_range = h - lo
        if full_range <= 0:
            continue
        body = abs(c - o)
        upper_wick = h - max(o, c)
        lower_wick = min(o, c) - lo

        # Doji: very small body relative to total range
        if body / full_range <= 0.1:
            detections.append(PatternDetection(bar_index=i, pattern="doji", bias="neutral"))
        # Hammer: small body near top, long lower wick >= 2x body, small upper wick
        elif lower_wick >= 2.0 * max(body, full_range * 0.05) and upper_wick <= 0.25 * full_range:
            detections.append(PatternDetection(bar_index=i, pattern="hammer", bias="bullish"))

        # Engulfing (requires bar i-1)
        if i >= 1:
            po = float(bars[i - 1]["open"])
            pc = float(bars[i - 1]["close"])
            prev_bearish = pc < po
            prev_bullish = pc > po
            curr_bullish = c > o
            curr_bearish = c < o
            if prev_bearish and curr_bullish and o <= pc and c >= po and body > abs(pc - po):
                detections.append(
                    PatternDetection(bar_index=i, pattern="bullish_engulfing", bias="bullish")
                )
            elif prev_bullish and curr_bearish and o >= pc and c <= po and body > abs(pc - po):
                detections.append(
                    PatternDetection(bar_index=i, pattern="bearish_engulfing", bias="bearish")
                )
    return detections
