---
title: Risk Management: Drawdowns, Leverage, and Survival
summary: Why risk control matters more than entry signals, how leverage magnifies losses and triggers margin calls, and how drawdown math works against you.
order: 2
category: Learn
tags: risk, leverage, drawdown, survival
---

# Risk Management: Drawdowns, Leverage, and Survival

> **Educational only, not financial advice.** Leverage is a double-edged sword that accelerates losses just as fast as gains.

## 1. The Asymmetry of Drawdowns

Losses require disproportionately larger gains just to get back to break-even:

| Account Drawdown | Gain Needed to Recover |
|---:|---:|
| -10% | +11.1% |
| -25% | +33.3% |
| -50% | +100.0% |
| -75% | +300.0% |

Protecting capital during losing streaks is not optional — it is the precondition for staying in the game long enough for any edge to play out.

## 2. The 1%–2% Risk Rule

A widely used discipline is risking no more than **0.5% to 2% of total account equity** on any single trade.
- At 1% risk per trade, a brutal 10-trade losing streak leaves you with ~90.4% of your capital.
- At 10% risk per trade, that same 10-trade losing streak leaves you with ~34.9% of your capital — requiring a +186% rally just to break even.

## 3. Leverage and Margin Closeout

**Leverage** lets you control a large notional position with a small margin deposit (e.g., 20:1 leverage requires 5% margin).
- Leverage **does not change your risk if you size by stop-loss**, *unless* you use it to take oversized positions.
- If adverse price movement pushes your equity down to the broker's **maintenance margin** (commonly 50% of required margin), the broker automatically **liquidates** your position — locking in the loss at the worst moment.

## 4. Expectancy and Risk-to-Reward

Expected value per trade is:

```
Expectancy = (Win Rate × Average Win) − (Loss Rate × Average Loss) − Costs
```

A high win rate does **not** guarantee profitability if one large loss erases ten small wins. Conversely, a 40% win-rate system can be positive if average winners are much larger than average losers — *after* spreads, slippage, and commissions.

## 5. Practical Risk Checklist

1. Define your **invalidation point (stop-loss)** *before* entering.
2. Calculate position size from that stop distance — never pick a lot size first.
3. Cap **correlated exposure** (being long EURUSD, GBPUSD, and AUDUSD at once is mostly one big short-USD bet).
4. Set a daily or weekly **loss limit** that forces you to stop trading when tilted.

## Related guides

- [How to Read an Economic Calendar](09-economic-calendar.md)
- [Market Drivers: Risk Sentiment, Commodities, and Politics](12-risk-commodities-and-politics.md)
- [Docs Index: Learn and Market Drivers](08-guide-index.md)
