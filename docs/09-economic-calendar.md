---
title: How to Read an Economic Calendar
summary: A practical guide to release importance, forecasts and surprises, revisions, time zones, central bank events, and trading costs around news.
order: 9
category: Learn
tags: calendar, macro, news, nfp, central-banks
---

# How to Read an Economic Calendar

> **Educational only, not financial advice.** Trading forex and leveraged products carries a high risk of loss. These relationships are tendencies, not rules, and several drivers act at the same time. No historical example makes future moves predictable or guarantees a profit.

An economic calendar lists scheduled releases and policy events: what is being published, for which country, and when. It cannot list unscheduled surprises such as sudden political events. Use it to understand when volatility and trading costs may increase, not as a set of buy or sell signals.

## Importance tiers

Most calendars group events into three tiers. Labels and ratings differ between providers and are judgments, not official classifications.

- **High importance:** central bank decisions, CPI inflation, the US nonfarm payrolls report, and similar releases that often change expectations for interest rates. These can move major currency pairs and metals sharply.
- **Medium importance:** releases such as retail sales, many PMIs, and some second-tier labor reports. Their effect depends on what markets are focusing on.
- **Low importance:** narrower indicators or routine speeches. A low-rated event can still matter if it is unusually surprising or confirms a trend.

Importance changes over time. When inflation is the central bank's main concern, inflation data may dominate; when recession fears rise, employment data may dominate. An event is relevant to a pair if it concerns either currency in that pair.

## Actual, forecast, and previous

| Column | Meaning |
|---|---|
| **Previous** | The value for the prior period. It may be shown as originally published or as revised; check which. |
| **Forecast (consensus)** | A summary of economists' expectations before the release, often a median or average of surveyed forecasts. Different calendars can show slightly different consensus figures. |
| **Actual** | The newly published value. It is blank until the release. |

Markets tend to price in the consensus before publication. The **surprise**, actual minus forecast, is therefore usually more informative than the level itself. Research on high-frequency forex data by Andersen, Bollerslev, Diebold, and Vega found that announcement surprises produce jumps in exchange rates.

For example, a hypothetical gain of 250,000 jobs is strong growth in absolute terms. If forecasters expected 300,000, it is a negative surprise. If they expected 150,000, the same 250,000 is a positive surprise. The currency can still move against the apparent surprise because of revisions, details within the report, simultaneous releases, or positions that traders had already built up. Sometimes a currency moves ahead of an expected result and reverses when the result is published.

Compare like with like: monthly with monthly, annual with annual, and matching units (thousands, percentages, or index points).

## Revisions

Many economic statistics are estimates that are revised as more complete information arrives. US payroll estimates for the two most recent months are preliminary. US GDP is published as an advance estimate and then revised. Agencies also make periodic benchmark or annual revisions.

**Historical example:** in the US Employment Situation release of 6 September 2024, the June 2024 payroll change was revised down from +179,000 to +118,000, and July was revised down from +114,000 to +89,000. Together, the two months had 86,000 fewer jobs than previously reported.

For practice and backtesting, remember that historical data downloaded later usually contain revised values. A strategy tested on revised data may appear to know more than a trader knew at the time.

## Time zones and release times

Check the time zone setting on the calendar before relying on it. Many calendars let you choose your local time, Eastern Time (ET), or Coordinated Universal Time (UTC).

- **US nonfarm payrolls:** the Employment Situation is released at **8:30 a.m. ET**, usually on the **first Friday** of the month. It is sometimes later in the month, depending on the survey calendar; holidays and government shutdowns can also shift the date.
- **US CPI, GDP, and PCE:** CPI and many BEA releases, including GDP and Personal Income and Outlays (which contains PCE inflation), are typically published at **8:30 a.m. ET**. Other US indicators can be released later in the morning, such as 10:00 a.m. ET.
- **Other countries:** releases follow the publisher's local time. Eurostat, national statistics offices, and central banks publish their own schedules.

**Daylight saving time** changes the conversion to UTC. 8:30 a.m. ET is 13:30 UTC during US standard time (roughly November to March) and 12:30 UTC during US daylight time (roughly March to November). The United States and Europe change clocks on different dates, so for a few weeks each year the gap between New York and London differs from its usual value.

## Central bank meeting days, minutes, and press conferences

A central bank event often consists of several parts:

1. **Rate decision and statement.** Gives the decision and the central bank's explanation. Traders compare the wording with the previous statement.
2. **Economic projections.** Some meetings include updated forecasts. In the United States, the Summary of Economic Projections includes participants' projections for the federal funds rate.
3. **Press conference.** The central bank leader answers questions. The first reaction to the decision can reverse during the press conference.
4. **Minutes.** Published later, these give more detail on the discussion. They matter less if newer data have already changed the picture.

The Federal Open Market Committee (FOMC) holds eight regularly scheduled meetings each year and can hold others if needed. Its scheduled statements are typically released at 2:00 p.m. ET, followed by the Chair's press conference at 2:30 p.m. ET. Minutes of regularly scheduled meetings are released three weeks after the policy decision. Other central banks have different schedules, so check each one's official calendar. Central banks can also act between scheduled meetings.

## Spreads widening and slippage around releases

Just before and after a major release, liquidity providers may reduce the prices they offer because uncertainty is high. The **spread** between bid and ask prices can widen, and a market order can fill at a worse price than expected (**slippage**). A stop-loss order becomes a market order when triggered under normal conditions, so it may also fill beyond the stop price. Prices can jump in one direction and then reverse within seconds.

When practicing, include wider spreads and more slippage in simulations around news events. Waiting until conditions settle is also a valid choice. See [risk management](02-risk-management.md).

## Worked example: reading one entry

**The following entry is hypothetical and created for teaching.**

| Field | Value |
|---|---|
| Time | Friday, 8:30 a.m. ET (12:30 UTC in summer) |
| Currency | USD |
| Event | Nonfarm payrolls, monthly change |
| Importance | High |
| Previous | +180,000, revised to +150,000 |
| Forecast | +200,000 |
| Actual | +170,000 |

1. **Check the time and relevance.** The release is at 8:30 a.m. ET. During US daylight saving time this is 12:30 UTC. It concerns the US dollar, so it is relevant to EUR/USD, USD/JPY, USD/CAD, and gold priced in dollars.
2. **Compare actual with previous.** Employment rose by 170,000, less than the 180,000 originally reported for the previous month, but more than that month's revised 150,000.
3. **Calculate the surprise.** 170,000 − 200,000 = **−30,000**. The result is a miss relative to consensus, even though the economy added jobs.
4. **Include revisions and details.** The previous month was revised down by 30,000. Check the unemployment rate and wage growth, which come out at the same time. In this hypothetical case, suppose unemployment was unchanged and wage growth was above expectations: the report is mixed.
5. **Connect it to policy.** Ask whether the miss would change expectations for the Federal Reserve. If markets are focused on slowing growth, a weaker report may increase expectations of lower rates, which often weighs on the dollar.
6. **Observe rather than assume.** Record the spread and the price before the release, immediately after it, and some time later. The dollar might fall, barely move, or rise if other details dominate. Compare several releases before drawing conclusions.

## Free calendars

Official publishers provide free release schedules and are the primary source for timing. Several independent websites and brokers also offer free economic calendars that combine many countries and add consensus forecasts. The links below are examples only; listing them is not an endorsement, and any calendar's settings and data should be checked.

- [US Bureau of Labor Statistics release schedules](https://www.bls.gov/schedule/news_release/empsit.htm)
- [US Bureau of Economic Analysis release schedule](https://www.bea.gov/news/schedule)
- [Federal Reserve FOMC calendars](https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm)
- [Eurostat release calendar](https://ec.europa.eu/eurostat/news/release-calendar)
- [Forex Factory calendar](https://www.forexfactory.com/calendar)
- [Investing.com economic calendar](https://www.investing.com/economic-calendar/)

## Related guides

- [Docs index](08-guide-index.md)
- [Fundamental analysis](06-fundamental-analysis.md)

## Sources

- [Andersen, Bollerslev, Diebold, and Vega, Micro Effects of Macro Announcements: Real-Time Price Discovery in Foreign Exchange](https://www.nber.org/papers/w8959)
- [US Bureau of Labor Statistics, Employment Situation, August 2024 (released 6 September 2024)](https://www.bls.gov/news.release/archives/empsit_09062024.htm)
- [US Bureau of Labor Statistics, Employment Situation and revisions](https://www.bls.gov/news.release/empsit.htm)
- [Marketplace, Why there's no jobs report on the first Friday of this month, March 2023](https://www.marketplace.org/story/2023/03/03/why-no-jobs-report-first-friday-this-month)
- [Federal Reserve, FOMC meeting calendars](https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm)
- [Federal Reserve, December 13–14, 2022 FOMC meeting](https://www.federalreserve.gov/monetarypolicy/fomcpresconf20221214.htm)
- [US Bureau of Economic Analysis, release schedule](https://www.bea.gov/news/schedule)
