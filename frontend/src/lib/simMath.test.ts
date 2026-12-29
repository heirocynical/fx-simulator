import { describe, expect, it } from "vitest";
import { INSTRUMENTS } from "../api/mockAdapter";
import {
  aggregatePracticeStats,
  computePercentiles,
  percentile,
  pipValueUsd,
  requiredMarginUsd,
  scorePracticePrediction,
  simulateBacktest,
  simulateMonteCarlo,
} from "./simMath";
import type { OhlcCandle } from "../api/types";

const EURUSD = INSTRUMENTS.find((i) => i.symbol === "EURUSD")!;
const USDJPY = INSTRUMENTS.find((i) => i.symbol === "USDJPY")!;
const XAUUSD = INSTRUMENTS.find((i) => i.symbol === "XAUUSD")!;

describe("pipValueUsd & requiredMarginUsd", () => {
  it("calculates standard lot pip value for USD-quoted FX and Gold", () => {
    expect(pipValueUsd(EURUSD, 1, 1.085)).toBeCloseTo(10, 4);
    expect(pipValueUsd(EURUSD, 0.1, 1.085)).toBeCloseTo(1, 4);
    expect(pipValueUsd(XAUUSD, 1, 2640)).toBeCloseTo(10, 4);
  });

  it("calculates pip value for USD-base pairs using price conversion", () => {
    expect(pipValueUsd(USDJPY, 1, 150)).toBeCloseTo(1000 / 150, 4);
  });

  it("calculates required margin with leverage", () => {
    expect(requiredMarginUsd(EURUSD, 0.1, 20, 1.1)).toBeCloseTo(550, 2);
    expect(requiredMarginUsd(USDJPY, 0.1, 50, 150)).toBeCloseTo(200, 2);
  });
});

describe("simulateBacktest SL/TP and P&L", () => {
  const makeCandles = (prices: Array<[number, number, number, number]>): OhlcCandle[] =>
    prices.map(([o, h, l, c], idx) => ({
      time: 1700000000 + idx * 3600,
      iso: new Date((1700000000 + idx * 3600) * 1000).toISOString(),
      open: o,
      high: h,
      low: l,
      close: c,
    }));

  it("triggers take-profit on a long trade and deducts spread cost", () => {
    const candles = makeCandles([
      [1.1, 1.101, 1.099, 1.1],
      [1.1, 1.101, 1.099, 1.1],
      [1.1, 1.1045, 1.0995, 1.103],
      [1.103, 1.104, 1.102, 1.103],
    ]);

    const res = simulateBacktest(
      candles,
      EURUSD,
      {
        pair: "EURUSD",
        timeframe: "1h",
        start_date: "2026-12-01",
        end_date: "2026-12-20",
        side: "buy",
        hold_bars: 10,
        size_lots: 1,
        leverage: 20,
        stop_loss_pips: 20,
        take_profit_pips: 40,
        initial_capital: 10000,
      },
      1
    );

    expect(res.trade.exit_reason).toBe("take_profit");
    expect(res.trade.pips).toBeCloseTo(40, 1);
    expect(res.trade.gross_pnl).toBeCloseTo(400, 1);
    expect(res.trade.spread_cost).toBeCloseTo(8, 1);
    expect(res.trade.net_pnl).toBeCloseTo(392, 1);
    expect(res.summary.ending_equity).toBeCloseTo(10392, 1);
  });

  it("prioritizes stop-loss conservatively when both SL and TP are inside one bar", () => {
    const candles = makeCandles([
      [1.1, 1.101, 1.099, 1.1],
      [1.1, 1.101, 1.099, 1.1],
      [1.1, 1.106, 1.097, 1.102],
    ]);

    const res = simulateBacktest(
      candles,
      EURUSD,
      {
        pair: "EURUSD",
        timeframe: "1h",
        start_date: "2026-12-01",
        end_date: "2026-12-20",
        side: "buy",
        hold_bars: 5,
        size_lots: 0.5,
        leverage: 20,
        stop_loss_pips: 20,
        take_profit_pips: 40,
        initial_capital: 5000,
      },
      1
    );

    expect(res.trade.exit_reason).toBe("stop_loss");
    expect(res.trade.pips).toBeCloseTo(-20, 1);
    expect(res.trade.net_pnl).toBeLessThan(0);
    expect(res.summary.max_drawdown_pct).toBeGreaterThan(0);
  });
});

describe("Monte Carlo percentiles & simulation", () => {
  it("computes ordered linear-interpolated percentiles", () => {
    const arr = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    expect(percentile(arr, 50)).toBeCloseTo(55, 4);
    const pcts = computePercentiles(arr);
    expect(pcts.p5).toBeLessThanOrEqual(pcts.p25);
    expect(pcts.p25).toBeLessThanOrEqual(pcts.p50);
    expect(pcts.p50).toBeLessThanOrEqual(pcts.p75);
    expect(pcts.p75).toBeLessThanOrEqual(pcts.p95);
  });

  it("is deterministic for a fixed seed and produces valid fan ordering", () => {
    const req = {
      pair: "EURUSD",
      side: "buy" as const,
      size_lots: 0.2,
      leverage: 20,
      stop_loss_pips: 35,
      take_profit_pips: 70,
      initial_capital: 10000,
      n_paths: 200,
      horizon_bars: 20,
      annual_vol_pct: 9,
      annual_drift_pct: 0,
      seed: 12345,
    };
    const a = simulateMonteCarlo(EURUSD, 1.0842, req);
    const b = simulateMonteCarlo(EURUSD, 1.0842, req);

    expect(a.percentiles).toEqual(b.percentiles);
    expect(a.probability_of_loss_pct).toBeGreaterThanOrEqual(0);
    expect(a.probability_of_loss_pct).toBeLessThanOrEqual(100);
    expect(a.fan_series).toHaveLength(21);
    const last = a.fan_series[a.fan_series.length - 1];
    expect(last.p5).toBeLessThanOrEqual(last.p50);
    expect(last.p50).toBeLessThanOrEqual(last.p95);
    expect(a.histogram.reduce((s, h) => s + h.count, 0)).toBe(200);
  });
});

describe("Practice game scoring & stats", () => {
  it("scores direction + target bonus + checklist bonus", () => {
    const res = scorePracticePrediction({
      cutoffClose: 1.08,
      revealClose: 1.0835,
      pipSize: 0.0001,
      prediction: "up",
      targetPips: 25,
      checklistCount: 2,
    });
    expect(res.actualDirection).toBe("up");
    expect(res.actualMovePips).toBeCloseTo(35, 1);
    expect(res.isCorrect).toBe(true);
    expect(res.targetHit).toBe(true);
    expect(res.scoreDelta).toBe(17);
  });

  it("computes accuracy, current/best streak, and checklist breakdown", () => {
    const agg = aggregatePracticeStats(
      [
        {
          round_id: "r3",
          pair: "EURUSD",
          timeframe: "1h",
          timestamp: "2026-12-29T12:00:00Z",
          prediction: "up",
          actual_direction: "up",
          actual_move_pips: 12,
          is_correct: true,
          target_hit: false,
          checklist_ids: ["trend"],
        },
        {
          round_id: "r2",
          pair: "EURUSD",
          timeframe: "1h",
          timestamp: "2026-12-29T11:00:00Z",
          prediction: "down",
          actual_direction: "up",
          actual_move_pips: 8,
          is_correct: false,
          target_hit: false,
          checklist_ids: ["sr"],
        },
        {
          round_id: "r1",
          pair: "EURUSD",
          timeframe: "1h",
          timestamp: "2026-12-29T10:00:00Z",
          prediction: "up",
          actual_direction: "up",
          actual_move_pips: 15,
          is_correct: true,
          target_hit: true,
          checklist_ids: ["trend", "sr"],
        },
      ],
      [
        { id: "trend", label: "Trend", description: "" },
        { id: "sr", label: "S/R", description: "" },
      ]
    );
    expect(agg.total_rounds).toBe(3);
    expect(agg.correct_rounds).toBe(2);
    expect(agg.accuracy_pct).toBeCloseTo(66.67, 1);
    expect(agg.current_streak).toBe(1);
    expect(agg.best_streak).toBe(1);
    expect(agg.checklist_accuracy.find((c) => c.id === "trend")?.accuracy_pct).toBe(100);
    expect(agg.checklist_accuracy.find((c) => c.id === "sr")?.accuracy_pct).toBe(50);
  });
});
