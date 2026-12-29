---
title: Technical Analysis: Trend, Support/Resistance, and Indicators
summary: Practical guide to moving averages, RSI, MACD, Bollinger Bands, and ATR — what each measures, how they lag, and how to avoid indicator overload.
order: 5
category: Learn
tags: technical-analysis, indicators, trend
---

# Technical Analysis: Trend, Support/Resistance, and Indicators

Technical analysis studies historical price and volume to structure decisions. Indicators do **not** predict the future — they summarize recent price behavior in a consistent, rule-based way.

## 1. Structure First: Trend & Key Levels

Before adding indicators, read raw structure:
- **Uptrend:** sequence of higher highs and higher lows.
- **Downtrend:** sequence of lower highs and lower lows.
- **Range:** price oscillating between horizontal support (demand) and resistance (supply).

## 2. Core Indicators Built Into This Simulator

### Moving Averages (SMA & EMA)
- **SMA (Simple Moving Average):** equal-weighted mean of the last *N* closes.
- **EMA (Exponential Moving Average):** weights recent closes more heavily, reacting faster.
- **Strength:** objective trend filter. **Weakness:** lags turning points and whipsaws in sideways markets.

### RSI (Relative Strength Index, 14-period)
- Oscillates between 0 and 100, measuring recent up-moves vs. down-moves.
- Common thresholds: below 30 ("oversold") and above 70 ("overbought").
- **Caution:** in strong trends, RSI can stay overbought or oversold for weeks. Blindly fading RSI > 70 in a strong uptrend is a classic beginner trap.

### MACD (12, 26, 9)
- Difference between 12-EMA and 26-EMA, paired with a 9-EMA signal line and histogram.
- Useful for gauging momentum shifts, though still derived purely from past closes.

### Bollinger Bands (20, 2σ)
- A 20-period SMA flanked by ±2 standard deviations.
- Widens during high volatility and contracts ("squeeze") during quiet consolidation.

### ATR (Average True Range, 14-period)
- Measures average bar-to-bar volatility (including gaps).
- **Best use:** setting volatility-adjusted stop-losses (e.g., 1.5× or 2× ATR) and scaling position size rather than generating buy/sell signals.

## 3. Avoiding Overfitting

Stacking five correlated oscillators creates **false confidence** without adding new information. If you tweak parameters until a backtest looks great on past data, you are likely fitting noise — always test on unseen out-of-sample periods.

## Related guides

- [Market Drivers: Liquidity, Positioning, and Precious Metals](13-liquidity-positioning-and-metals.md)
- [Docs Index: Learn and Market Drivers](08-guide-index.md)
