---
title: Position Sizing with Worked Examples
summary: Step-by-step formulas and worked numerical examples for sizing FX and precious-metals trades from account equity and stop-loss distance.
order: 3
category: Learn
tags: position-sizing, math, risk, examples
---

# Position Sizing with Worked Examples

Position sizing answers one question: **How many units should I trade so that if my stop-loss is hit, I lose no more than my planned dollar risk?**

## The Core Formula

```
Dollar Risk = Account Equity × Risk Fraction (e.g., 0.01 for 1%)
Position Units = Dollar Risk / Stop Distance in USD per Unit
```

### Example 1: EURUSD (USD is the quote currency)
- **Account equity:** $5,000
- **Risk per trade:** 1% = **$50**
- **Entry price:** 1.0800
- **Stop-loss:** 1.0750 (50 pips = 0.0050)
- **Risk per unit:** $0.0050
- **Position size:** `$50 / $0.0050 = 10,000 units` (1 mini lot = 0.10 standard lots)
- **Check:** 50 pips × $1.00/pip = **$50 loss** (before spread/slippage).
- **Margin at 10:1 leverage:** `(10,000 × 1.0800) / 10 = $1,080` (well within $5,000 equity).

### Example 2: USDJPY (USD is the base currency)
- **Account equity:** $5,000
- **Risk per trade:** 1% = **$50**
- **Entry price:** 155.00
- **Stop-loss:** 154.00 (100 pips = 1.00 JPY)
- **Risk per unit in USD:** `(1.00 / 154.00) ≈ $0.006494`
- **Position size:** `$50 / $0.006494 ≈ 7,700 units` (0.077 standard lots)
- **Check:** If stopped at 154.00, loss = `7,700 × (1.00 / 154.00) = $50.00`.

### Example 3: Gold (XAUUSD)
- **Account equity:** $5,000
- **Risk per trade:** 1% = **$50**
- **Entry price:** $3,560.00 / oz
- **Stop-loss:** $3,535.00 / oz ($25.00 stop distance)
- **Position size:** `$50 / $25 = 2.0 oz`
- **Notional value:** `2.0 × $3,560 = $7,120`. At 10:1 leverage, required margin is $712.

## Common Sizing Mistakes

- **Ignoring spreads and slippage:** On a tight 10-pip stop, a 2-pip round-trip cost is an extra 20% risk.
- **Martingale / doubling down after losses:** Exponentially increases ruin risk; a normal losing streak can blow up the account.
- **Volatility blindness:** Gold moves far more in percentage terms than EURUSD. Using ATR-based stops naturally scales your position size down when volatility spikes.

## Related guides

- [How to Read an Economic Calendar](09-economic-calendar.md)
- [Docs Index: Learn and Market Drivers](08-guide-index.md)
