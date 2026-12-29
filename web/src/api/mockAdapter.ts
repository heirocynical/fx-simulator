import {
  aggregatePracticeStats,
  computePaperPnl,
  createPrng,
  round2,
  roundTo,
  sampleNormal,
  scorePracticePrediction,
  simulateBacktest,
  simulateMonteCarlo,
} from "../lib/simMath";
import type {
  BacktestRequest,
  BacktestResponse,
  ChecklistOption,
  DocDetailResponse,
  DocsListResponse,
  FxApiClient,
  HistoryResponse,
  Instrument,
  InstrumentsResponse,
  LatestRatesResponse,
  MetaResponse,
  MonteCarloRequest,
  MonteCarloResponse,
  OhlcCandle,
  OpenPaperPositionRequest,
  PaperClosedTrade,
  PaperPosition,
  PaperSessionResponse,
  PracticeHistoryEntry,
  PracticeRevealRequest,
  PracticeRevealResponse,
  PracticeRoundResponse,
  PracticeStatsResponse,
  ProvidersStatusResponse,
  RateQuote,
  Timeframe,
} from "./types";

const DEMO_AS_OF = "2026-12-29T16:15:00Z";
const DEMO_SOURCE = "Offline seeded mock adapter (demo fixtures)";
const DELAY_NOTE = "Delayed / indicative (~15 min lag in live mode; synthetic in offline demo)";

export const DISCLAIMER_TEXT =
  "Educational and research simulator only - not financial advice. No strategy, backtest, or practice score guarantees future trading profits. Forex and precious-metals leverage carries substantial risk of loss.";

export const INSTRUMENTS: Instrument[] = [
  { symbol: "EURUSD", base: "EUR", quote: "USD", name: "Euro / US Dollar", asset_class: "major", pip_size: 0.0001, decimals: 4, contract_size: 100000, typical_spread_pips: 0.8 },
  { symbol: "GBPUSD", base: "GBP", quote: "USD", name: "British Pound / US Dollar", asset_class: "major", pip_size: 0.0001, decimals: 4, contract_size: 100000, typical_spread_pips: 1.1 },
  { symbol: "USDJPY", base: "USD", quote: "JPY", name: "US Dollar / Japanese Yen", asset_class: "major", pip_size: 0.01, decimals: 2, contract_size: 100000, typical_spread_pips: 0.9 },
  { symbol: "USDCHF", base: "USD", quote: "CHF", name: "US Dollar / Swiss Franc", asset_class: "major", pip_size: 0.0001, decimals: 4, contract_size: 100000, typical_spread_pips: 1.2 },
  { symbol: "USDCAD", base: "USD", quote: "CAD", name: "US Dollar / Canadian Dollar", asset_class: "major", pip_size: 0.0001, decimals: 4, contract_size: 100000, typical_spread_pips: 1.3 },
  { symbol: "AUDUSD", base: "AUD", quote: "USD", name: "Australian Dollar / US Dollar", asset_class: "major", pip_size: 0.0001, decimals: 4, contract_size: 100000, typical_spread_pips: 1.0 },
  { symbol: "NZDUSD", base: "NZD", quote: "USD", name: "New Zealand Dollar / US Dollar", asset_class: "major", pip_size: 0.0001, decimals: 4, contract_size: 100000, typical_spread_pips: 1.4 },
  { symbol: "XAUUSD", base: "XAU", quote: "USD", name: "Gold Spot / US Dollar", asset_class: "metal", pip_size: 0.1, decimals: 2, contract_size: 100, typical_spread_pips: 2.5 },
  { symbol: "XAGUSD", base: "XAG", quote: "USD", name: "Silver Spot / US Dollar", asset_class: "metal", pip_size: 0.01, decimals: 3, contract_size: 5000, typical_spread_pips: 2.0 },
  { symbol: "XPTUSD", base: "XPT", quote: "USD", name: "Platinum Spot / US Dollar", asset_class: "metal", pip_size: 0.1, decimals: 2, contract_size: 50, typical_spread_pips: 4.0 },
  { symbol: "USDSEK", base: "USD", quote: "SEK", name: "US Dollar / Swedish Krona", asset_class: "cross", pip_size: 0.001, decimals: 4, contract_size: 100000, typical_spread_pips: 2.6 },
  { symbol: "USDNOK", base: "USD", quote: "NOK", name: "US Dollar / Norwegian Krone", asset_class: "cross", pip_size: 0.001, decimals: 4, contract_size: 100000, typical_spread_pips: 2.8 },
  { symbol: "USDDKK", base: "USD", quote: "DKK", name: "US Dollar / Danish Krone", asset_class: "cross", pip_size: 0.0001, decimals: 4, contract_size: 100000, typical_spread_pips: 1.8 },
  { symbol: "USDSGD", base: "USD", quote: "SGD", name: "US Dollar / Singapore Dollar", asset_class: "cross", pip_size: 0.0001, decimals: 4, contract_size: 100000, typical_spread_pips: 1.6 },
  { symbol: "USDHKD", base: "USD", quote: "HKD", name: "US Dollar / Hong Kong Dollar", asset_class: "cross", pip_size: 0.0001, decimals: 4, contract_size: 100000, typical_spread_pips: 1.5 },
  { symbol: "USDCNY", base: "USD", quote: "CNY", name: "US Dollar / Chinese Yuan", asset_class: "em", pip_size: 0.0001, decimals: 4, contract_size: 100000, typical_spread_pips: 3.0 },
  { symbol: "USDINR", base: "USD", quote: "INR", name: "US Dollar / Indian Rupee", asset_class: "em", pip_size: 0.01, decimals: 2, contract_size: 100000, typical_spread_pips: 2.5 },
  { symbol: "USDMXN", base: "USD", quote: "MXN", name: "US Dollar / Mexican Peso", asset_class: "em", pip_size: 0.001, decimals: 4, contract_size: 100000, typical_spread_pips: 3.4 },
  { symbol: "USDBRL", base: "USD", quote: "BRL", name: "US Dollar / Brazilian Real", asset_class: "em", pip_size: 0.0001, decimals: 4, contract_size: 100000, typical_spread_pips: 4.0 },
  { symbol: "USDZAR", base: "USD", quote: "ZAR", name: "US Dollar / South African Rand", asset_class: "em", pip_size: 0.001, decimals: 4, contract_size: 100000, typical_spread_pips: 4.5 },
  { symbol: "USDKRW", base: "USD", quote: "KRW", name: "US Dollar / South Korean Won", asset_class: "em", pip_size: 0.1, decimals: 2, contract_size: 100000, typical_spread_pips: 3.5 },
  { symbol: "USDTWD", base: "USD", quote: "TWD", name: "US Dollar / New Taiwan Dollar", asset_class: "em", pip_size: 0.01, decimals: 2, contract_size: 100000, typical_spread_pips: 3.0 },
  { symbol: "USDPLN", base: "USD", quote: "PLN", name: "US Dollar / Polish Zloty", asset_class: "em", pip_size: 0.0001, decimals: 4, contract_size: 100000, typical_spread_pips: 2.8 },
  { symbol: "USDTRY", base: "USD", quote: "TRY", name: "US Dollar / Turkish Lira", asset_class: "em", pip_size: 0.001, decimals: 4, contract_size: 100000, typical_spread_pips: 6.0 },
  { symbol: "USDTHB", base: "USD", quote: "THB", name: "US Dollar / Thai Baht", asset_class: "em", pip_size: 0.01, decimals: 2, contract_size: 100000, typical_spread_pips: 3.2 },
  { symbol: "USDCZK", base: "USD", quote: "CZK", name: "US Dollar / Czech Koruna", asset_class: "em", pip_size: 0.001, decimals: 3, contract_size: 100000, typical_spread_pips: 3.0 },
  { symbol: "USDHUF", base: "USD", quote: "HUF", name: "US Dollar / Hungarian Forint", asset_class: "em", pip_size: 0.01, decimals: 2, contract_size: 100000, typical_spread_pips: 3.5 },
  { symbol: "USDILS", base: "USD", quote: "ILS", name: "US Dollar / Israeli Shekel", asset_class: "em", pip_size: 0.0001, decimals: 4, contract_size: 100000, typical_spread_pips: 3.0 },
  { symbol: "USDAED", base: "USD", quote: "AED", name: "US Dollar / UAE Dirham", asset_class: "em", pip_size: 0.0001, decimals: 4, contract_size: 100000, typical_spread_pips: 1.5 },
  { symbol: "USDSAR", base: "USD", quote: "SAR", name: "US Dollar / Saudi Riyal", asset_class: "em", pip_size: 0.0001, decimals: 4, contract_size: 100000, typical_spread_pips: 1.5 },
];

const BASE_PRICES: Record<string, number> = {
  EURUSD: 1.0842, GBPUSD: 1.2695, USDJPY: 154.35, USDCHF: 0.8842, USDCAD: 1.4125,
  AUDUSD: 0.6485, NZDUSD: 0.5892, XAUUSD: 2642.5, XAGUSD: 30.485, XPTUSD: 948.2,
  USDSEK: 10.892, USDNOK: 11.145, USDDKK: 6.881, USDSGD: 1.3465, USDHKD: 7.7745,
  USDCNY: 7.268, USDINR: 85.14, USDMXN: 20.325, USDBRL: 6.085, USDZAR: 18.42,
  USDKRW: 1442.5, USDTWD: 32.64, USDPLN: 4.062, USDTRY: 35.18, USDTHB: 34.26,
  USDCZK: 23.94, USDHUF: 389.4, USDILS: 3.642, USDAED: 3.6725, USDSAR: 3.751,
};

export const CHECKLIST_OPTIONS: ChecklistOption[] = [
  { id: "trend", label: "Trend structure", description: "Higher highs/lows or clear directional slope" },
  { id: "sr", label: "Support / Resistance", description: "Price reacting near a prior swing level" },
  { id: "pattern", label: "Candlestick pattern", description: "Pin bar, engulfing, or inside-bar break" },
  { id: "momentum", label: "Momentum shift", description: "Expansion or exhaustion in candle bodies" },
  { id: "rr", label: "Asymmetric R:R", description: "Clear invalidation point with room to target" },
];

const PLACEHOLDER_DOCS: DocDetailResponse[] = [
  {
    slug: "fx-basics",
    title: "Forex & Metals Basics",
    category: "Foundations",
    summary: "Pips, lot sizes, leverage, margin, and bid-ask spreads explained clearly.",
    reading_minutes: 5,
    data_source: DEMO_SOURCE,
    delayed: false,
    as_of: DEMO_AS_OF,
    markdown: [
      "> **Offline Preview Guide:** Full guides are authored in docs/ and served via GET /api/docs. This compact preview keeps the reader functional offline.",
      "",
      "## How Currency Pairs Work",
      "Every forex quote expresses the value of one **base currency** in units of a **quote currency**. In EUR/USD = 1.0842, one Euro buys 1.0842 US Dollars. Spot metals (XAU/USD, XAG/USD, XPT/USD) quote one troy ounce in USD.",
      "",
      "## Pips, Lots, and Spreads",
      "- **Pip:** The standard price increment - 0.0001 for most pairs, 0.01 for JPY pairs, and 0.10 for spot gold.",
      "- **Lot size:** One standard FX lot is 100,000 base units; a mini lot is 0.10 (10,000 units); a micro lot is 0.01 (1,000 units).",
      "- **Spread:** The gap between bid and ask. Spread is an immediate transaction cost paid on entry.",
      "",
      "## Leverage & Margin",
      "Leverage lets a trader control a larger notional position with a smaller margin deposit. At 20:1 leverage, controlling $10,000 notional requires $500 margin - meaning a 5% adverse move wipes out the margin deposit. Treat leverage as a **risk multiplier**, not free capital.",
    ].join("\n"),
  },
  {
    slug: "risk-management",
    title: "Risk Management & Position Sizing",
    category: "Risk",
    summary: "Fixed-fractional sizing, stop placement, and why risk of ruin dominates strategy edge.",
    reading_minutes: 6,
    data_source: DEMO_SOURCE,
    delayed: false,
    as_of: DEMO_AS_OF,
    markdown: [
      "> **Offline Preview Guide:** Served from /api/docs/risk-management when connected to the backend.",
      "",
      "## Fixed-Fractional Position Sizing",
      "Decide the maximum dollar loss *before* entering a trade - commonly 0.5% to 1.0% of account equity.",
      "",
      "    Position Size (lots) = (Account Equity * Risk %) / (Stop Distance in Pips * Pip Value per Lot)",
      "",
      "## Stop-Loss Discipline",
      "A stop-loss marks the price where your thesis is invalidated. Widening a stop after entry turns a planned small loss into an uncontrolled tail event.",
      "",
      "## Risk of Ruin & Drawdown Math",
      "Drawdowns are asymmetric:",
      "- A 10% drawdown requires an 11.1% gain to recover.",
      "- A 50% drawdown requires a 100% gain to recover.",
      "- Use the **Monte Carlo** tab in the Strategy Tester to inspect the 5th-percentile outcome, not just the median.",
    ].join("\n"),
  },
  {
    slug: "candlestick-patterns",
    title: "Reading Candlestick Structure",
    category: "Price Action",
    summary: "Bodies, wicks, engulfing bars, rejection pins, and context over memorization.",
    reading_minutes: 5,
    data_source: DEMO_SOURCE,
    delayed: false,
    as_of: DEMO_AS_OF,
    markdown: [
      "> **Offline Preview Guide:** Served from /api/docs/candlestick-patterns when connected to the backend.",
      "",
      "## Anatomy of a Candle",
      "Each OHLC bar compresses an entire battle between buyers and sellers into four numbers: **Open**, **High**, **Low**, and **Close**.",
      "- **Long body:** Directional conviction into the close.",
      "- **Long wick:** Price tested a level and was rejected before the bar closed.",
      "",
      "## Context Matters More Than Names",
      "A bullish pin bar at a multi-week support zone carries very different information than the same shape in the middle of choppy range noise. Practice tagging **Trend structure** and **Support/Resistance** alongside patterns in the Chart-Reading Game.",
    ].join("\n"),
  },
  {
    slug: "analysis-methods",
    title: "Technical & Fundamental Analysis",
    category: "Analysis",
    summary: "Combining market structure with macro rate differentials and scheduled catalysts.",
    reading_minutes: 5,
    data_source: DEMO_SOURCE,
    delayed: false,
    as_of: DEMO_AS_OF,
    markdown: [
      "> **Offline Preview Guide:** Served from /api/docs/analysis-methods when connected to the backend.",
      "",
      "## Technical Analysis",
      "Focuses on observable price structure: trend regimes, volatility expansion/compression, and key liquidity levels. Technical setups describe *where* risk is defined, not a certainty of direction.",
      "",
      "## Fundamental Drivers in FX & Metals",
      "- **Interest-rate differentials:** Central bank policy expectations drive medium-term currency flows.",
      "- **Inflation & labor releases:** CPI and payroll surprises reprice yields rapidly and widen spreads.",
      "- **Real yields & USD strength:** Gold (XAUUSD) often responds inversely to rising real US yields.",
    ].join("\n"),
  },
  {
    slug: "trading-psychology",
    title: "Psychology, Discipline & Practice",
    category: "Mindset",
    summary: "Avoiding recency bias, revenge trading, and outcome bias through structured review.",
    reading_minutes: 4,
    data_source: DEMO_SOURCE,
    delayed: false,
    as_of: DEMO_AS_OF,
    markdown: [
      "> **Offline Preview Guide:** Served from /api/docs/trading-psychology when connected to the backend.",
      "",
      "## Process Over Single-Trade Outcomes",
      "A good decision can lose money, and a reckless bet can win once. Judge your chart-reading drills by **calibration over 30+ rounds**, not a single reveal.",
      "",
      "## Using Evidence Checklists",
      "Checking specific criteria before committing forces deliberate thinking and lets the Progress Dashboard show which cues actually improve your hit rate - and which ones are noise.",
    ].join("\n"),
  },
];

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getInstrument(symbol: string): Instrument {
  return INSTRUMENTS.find((i) => i.symbol === symbol) ?? INSTRUMENTS[0];
}

function stepSeconds(tf: Timeframe): number {
  if (tf === "15m") return 15 * 60;
  if (tf === "1h") return 60 * 60;
  return 24 * 60 * 60;
}

export function generateMockCandles(
  pair: string,
  timeframe: Timeframe,
  count = 90,
  seedOffset = 0,
  endUnix = 1798560000
): OhlcCandle[] {
  const inst = getInstrument(pair);
  const basePrice = BASE_PRICES[inst.symbol] ?? 1.1;
  const rng = createPrng(hashString(inst.symbol + ":" + timeframe + ":" + String(seedOffset)));
  const dt = stepSeconds(timeframe);
  const barVol =
    timeframe === "1d"
      ? inst.asset_class === "metal" ? 0.011 : 0.0055
      : timeframe === "1h"
      ? inst.asset_class === "metal" ? 0.0032 : 0.0017
      : 0.0009;

  const phase = rng() * Math.PI * 2;
  const candles: OhlcCandle[] = [];
  let price = basePrice * (0.985 + rng() * 0.03);

  for (let i = 0; i < count; i++) {
    const t = endUnix - (count - 1 - i) * dt;
    const wave = Math.sin(phase + i * 0.14) * barVol * 0.35;
    const shock = sampleNormal(rng) * barVol;
    const open = price;
    const close = Math.max(inst.pip_size * 10, open * (1 + wave + shock));
    const wickUp = Math.abs(sampleNormal(rng)) * barVol * 0.55 * open;
    const wickDn = Math.abs(sampleNormal(rng)) * barVol * 0.55 * open;
    const high = Math.max(open, close) + wickUp;
    const low = Math.max(inst.pip_size, Math.min(open, close) - wickDn);

    candles.push({
      time: t,
      iso: new Date(t * 1000).toISOString(),
      open: roundTo(open, inst.decimals),
      high: roundTo(high, inst.decimals),
      low: roundTo(low, inst.decimals),
      close: roundTo(close, inst.decimals),
      volume: Math.round(500 + rng() * 2500),
    });
    price = close;
  }

  return candles;
}

const HISTORY_STORAGE_KEY = "fx-sim-practice-history-v1";
const PAPER_STORAGE_KEY = "fx-sim-paper-session-v1";

function safeReadStorage<T>(key: string, fallback: T): T {
  try {
    if (typeof globalThis.localStorage === "undefined") return fallback;
    const raw = globalThis.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function safeWriteStorage(key: string, value: unknown): void {
  try {
    if (typeof globalThis.localStorage === "undefined") return;
    globalThis.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore in non-browser environments
  }
}

interface StoredRound {
  round_id: string;
  pair: string;
  timeframe: Timeframe;
  visible_candles: OhlcCandle[];
  hidden_candles: OhlcCandle[];
}

interface StoredPaperState {
  session_id: string;
  starting_balance: number;
  balance: number;
  tick_index: number;
  open_positions: PaperPosition[];
  closed_trades: PaperClosedTrade[];
}

function defaultPaperState(): StoredPaperState {
  return {
    session_id: "paper-demo-01",
    starting_balance: 10000,
    balance: 10000,
    tick_index: 0,
    open_positions: [
      {
        id: "pos-seed-1",
        pair: "EURUSD",
        side: "buy",
        size_lots: 0.1,
        leverage: 20,
        entry_price: 1.0828,
        current_price: 1.0842,
        stop_loss_price: 1.0798,
        take_profit_price: 1.0888,
        opened_at: "2026-12-29T14:30:00Z",
        unrealized_pnl: 14,
        pips: 14,
      },
    ],
    closed_trades: [
      {
        id: "closed-seed-1",
        pair: "XAUUSD",
        side: "sell",
        size_lots: 0.05,
        entry_price: 2648.4,
        exit_price: 2642.5,
        opened_at: "2026-12-29T11:15:00Z",
        closed_at: "2026-12-29T13:45:00Z",
        realized_pnl: 29.5,
        pips: 59,
      },
    ],
  };
}

function defaultPracticeHistory(): PracticeHistoryEntry[] {
  return [
    {
      round_id: "round-EURUSD-1h-1",
      pair: "EURUSD",
      timeframe: "1h",
      timestamp: "2026-12-29T15:10:00Z",
      prediction: "up",
      actual_direction: "up",
      actual_move_pips: 18.4,
      is_correct: true,
      target_hit: true,
      checklist_ids: ["trend", "sr"],
    },
    {
      round_id: "round-XAUUSD-1h-2",
      pair: "XAUUSD",
      timeframe: "1h",
      timestamp: "2026-12-29T15:24:00Z",
      prediction: "down",
      actual_direction: "down",
      actual_move_pips: -42.0,
      is_correct: true,
      target_hit: false,
      checklist_ids: ["sr", "pattern", "rr"],
    },
    {
      round_id: "round-USDJPY-1h-3",
      pair: "USDJPY",
      timeframe: "1h",
      timestamp: "2026-12-29T15:40:00Z",
      prediction: "up",
      actual_direction: "down",
      actual_move_pips: -21.5,
      is_correct: false,
      target_hit: false,
      checklist_ids: ["momentum"],
    },
    {
      round_id: "round-GBPUSD-1h-4",
      pair: "GBPUSD",
      timeframe: "1h",
      timestamp: "2026-12-29T15:55:00Z",
      prediction: "up",
      actual_direction: "up",
      actual_move_pips: 24.2,
      is_correct: true,
      target_hit: true,
      checklist_ids: ["trend", "pattern", "rr"],
    },
  ];
}

export class MockFxApiClient implements FxApiClient {
  readonly mode = "mock" as const;
  private rounds = new Map<string, StoredRound>();

  async getMeta(): Promise<MetaResponse> {
    return {
      data_source: DEMO_SOURCE,
      delayed: true,
      delay_note: DELAY_NOTE,
      as_of: DEMO_AS_OF,
      simulated: true,
      app_version: "0.1.0-mock",
      environment: "offline-demo",
      disclaimer: DISCLAIMER_TEXT,
    };
  }

  async getInstruments(): Promise<InstrumentsResponse> {
    return {
      data_source: DEMO_SOURCE,
      delayed: true,
      delay_note: DELAY_NOTE,
      as_of: DEMO_AS_OF,
      instruments: INSTRUMENTS,
    };
  }

  async getLatestRates(base = "USD"): Promise<LatestRatesResponse> {
    const quotes: RateQuote[] = INSTRUMENTS.map((inst) => {
      const candles = generateMockCandles(inst.symbol, "1h", 24, 7);
      const first = candles[0].open;
      const last = candles[candles.length - 1].close;
      const changePct = round2(((last - first) / first) * 100);
      const halfSpread = (inst.typical_spread_pips * inst.pip_size) / 2;
      const high24 = Math.max(...candles.map((c) => c.high));
      const low24 = Math.min(...candles.map((c) => c.low));

      return {
        symbol: inst.symbol,
        base: inst.base,
        quote: inst.quote,
        name: inst.name,
        asset_class: inst.asset_class,
        rate: last,
        bid: roundTo(last - halfSpread, inst.decimals),
        ask: roundTo(last + halfSpread, inst.decimals),
        spread_pips: inst.typical_spread_pips,
        change_24h_pct: changePct,
        high_24h: roundTo(high24, inst.decimals),
        low_24h: roundTo(low24, inst.decimals),
        decimals: inst.decimals,
        sparkline: candles.map((c) => c.close),
      };
    });

    return {
      data_source: DEMO_SOURCE,
      delayed: true,
      delay_note: DELAY_NOTE,
      as_of: DEMO_AS_OF,
      simulated: true,
      base,
      quotes,
    };
  }

  async getHistory(params: {
    pair: string;
    timeframe: Timeframe;
    start?: string;
    end?: string;
  }): Promise<HistoryResponse> {
    const candles = generateMockCandles(params.pair, params.timeframe, 100, 11);
    return {
      data_source: DEMO_SOURCE,
      delayed: true,
      delay_note: DELAY_NOTE,
      as_of: DEMO_AS_OF,
      simulated: true,
      pair: params.pair,
      timeframe: params.timeframe,
      candles,
    };
  }

  async getProvidersStatus(): Promise<ProvidersStatusResponse> {
    return {
      data_source: DEMO_SOURCE,
      delayed: true,
      delay_note: DELAY_NOTE,
      as_of: DEMO_AS_OF,
      providers: [
        {
          name: "Offline Seeded Mock",
          status: "mock",
          expected_delay_minutes: 15,
          note: "Deterministic synthetic market feed for offline demos, tests, and screenshots.",
        },
      ],
    };
  }

  async runBacktest(req: BacktestRequest): Promise<BacktestResponse> {
    const inst = getInstrument(req.pair);
    const seedOffset = hashString(req.start_date + ":" + req.end_date) % 1000;
    const totalBars = Math.max(60, req.hold_bars + 28);
    const candles = generateMockCandles(req.pair, req.timeframe, totalBars, seedOffset);
    const result = simulateBacktest(candles, inst, req, 16);

    return {
      data_source: DEMO_SOURCE,
      delayed: true,
      delay_note: DELAY_NOTE,
      as_of: DEMO_AS_OF,
      simulated: true,
      request: req,
      candles,
      ...result,
    };
  }

  async runMonteCarlo(req: MonteCarloRequest): Promise<MonteCarloResponse> {
    const inst = getInstrument(req.pair);
    const startPrice = BASE_PRICES[inst.symbol] ?? 1.1;
    const sim = simulateMonteCarlo(inst, startPrice, req);

    return {
      data_source: DEMO_SOURCE,
      delayed: true,
      delay_note: DELAY_NOTE,
      as_of: DEMO_AS_OF,
      simulated: true,
      pair: req.pair,
      n_paths: req.n_paths,
      horizon_bars: req.horizon_bars,
      initial_capital: req.initial_capital,
      ...sim,
    };
  }

  private buildPaperResponse(state: StoredPaperState): PaperSessionResponse {
    const unrealized = round2(state.open_positions.reduce((s, p) => s + p.unrealized_pnl, 0));
    const realized = round2(state.closed_trades.reduce((s, t) => s + t.realized_pnl, 0));
    const equity = round2(state.balance + unrealized);
    return {
      data_source: DEMO_SOURCE,
      delayed: true,
      delay_note: DELAY_NOTE,
      as_of: DEMO_AS_OF,
      simulated: true,
      session_id: state.session_id,
      starting_balance: state.starting_balance,
      balance: round2(state.balance),
      equity,
      unrealized_pnl: unrealized,
      realized_pnl: realized,
      tick_index: state.tick_index,
      open_positions: state.open_positions,
      closed_trades: state.closed_trades,
    };
  }

  private loadPaperState(): StoredPaperState {
    return safeReadStorage<StoredPaperState>(PAPER_STORAGE_KEY, defaultPaperState());
  }

  async getPaperSession(): Promise<PaperSessionResponse> {
    return this.buildPaperResponse(this.loadPaperState());
  }

  async openPaperPosition(req: OpenPaperPositionRequest): Promise<PaperSessionResponse> {
    const state = this.loadPaperState();
    const inst = getInstrument(req.pair);
    const basePrice = BASE_PRICES[inst.symbol] ?? 1.1;
    const rng = createPrng(hashString("paper:" + inst.symbol + ":" + String(state.tick_index)));
    const currentPrice = roundTo(basePrice * (1 + (rng() - 0.5) * 0.004), inst.decimals);
    const dir = req.side === "buy" ? 1 : -1;

    const pos: PaperPosition = {
      id: "pos-" + String(state.tick_index) + "-" + String(state.open_positions.length + 1),
      pair: req.pair,
      side: req.side,
      size_lots: req.size_lots,
      leverage: req.leverage,
      entry_price: currentPrice,
      current_price: currentPrice,
      stop_loss_price: req.stop_loss_pips
        ? roundTo(currentPrice - dir * req.stop_loss_pips * inst.pip_size, inst.decimals)
        : null,
      take_profit_price: req.take_profit_pips
        ? roundTo(currentPrice + dir * req.take_profit_pips * inst.pip_size, inst.decimals)
        : null,
      opened_at: DEMO_AS_OF,
      unrealized_pnl: 0,
      pips: 0,
    };

    state.open_positions = [pos, ...state.open_positions];
    safeWriteStorage(PAPER_STORAGE_KEY, state);
    return this.buildPaperResponse(state);
  }

  async closePaperPosition(positionId: string): Promise<PaperSessionResponse> {
    const state = this.loadPaperState();
    const idx = state.open_positions.findIndex((p) => p.id === positionId);
    if (idx !== -1) {
      const pos = state.open_positions[idx];
      state.open_positions.splice(idx, 1);
      state.balance = round2(state.balance + pos.unrealized_pnl);
      const closed: PaperClosedTrade = {
        id: "closed-" + pos.id,
        pair: pos.pair,
        side: pos.side,
        size_lots: pos.size_lots,
        entry_price: pos.entry_price,
        exit_price: pos.current_price,
        opened_at: pos.opened_at,
        closed_at: DEMO_AS_OF,
        realized_pnl: pos.unrealized_pnl,
        pips: pos.pips,
      };
      state.closed_trades = [closed, ...state.closed_trades];
      safeWriteStorage(PAPER_STORAGE_KEY, state);
    }
    return this.buildPaperResponse(state);
  }

  async advancePaperTick(): Promise<PaperSessionResponse> {
    const state = this.loadPaperState();
    state.tick_index += 1;

    state.open_positions = state.open_positions.map((pos) => {
      const inst = getInstrument(pos.pair);
      const rng = createPrng(hashString("tick:" + pos.id + ":" + String(state.tick_index)));
      const stepPct = sampleNormal(rng) * (inst.asset_class === "metal" ? 0.0022 : 0.0012);
      const nextPrice = roundTo(pos.current_price * (1 + stepPct), inst.decimals);
      const { pips, pnl } = computePaperPnl(inst, pos.side, pos.size_lots, pos.entry_price, nextPrice);
      return { ...pos, current_price: nextPrice, pips, unrealized_pnl: pnl };
    });

    safeWriteStorage(PAPER_STORAGE_KEY, state);
    return this.buildPaperResponse(state);
  }

  async resetPaperSession(): Promise<PaperSessionResponse> {
    const fresh = defaultPaperState();
    safeWriteStorage(PAPER_STORAGE_KEY, fresh);
    return this.buildPaperResponse(fresh);
  }

  async getGameRound(params?: {
    pair?: string;
    timeframe?: Timeframe;
    roundNumber?: number;
  }): Promise<PracticeRoundResponse> {
    const pair = params?.pair ?? "EURUSD";
    const timeframe = params?.timeframe ?? "1h";
    const roundNum = params?.roundNumber ?? 1;
    const roundId = "round-" + pair + "-" + timeframe + "-" + String(roundNum);

    const allCandles = generateMockCandles(pair, timeframe, 64, 300 + roundNum * 17);
    const cutoffIndex = 48;
    const visible = allCandles.slice(0, cutoffIndex);
    const hidden = allCandles.slice(cutoffIndex);

    this.rounds.set(roundId, {
      round_id: roundId,
      pair,
      timeframe,
      visible_candles: visible,
      hidden_candles: hidden,
    });

    return {
      data_source: DEMO_SOURCE,
      delayed: true,
      delay_note: DELAY_NOTE,
      as_of: DEMO_AS_OF,
      simulated: true,
      round_id: roundId,
      pair,
      timeframe,
      cutoff_index: cutoffIndex,
      hidden_count: hidden.length,
      visible_candles: visible,
      checklist_options: CHECKLIST_OPTIONS,
      prompt:
        "Next " +
        String(hidden.length) +
        " " +
        timeframe +
        " candles are hidden. Study structure, check your evidence cues, and predict whether " +
        pair +
        " closes higher or lower.",
    };
  }

  async revealGameRound(req: PracticeRevealRequest): Promise<PracticeRevealResponse> {
    let stored = this.rounds.get(req.round_id);
    if (!stored) {
      const parts = req.round_id.split("-");
      const pair = parts[1] || "EURUSD";
      const timeframe = (parts[2] as Timeframe) || "1h";
      const roundNum = Number(parts[3]) || 1;
      await this.getGameRound({ pair, timeframe, roundNumber: roundNum });
      stored = this.rounds.get(req.round_id)!;
    }

    const inst = getInstrument(stored.pair);
    const cutoffClose = stored.visible_candles[stored.visible_candles.length - 1].close;
    const revealClose = stored.hidden_candles[stored.hidden_candles.length - 1].close;

    const scored = scorePracticePrediction({
      cutoffClose,
      revealClose,
      pipSize: inst.pip_size,
      prediction: req.direction,
      targetPips: req.target_pips,
      checklistCount: req.checklist_ids.length,
    });

    const history = safeReadStorage<PracticeHistoryEntry[]>(
      HISTORY_STORAGE_KEY,
      defaultPracticeHistory()
    );
    const entry: PracticeHistoryEntry = {
      round_id: req.round_id,
      pair: stored.pair,
      timeframe: stored.timeframe,
      timestamp: new Date().toISOString(),
      prediction: req.direction,
      actual_direction: scored.actualDirection,
      actual_move_pips: scored.actualMovePips,
      is_correct: scored.isCorrect,
      target_hit: scored.targetHit,
      checklist_ids: req.checklist_ids,
    };
    const nextHistory = [entry, ...history.filter((h) => h.round_id !== req.round_id)].slice(0, 50);
    safeWriteStorage(HISTORY_STORAGE_KEY, nextHistory);

    return {
      data_source: DEMO_SOURCE,
      delayed: true,
      delay_note: DELAY_NOTE,
      as_of: DEMO_AS_OF,
      simulated: true,
      round_id: req.round_id,
      pair: stored.pair,
      prediction: req.direction,
      target_pips: req.target_pips,
      checklist_ids: req.checklist_ids,
      hidden_candles: stored.hidden_candles,
      cutoff_close: cutoffClose,
      reveal_close: revealClose,
      actual_direction: scored.actualDirection,
      actual_move_pips: scored.actualMovePips,
      is_correct: scored.isCorrect,
      target_hit: scored.targetHit,
      score_delta: scored.scoreDelta,
      feedback: scored.feedback,
    };
  }

  async getGameStats(): Promise<PracticeStatsResponse> {
    const history = safeReadStorage<PracticeHistoryEntry[]>(
      HISTORY_STORAGE_KEY,
      defaultPracticeHistory()
    );
    const agg = aggregatePracticeStats(history, CHECKLIST_OPTIONS);
    return {
      data_source: DEMO_SOURCE,
      delayed: true,
      delay_note: DELAY_NOTE,
      as_of: DEMO_AS_OF,
      simulated: true,
      ...agg,
      history,
    };
  }

  async listDocs(): Promise<DocsListResponse> {
    return {
      data_source: DEMO_SOURCE,
      delayed: false,
      as_of: DEMO_AS_OF,
      docs: PLACEHOLDER_DOCS.map((d, idx) => ({
        slug: d.slug,
        title: d.title,
        category: d.category,
        summary: d.summary,
        reading_minutes: d.reading_minutes,
        order: idx + 1,
      })),
    };
  }

  async getDoc(slug: string): Promise<DocDetailResponse> {
    const found = PLACEHOLDER_DOCS.find((d) => d.slug === slug) ?? PLACEHOLDER_DOCS[0];
    return found;
  }
}
