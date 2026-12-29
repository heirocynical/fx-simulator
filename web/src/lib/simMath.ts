import type {
  BacktestRequest,
  BacktestSummary,
  BacktestTrade,
  ChecklistOption,
  ChecklistStat,
  DirectionPrediction,
  EquityPoint,
  HistogramBin,
  Instrument,
  MonteCarloFanPoint,
  MonteCarloPercentiles,
  MonteCarloRequest,
  OhlcCandle,
  PracticeHistoryEntry,
  TradeSide,
} from "../api/types";

export function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sampleNormal(rng: () => number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export function pipValueUsd(instrument: Instrument, sizeLots: number, referencePrice: number): number {
  const safePrice = Math.max(1e-6, referencePrice);
  const units = instrument.contract_size * sizeLots;
  if (instrument.quote === "USD") {
    return instrument.pip_size * units;
  }
  return (instrument.pip_size * units) / safePrice;
}

export function requiredMarginUsd(
  instrument: Instrument,
  sizeLots: number,
  leverage: number,
  referencePrice: number
): number {
  const safeLev = Math.max(1, leverage);
  const notionalUsd =
    instrument.base === "USD"
      ? instrument.contract_size * sizeLots
      : instrument.contract_size * sizeLots * referencePrice;
  return notionalUsd / safeLev;
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 1) return sorted[0];
  const clamped = Math.min(100, Math.max(0, p));
  const idx = (clamped / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  const weight = idx - lo;
  return sorted[lo] * (1 - weight) + sorted[hi] * weight;
}

export function computePercentiles(values: number[]): MonteCarloPercentiles {
  return {
    p5: round2(percentile(values, 5)),
    p25: round2(percentile(values, 25)),
    p50: round2(percentile(values, 50)),
    p75: round2(percentile(values, 75)),
    p95: round2(percentile(values, 95)),
  };
}

export function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function roundTo(v: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}

export function simulateBacktest(
  candles: OhlcCandle[],
  instrument: Instrument,
  req: BacktestRequest,
  entryIndex = 12
): {
  entry_index: number;
  exit_index: number;
  trade: BacktestTrade;
  equity_curve: EquityPoint[];
  summary: BacktestSummary;
} {
  if (candles.length < 3) {
    throw new Error("At least 3 candles are required to run a backtest.");
  }

  const safeEntry = Math.min(Math.max(0, entryIndex), candles.length - 2);
  const entryCandle = candles[safeEntry];
  const entryPrice = entryCandle.close;
  const dir = req.side === "buy" ? 1 : -1;

  const slDist = req.stop_loss_pips * instrument.pip_size;
  const tpDist = req.take_profit_pips * instrument.pip_size;

  const stopLossPrice = roundTo(entryPrice - dir * slDist, instrument.decimals);
  const takeProfitPrice = roundTo(entryPrice + dir * tpDist, instrument.decimals);
  const marginUsed = round2(requiredMarginUsd(instrument, req.size_lots, req.leverage, entryPrice));
  const pipVal = pipValueUsd(instrument, req.size_lots, entryPrice);
  const spreadCost = round2(instrument.typical_spread_pips * pipVal);

  const maxExit = Math.min(candles.length - 1, safeEntry + Math.max(1, req.hold_bars));
  let exitIndex = maxExit;
  let exitPrice = candles[maxExit].close;
  let exitReason: BacktestTrade["exit_reason"] = "hold_expired";

  const equityCurve: EquityPoint[] = [];
  let peakEquity = req.initial_capital;
  let maxDrawdownPct = 0;

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    let currentEquity = req.initial_capital;

    if (i < safeEntry) {
      currentEquity = req.initial_capital;
    } else if (i === safeEntry) {
      currentEquity = req.initial_capital - spreadCost;
    } else if (i <= exitIndex) {
      const slHit =
        req.stop_loss_pips > 0 &&
        (req.side === "buy" ? c.low <= stopLossPrice : c.high >= stopLossPrice);
      const tpHit =
        req.take_profit_pips > 0 &&
        (req.side === "buy" ? c.high >= takeProfitPrice : c.low <= takeProfitPrice);

      if (slHit) {
        exitIndex = i;
        exitPrice = stopLossPrice;
        exitReason = "stop_loss";
      } else if (tpHit) {
        exitIndex = i;
        exitPrice = takeProfitPrice;
        exitReason = "take_profit";
      }

      const markPrice = i === exitIndex ? exitPrice : c.close;
      const movePips = ((markPrice - entryPrice) * dir) / instrument.pip_size;
      const markNet = movePips * pipVal - spreadCost;
      currentEquity = Math.max(0, req.initial_capital + markNet);

      if (currentEquity <= 0 && exitReason === "hold_expired") {
        exitIndex = i;
        exitPrice = markPrice;
        exitReason = "margin_call";
      }
    } else {
      const movePips = ((exitPrice - entryPrice) * dir) / instrument.pip_size;
      currentEquity = Math.max(0, req.initial_capital + movePips * pipVal - spreadCost);
    }

    if (currentEquity > peakEquity) peakEquity = currentEquity;
    const ddPct = peakEquity > 0 ? ((peakEquity - currentEquity) / peakEquity) * 100 : 0;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

    equityCurve.push({
      bar: i,
      time: c.time,
      iso: c.iso,
      equity: round2(currentEquity),
      drawdown_pct: round2(-ddPct),
    });
  }

  const finalPips = round2(((exitPrice - entryPrice) * dir) / instrument.pip_size);
  const grossPnl = round2(finalPips * pipVal);
  const netPnl = round2(Math.max(-req.initial_capital, grossPnl - spreadCost));
  const endingEquity = round2(Math.max(0, req.initial_capital + netPnl));
  const roePct = marginUsed > 0 ? round2((netPnl / marginUsed) * 100) : 0;
  const returnPct = req.initial_capital > 0 ? round2((netPnl / req.initial_capital) * 100) : 0;

  const trade: BacktestTrade = {
    pair: req.pair,
    side: req.side,
    entry_time: entryCandle.time,
    entry_iso: entryCandle.iso,
    entry_price: roundTo(entryPrice, instrument.decimals),
    exit_time: candles[exitIndex].time,
    exit_iso: candles[exitIndex].iso,
    exit_price: roundTo(exitPrice, instrument.decimals),
    stop_loss_price: stopLossPrice,
    take_profit_price: takeProfitPrice,
    exit_reason: exitReason,
    pips: finalPips,
    gross_pnl: grossPnl,
    spread_cost: spreadCost,
    net_pnl: netPnl,
    roe_pct: roePct,
    margin_used: marginUsed,
  };

  const summary: BacktestSummary = {
    initial_capital: req.initial_capital,
    ending_equity: endingEquity,
    net_pnl: netPnl,
    return_pct: returnPct,
    max_drawdown_pct: round2(maxDrawdownPct),
    margin_used: marginUsed,
    risk_reward_planned:
      req.stop_loss_pips > 0 ? round2(req.take_profit_pips / req.stop_loss_pips) : 0,
    exit_reason: exitReason,
  };

  return { entry_index: safeEntry, exit_index: exitIndex, trade, equity_curve: equityCurve, summary };
}

export function simulateMonteCarlo(
  instrument: Instrument,
  startPrice: number,
  req: MonteCarloRequest
): {
  probability_of_loss_pct: number;
  expected_pnl: number;
  percentiles: MonteCarloPercentiles;
  fan_series: MonteCarloFanPoint[];
  histogram: HistogramBin[];
} {
  const nPaths = Math.min(2000, Math.max(50, Math.floor(req.n_paths)));
  const horizon = Math.min(120, Math.max(5, Math.floor(req.horizon_bars)));
  const rng = createPrng(req.seed ?? 42026);
  const dt = 1 / 252;
  const mu = req.annual_drift_pct / 100;
  const sigma = Math.max(0.01, req.annual_vol_pct / 100);
  const dir = req.side === "buy" ? 1 : -1;

  const pipVal = pipValueUsd(instrument, req.size_lots, startPrice);
  const spreadCost = instrument.typical_spread_pips * pipVal;
  const slPrice = startPrice - dir * req.stop_loss_pips * instrument.pip_size;
  const tpPrice = startPrice + dir * req.take_profit_pips * instrument.pip_size;

  const stepEquities: number[][] = Array.from({ length: horizon + 1 }, () => new Array<number>(nPaths));
  const terminalPnls = new Array<number>(nPaths);

  for (let p = 0; p < nPaths; p++) {
    let price = startPrice;
    let lockedPnl: number | null = null;
    stepEquities[0][p] = req.initial_capital;

    for (let s = 1; s <= horizon; s++) {
      if (lockedPnl === null) {
        const z = sampleNormal(rng);
        price = price * Math.exp((mu - 0.5 * sigma * sigma) * dt + sigma * Math.sqrt(dt) * z);

        const slHit =
          req.stop_loss_pips > 0 && (req.side === "buy" ? price <= slPrice : price >= slPrice);
        const tpHit =
          req.take_profit_pips > 0 && (req.side === "buy" ? price >= tpPrice : price <= tpPrice);

        if (slHit) {
          lockedPnl = -req.stop_loss_pips * pipVal - spreadCost;
        } else if (tpHit) {
          lockedPnl = req.take_profit_pips * pipVal - spreadCost;
        }
      }

      const pnl =
        lockedPnl !== null
          ? lockedPnl
          : (((price - startPrice) * dir) / instrument.pip_size) * pipVal - spreadCost;
      const eq = Math.max(0, req.initial_capital + pnl);
      stepEquities[s][p] = eq;

      if (s === horizon) {
        terminalPnls[p] = round2(eq - req.initial_capital);
      }
    }
  }

  const fanSeries: MonteCarloFanPoint[] = stepEquities.map((arr, step) => ({
    step,
    p5: round2(percentile(arr, 5)),
    p25: round2(percentile(arr, 25)),
    p50: round2(percentile(arr, 50)),
    p75: round2(percentile(arr, 75)),
    p95: round2(percentile(arr, 95)),
  }));

  const lossCount = terminalPnls.filter((v) => v < 0).length;
  const probLoss = round2((lossCount / nPaths) * 100);
  const expectedPnl = round2(terminalPnls.reduce((acc, v) => acc + v, 0) / nPaths);
  const percentiles = computePercentiles(terminalPnls);

  const minPnl = Math.min(...terminalPnls);
  const maxPnl = Math.max(...terminalPnls);
  const binCount = 12;
  const span = Math.max(1, maxPnl - minPnl);
  const binWidth = span / binCount;
  const histogram: HistogramBin[] = Array.from({ length: binCount }, (_, i) => {
    const lo = minPnl + i * binWidth;
    const hi = lo + binWidth;
    const prefix = lo >= 0 ? "+" : "";
    return {
      label: prefix + "$" + String(Math.round(lo)),
      min: round2(lo),
      max: round2(hi),
      count: 0,
      isLoss: (lo + hi) / 2 < 0,
    };
  });

  for (const val of terminalPnls) {
    const idx = Math.min(binCount - 1, Math.max(0, Math.floor((val - minPnl) / binWidth)));
    histogram[idx].count += 1;
  }

  return {
    probability_of_loss_pct: probLoss,
    expected_pnl: expectedPnl,
    percentiles,
    fan_series: fanSeries,
    histogram,
  };
}

export function scorePracticePrediction(params: {
  cutoffClose: number;
  revealClose: number;
  pipSize: number;
  prediction: DirectionPrediction;
  targetPips?: number;
  checklistCount: number;
}): {
  actualDirection: DirectionPrediction;
  actualMovePips: number;
  isCorrect: boolean;
  targetHit: boolean;
  scoreDelta: number;
  feedback: string;
} {
  const diff = params.revealClose - params.cutoffClose;
  const actualMovePips = round2(diff / params.pipSize);
  const actualDirection: DirectionPrediction = diff >= 0 ? "up" : "down";
  const isCorrect = params.prediction === actualDirection;

  const targetPips = params.targetPips && params.targetPips > 0 ? params.targetPips : undefined;
  const directionalMove = params.prediction === "up" ? actualMovePips : -actualMovePips;
  const targetHit = Boolean(targetPips && directionalMove >= targetPips);

  let scoreDelta = isCorrect ? 10 : -4;
  if (targetHit) scoreDelta += 5;
  if (params.checklistCount >= 2 && isCorrect) scoreDelta += 2;

  const absMove = Math.abs(actualMovePips).toFixed(1);
  const dirWord = actualDirection === "up" ? "higher" : "lower";
  let feedback: string;
  if (isCorrect && targetHit) {
    feedback = "Strong read - price moved " + absMove + " pips " + dirWord + ", hitting your " + String(targetPips) + "-pip target.";
  } else if (isCorrect) {
    feedback =
      "Direction correct - price moved " +
      absMove +
      " pips " +
      dirWord +
      " over the reveal window." +
      (targetPips ? " Your " + String(targetPips) + "-pip target was not reached." : "");
  } else {
    feedback =
      "Price moved " +
      absMove +
      " pips " +
      dirWord +
      ", opposite to your " +
      params.prediction.toUpperCase() +
      " call. Review which checklist cues conflicted with structure.";
  }

  return { actualDirection, actualMovePips, isCorrect, targetHit, scoreDelta, feedback };
}

export function aggregatePracticeStats(
  history: PracticeHistoryEntry[],
  checklistOptions: ChecklistOption[]
): {
  total_rounds: number;
  correct_rounds: number;
  accuracy_pct: number;
  current_streak: number;
  best_streak: number;
  checklist_accuracy: ChecklistStat[];
} {
  const total = history.length;
  const correct = history.filter((h) => h.is_correct).length;
  const accuracy = total > 0 ? round2((correct / total) * 100) : 0;

  const chronological = [...history].reverse();
  let running = 0;
  let best = 0;
  for (const h of chronological) {
    if (h.is_correct) {
      running += 1;
      if (running > best) best = running;
    } else {
      running = 0;
    }
  }
  const currentStreak = running;

  const checklistAccuracy: ChecklistStat[] = checklistOptions.map((opt) => {
    const tagged = history.filter((h) => h.checklist_ids.includes(opt.id));
    const hits = tagged.filter((h) => h.is_correct).length;
    return {
      id: opt.id,
      label: opt.label,
      attempts: tagged.length,
      correct: hits,
      accuracy_pct: tagged.length > 0 ? round2((hits / tagged.length) * 100) : 0,
    };
  });

  return {
    total_rounds: total,
    correct_rounds: correct,
    accuracy_pct: accuracy,
    current_streak: currentStreak,
    best_streak: best,
    checklist_accuracy: checklistAccuracy,
  };
}

export function computePaperPnl(
  instrument: Instrument,
  side: TradeSide,
  sizeLots: number,
  entryPrice: number,
  currentPrice: number
): { pips: number; pnl: number } {
  const dir = side === "buy" ? 1 : -1;
  const pips = round2(((currentPrice - entryPrice) * dir) / instrument.pip_size);
  const pnl = round2(pips * pipValueUsd(instrument, sizeLots, currentPrice));
  return { pips, pnl };
}
