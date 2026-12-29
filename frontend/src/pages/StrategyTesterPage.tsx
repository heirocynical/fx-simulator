import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  FlaskConical,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  TrendingUp,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiClient } from "../api/client";
import { FALLBACK_DISCLAIMER, FALLBACK_SIM_WARNING } from "../api/mockAdapter";
import type {
  BacktestRequest,
  BacktestResponse,
  ChartCandle,
  HistoryResponse,
  MonteCarloRequest,
  MonteCarloResponse,
  PaperPortfolioResponse,
  Timeframe,
} from "../api/types";
import { nearestBarTime } from "../lib/chartMarkers";
import { defaultPositionSize, estimatedMargin, isMetalPair } from "../lib/backtestSizing";
import { CandlestickChart, type ChartNewsMarker, type ChartTradeMarker, type PriceLevelLine } from "../components/charts/CandlestickChart";
import { PairHeadlines } from "../components/news/PairHeadlines";
import { filterNewsForPair } from "../lib/news";
import { useNewsFeed } from "../lib/useNewsFeed";
import { DisclaimerBanner, ProvenanceBar } from "../components/ui/ProvenanceBar";
import { formatPct, formatRate, formatUsd, prefersReducedMotion } from "../lib/format";
import { useTheme } from "../lib/themeContext";

type TesterTab = "replay" | "montecarlo" | "paper";

const TESTER_PAIRS = [
  "EURUSD",
  "GBPUSD",
  "USDJPY",
  "USDCAD",
  "AUDUSD",
  "USDCHF",
  "XAUUSD",
  "XAGUSD",
  "XPTUSD",
];

function decimalsForPair(pair: string): number {
  if (pair.includes("JPY") || pair.startsWith("XA") || pair.startsWith("XP")) return 2;
  return 4;
}

export default function StrategyTesterPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { theme } = useTheme();

  const rawTab = searchParams.get("tab");
  const tab: TesterTab =
    rawTab === "montecarlo" || rawTab === "paper" ? rawTab : "replay";
  const initialPair = searchParams.get("pair") ?? "EURUSD";

  // Historical Replay & Backtest state
  const [btForm, setBtForm] = useState<BacktestRequest>({
    pair: TESTER_PAIRS.includes(initialPair) ? initialPair : "EURUSD",
    interval: "1d",
    start: "2026-06-01",
    end: "2026-12-29",
    strategy: "sma_crossover",
    strategy_params: { fast: 10, slow: 30 },
    manual_entries: [],
    hold_bars: 15,
    position_size: defaultPositionSize(initialPair),
    initial_capital: 10000,
    leverage: 10,
    stop_loss_pct: 1.5,
    take_profit_pct: 3.0,
    costs: { spread_pips: 1.0, commission_per_trade: 0, slippage_pips: 0.2 },
  });
  const [history, setHistory] = useState<HistoryResponse | null>(null);
  const [btResult, setBtResult] = useState<BacktestResponse | null>(null);
  const [btError, setBtError] = useState<string | null>(null);
  const [btExecuted, setBtExecuted] = useState<BacktestRequest | null>(null);
  const [includeLowNews, setIncludeLowNews] = useState(false);
  const [replayIndex, setReplayIndex] = useState<number>(120);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  // Monte Carlo state
  const [mcForm, setMcForm] = useState<MonteCarloRequest>({
    pair: TESTER_PAIRS.includes(initialPair) ? initialPair : "EURUSD",
    interval: "1d",
    lookback_days: 252,
    horizon_steps: 30,
    num_paths: 500,
    method: "block_bootstrap",
    block_size: 5,
    seed: 42,
    direction: "long",
    position_size: 10000,
    initial_capital: 10000,
    leverage: 10,
    stop_loss_pct: 1.5,
    take_profit_pct: 3.0,
    costs: { spread_pips: 1.0, commission_per_trade: 0, slippage_pips: 0.2 },
  });
  const [mcResult, setMcResult] = useState<MonteCarloResponse | null>(null);
  const [mcError, setMcError] = useState<string | null>(null);

  // Paper Trading state
  const [paper, setPaper] = useState<PaperPortfolioResponse | null>(null);
  const [paperError, setPaperError] = useState<string | null>(null);
  const [paperPair, setPaperPair] = useState<string>(
    TESTER_PAIRS.includes(initialPair) ? initialPair : "EURUSD"
  );
  const [paperDir, setPaperDir] = useState<"long" | "short">("long");
  const [paperUnits, setPaperUnits] = useState<number>(10000);
  const [paperLev, setPaperLev] = useState<number>(10);
  const [paperNote, setPaperNote] = useState<string>("Trend breakout practice");

  const runBacktestAndHistory = useCallback(async (req: BacktestRequest) => {
    setIsPlaying(false);
    setBtError(null);
    try {
      const [hist, bt] = await Promise.all([
        apiClient.getHistory({
          pair: req.pair ?? "EURUSD",
          interval: (req.interval ?? "1d") as Timeframe,
          start: req.start,
          end: req.end,
          limit: 180,
        }),
        apiClient.runBacktest(req),
      ]);
      setHistory(hist);
      setBtResult(bt);
      setBtExecuted(req);
      setReplayIndex(hist.bars.length);
    } catch (err) {
      setBtError(err instanceof Error ? err.message : "Backtest failed.");
    }
  }, []);

  const runMonteCarlo = useCallback(async (req: MonteCarloRequest) => {
    setMcError(null);
    try {
      const res = await apiClient.runMonteCarlo(req);
      setMcResult(res);
    } catch (err) {
      setMcError(err instanceof Error ? err.message : "Monte Carlo failed.");
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.getHistory({
        pair: btForm.pair ?? "EURUSD",
        interval: (btForm.interval ?? "1d") as Timeframe,
        start: btForm.start,
        end: btForm.end,
        limit: 180,
      }),
      apiClient.runBacktest(btForm),
      apiClient.runMonteCarlo(mcForm),
      apiClient.getPaperPortfolio(),
    ])
      .then(([hist, bt, mc, pp]) => {
        if (!active) return;
        setHistory(hist);
        setBtResult(bt);
        setBtExecuted(btForm);
        setReplayIndex(hist.bars.length);
        setMcResult(mc);
        setPaper(pp);
      })
      .catch((err) => {
        if (!active) return;
        setBtError(err instanceof Error ? err.message : "Could not load simulator data.");
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isPlaying || !history) return;
    const stepMs = prefersReducedMotion() ? 650 : 250;
    const id = window.setInterval(() => {
      setReplayIndex((curr) => {
        if (curr >= history.bars.length) {
          setIsPlaying(false);
          return history.bars.length;
        }
        return curr + 1;
      });
    }, stepMs);
    return () => window.clearInterval(id);
  }, [isPlaying, history]);

  const switchTab = (next: TesterTab) => {
    const params = new URLSearchParams(searchParams);
    params.set("tab", next);
    setSearchParams(params, { replace: true });
  };

  const chartCandles: ChartCandle[] = useMemo(() => {
    if (!history) return [];
    return history.bars.slice(0, Math.max(15, replayIndex)).map((b) => ({
      time: Math.floor(new Date(b.timestamp).getTime() / 1000),
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close,
      volume: b.volume,
    }));
  }, [history, replayIndex]);

  const newsFeed = useNewsFeed();
  const selectedPair = btForm.pair ?? "EURUSD";
  const newsMarkers: ChartNewsMarker[] = useMemo(() => {
    const relevant = filterNewsForPair(newsFeed.feed?.items ?? [], selectedPair);
    return relevant.flatMap((item) => {
      if (!item.publishedAt) return [];
      const time = Math.floor(Date.parse(item.publishedAt) / 1000);
      if (!Number.isFinite(time)) return [];
      return [{ time, text: item.title, impact: item.impact }];
    });
  }, [newsFeed.feed, selectedPair]);

  const latestTradeLines: PriceLevelLine[] = useMemo(() => {
    if (!btResult || btResult.trades.length === 0) return [];
    const last = btResult.trades[btResult.trades.length - 1];
    return [
      { price: last.entry_price, title: "LAST ENTRY", color: "#38bdf8" },
      { price: last.exit_price, title: "LAST EXIT", color: last.net_pnl >= 0 ? "#34d399" : "#fb7185", dashed: true },
    ];
  }, [btResult]);

  const tradeMarkers: ChartTradeMarker[] = useMemo(() => {
    if (!btResult) return [];
    const times = chartCandles.map((c) => c.time);
    return btResult.trades.flatMap((trade) => {
      const out: ChartTradeMarker[] = [];
      const entry = Math.floor(Date.parse(trade.entry_time) / 1000);
      const exit = Math.floor(Date.parse(trade.exit_time) / 1000);
      // Keep replay free of future trades.
      const last = times[times.length - 1];
      if (last !== undefined && entry <= last && nearestBarTime(times, entry) !== null) {
        out.push({
          time: entry,
          kind: "entry",
          direction: trade.direction,
          text: (trade.direction === "long" ? "Long " : "Short ") + "#" + String(trade.trade_id),
        });
      }
      if (last !== undefined && exit <= last && nearestBarTime(times, exit) !== null) {
        out.push({
          time: exit,
          kind: "exit",
          direction: trade.direction,
          text: "Exit #" + String(trade.trade_id),
        });
      }
      return out;
    });
  }, [btResult, chartCandles]);

  const noTrades = Boolean(btResult && btResult.summary.total_trades === 0);
  const executedMargin = btExecuted ? estimatedMargin(btExecuted, history?.bars[0]?.close) : null;
  const executedCapital = btExecuted?.initial_capital ?? btResult?.summary.initial_capital ?? 10000;

  const equitySeries = useMemo(() => {
    if (!btResult) return [];
    return btResult.equity_curve.map((pt, idx) => ({
      idx: idx + 1,
      date: pt.timestamp.slice(0, 10),
      equity: pt.equity,
      drawdown_pct: -Math.abs(pt.drawdown_pct),
    }));
  }, [btResult]);

  const mcHistogram = useMemo(() => {
    if (!mcResult) return [];
    return mcResult.pnl_histogram.map((b) => {
      const mid = (b.bin_start + b.bin_end) / 2;
      return {
        label: (b.bin_start >= 0 ? "+" : "") + "$" + String(Math.round(b.bin_start)),
        count: b.count,
        isLoss: mid < 0,
      };
    });
  }, [mcResult]);

  const chartColors = useMemo(() => {
    const isLight = theme === "light";
    return {
      grid: isLight ? "#dce4ef" : "#1f2e48",
      axis: isLight ? "#52525c" : "#9898a6",
      accent: isLight ? "#b45309" : "#f59e0b",
      good: isLight ? "#1d4ed8" : "#38bdf8",
      bad: isLight ? "#be123c" : "#fb7185",
      warn: isLight ? "#b45309" : "#fbbf24",
      info: isLight ? "#0369a1" : "#38bdf8",
      tooltipBg: isLight ? "#ffffff" : "#10192b",
      tooltipBorder: isLight ? "#cbd5e1" : "#2d4062",
    };
  }, [theme]);

  const activeMeta =
    tab === "replay"
      ? history ?? btResult
      : tab === "montecarlo"
      ? mcResult
      : paper;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="m-0 font-extrabold tracking-tight" style={{ fontSize: "var(--text-h1)" }}>
            Strategy Tester &amp; Simulator
          </h1>
          <span className="fx-badge fx-badge-info">
            <FlaskConical size={12} aria-hidden="true" />
            {tab === "montecarlo" ? "SIMULATED MONTE CARLO" : tab === "paper" ? "FORWARD PAPER TRADING" : "HISTORICAL BACKTEST"}
          </span>
        </div>
        <p className="m-0 max-w-3xl text-sm" style={{ color: "var(--text-soft)" }}>
          No-lookahead historical backtesting with spread &amp; slippage costs, seeded Monte Carlo
          tail-risk distributions, and live-rate forward paper trading.
        </p>
        <ProvenanceBar meta={activeMeta} forceSimulated={tab === "montecarlo"} />
      </header>

      {/* Mode Tabs */}
      <div
        role="tablist"
        aria-label="Strategy tester mode"
        className="flex flex-wrap gap-2 border-b pb-3"
        style={{ borderColor: "var(--line)" }}
      >
        {(
          [
            { id: "replay", label: "Historical Replay" },
            { id: "montecarlo", label: "Monte Carlo (SIMULATED)" },
            { id: "paper", label: "Future · Paper Trading" },
          ] as const
        ).map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => switchTab(item.id)}
              className={active ? "fx-btn fx-btn-primary" : "fx-btn"}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: HISTORICAL REPLAY */}
      {tab === "replay" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[310px_minmax(0,1fr)]">
          <form
            aria-label="Historical backtest parameters"
            className="fx-card flex h-fit flex-col gap-3.5 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              void runBacktestAndHistory(btForm);
            }}
          >
            <h2 className="m-0 text-sm font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
              Backtest Parameters
            </h2>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1 text-xs font-medium">
                Pair / Metal
                <select
                  className="fx-input"
                  value={btForm.pair}
                  onChange={(e) => {
                    const pair = e.target.value;
                    setBtForm((f) => ({
                      ...f,
                      pair,
                      position_size:
                        isMetalPair(pair) || isMetalPair(f.pair)
                          ? defaultPositionSize(pair)
                          : f.position_size,
                    }));
                  }}
                >
                  {TESTER_PAIRS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs font-medium">
                Interval
                <select
                  className="fx-input"
                  value={btForm.interval}
                  onChange={(e) =>
                    setBtForm((f) => ({
                      ...f,
                      interval: e.target.value as BacktestRequest["interval"],
                    }))
                  }
                >
                  <option value="1d">1d</option>
                  <option value="1h">1h</option>
                  <option value="15m">15m</option>
                </select>
              </label>
            </div>

            <label className="flex flex-col gap-1 text-xs font-medium">
              Strategy Rule
              <select
                className="fx-input"
                value={btForm.strategy}
                onChange={(e) =>
                  setBtForm((f) => ({
                    ...f,
                    strategy: e.target.value as BacktestRequest["strategy"],
                  }))
                }
              >
                <option value="sma_crossover">SMA Crossover (10/30)</option>
                <option value="rsi_threshold">RSI Mean Reversion (30/70)</option>
                <option value="breakout">20-Bar Channel Breakout</option>
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1 text-xs font-medium">
                Start Date
                <input
                  type="date"
                  className="fx-input"
                  value={btForm.start}
                  onChange={(e) => setBtForm((f) => ({ ...f, start: e.target.value }))}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium">
                End Date
                <input
                  type="date"
                  className="fx-input"
                  value={btForm.end}
                  onChange={(e) => setBtForm((f) => ({ ...f, end: e.target.value }))}
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1 text-xs font-medium">
                Hold Bars
                <input
                  type="number"
                  min={1}
                  max={200}
                  className="fx-input font-mono-num"
                  value={btForm.hold_bars}
                  onChange={(e) =>
                    setBtForm((f) => ({ ...f, hold_bars: Math.max(1, Number(e.target.value) || 10) }))
                  }
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium">
                Notional Units
                <input
                  type="number"
                  step={isMetalPair(btForm.pair) ? "any" : 1000}
                  min={isMetalPair(btForm.pair) ? 0.01 : 100}
                  className="fx-input font-mono-num"
                  value={btForm.position_size}
                  onChange={(e) =>
                    setBtForm((f) => {
                      const fallback = defaultPositionSize(f.pair);
                      const minimum = isMetalPair(f.pair) ? 0.01 : 100;
                      return {
                        ...f,
                        position_size: Math.max(minimum, Number(e.target.value) || fallback),
                      };
                    })
                  }
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-1 text-xs font-medium">
                Leverage
                <input
                  type="number"
                  min={1}
                  max={100}
                  className="fx-input font-mono-num"
                  value={btForm.leverage}
                  onChange={(e) =>
                    setBtForm((f) => ({ ...f, leverage: Math.max(1, Number(e.target.value) || 10) }))
                  }
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium">
                SL (%)
                <input
                  type="number"
                  step="any"
                  min={0.1}
                  max={25}
                  className="fx-input font-mono-num"
                  value={btForm.stop_loss_pct ?? 1.5}
                  onChange={(e) =>
                    setBtForm((f) => ({ ...f, stop_loss_pct: Math.max(0.1, Number(e.target.value) || 1) }))
                  }
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium">
                TP (%)
                <input
                  type="number"
                  step="any"
                  min={0.1}
                  max={50}
                  className="fx-input font-mono-num"
                  value={btForm.take_profit_pct ?? 3.0}
                  onChange={(e) =>
                    setBtForm((f) => ({ ...f, take_profit_pct: Math.max(0.1, Number(e.target.value) || 2) }))
                  }
                />
              </label>
            </div>

            <button type="submit" className="fx-btn fx-btn-primary mt-1 w-full">
              Run Historical Backtest
            </button>

            {btResult && (
              <p className="m-0 text-[11px] leading-relaxed" style={{ color: "var(--muted)" }}>
                {btResult.execution_rule} {btResult.same_bar_rule}
              </p>
            )}
          </form>

          <div className="flex min-w-0 flex-col gap-5">
            {btError && (
              <div role="alert" className="fx-card p-4 text-sm" style={{ color: "var(--bad)" }}>
                {btError}
              </div>
            )}

            {btResult && (
              <>
                {noTrades ? (
                  <div data-testid="backtest-empty" role="status" className="fx-card p-4">
                    <h2 className="m-0 text-sm font-bold">No trades in this backtest</h2>
                    <p className="m-0 mt-1 text-sm" style={{ color: "var(--text-soft)" }}>
                      {executedMargin !== null && executedMargin > executedCapital && btExecuted ? (
                        <>
                          The position of {String(btExecuted.position_size)} units needed about{" "}
                          {formatUsd(executedMargin)} in margin at the start of this period, more than the{" "}
                          {formatUsd(executedCapital)} available capital. Reduce Notional Units or increase leverage, then run the backtest again.
                        </>
                      ) : (
                        <>
                          The selected strategy did not open any trades in this date range. Try another strategy,
                          a longer date range, or a smaller position size.
                        </>
                      )}
                    </p>
                  </div>
                ) : (
                  <>
                <div className="fx-kpi-grid">
                  <div className="fx-card p-3.5">
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      Net P&amp;L (after costs)
                    </div>
                    <div
                      className="font-mono-num mt-1 text-xl font-bold"
                      style={{ color: btResult.summary.net_pnl >= 0 ? "var(--good)" : "var(--bad)" }}
                    >
                      {formatUsd(btResult.summary.net_pnl, true)}
                    </div>
                    <div className="font-mono-num text-xs" style={{ color: "var(--dim)" }}>
                      Return {formatPct(btResult.summary.total_return_pct)}
                    </div>
                  </div>
                  <div className="fx-card p-3.5">
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      Final Equity
                    </div>
                    <div className="font-mono-num mt-1 text-xl font-bold">
                      {formatUsd(btResult.summary.final_equity)}
                    </div>
                    <div className="font-mono-num text-xs" style={{ color: "var(--dim)" }}>
                      Exposure {btResult.summary.exposure_pct.toFixed(1)}%
                    </div>
                  </div>
                  <div className="fx-card p-3.5">
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      Max Drawdown
                    </div>
                    <div className="font-mono-num mt-1 text-xl font-bold" style={{ color: "var(--bad)" }}>
                      -{Math.abs(btResult.summary.max_drawdown_pct).toFixed(2)}%
                    </div>
                    <div className="font-mono-num text-xs" style={{ color: "var(--dim)" }}>
                      Margin calls: {btResult.summary.margin_call_events}
                    </div>
                  </div>
                  <div className="fx-card p-3.5">
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      Win Rate &amp; Trades
                    </div>
                    <div className="font-mono-num mt-1 text-xl font-bold">
                      {btResult.summary.win_rate_pct.toFixed(1)}%
                    </div>
                    <div className="font-mono-num text-xs" style={{ color: "var(--dim)" }}>
                      {btResult.summary.total_trades} trades · PF{" "}
                      {btResult.summary.profit_factor !== null && btResult.summary.profit_factor !== undefined
                        ? btResult.summary.profit_factor.toFixed(2)
                        : "—"}
                    </div>
                  </div>
                </div>

                  </>
                )}

                {/* Candlestick Replay with Reusable Drawing Tools */}
                <section aria-label="Candlestick replay with drawing tools" className="fx-card flex flex-col gap-3 p-4">
                  <div className="fx-card-toolbar">
                    <div>
                      <h2 className="m-0 text-base font-bold">
                        {btResult.pair} ({btResult.interval}) · {btResult.strategy}
                      </h2>
                      <div className="font-mono-num text-xs" style={{ color: "var(--muted)" }}>
                        Spread {btResult.cost_assumptions.spread_pips} pips · Slippage{" "}
                        {btResult.cost_assumptions.slippage_pips} pips
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        className="fx-btn px-2.5 py-1 text-xs"
                        aria-label="Reset replay"
                        onClick={() => {
                          setIsPlaying(false);
                          setReplayIndex(20);
                        }}
                      >
                        <RotateCcw size={13} aria-hidden="true" />
                        Reset
                      </button>
                      <button
                        type="button"
                        className="fx-btn px-2.5 py-1 text-xs"
                        aria-label="Step back"
                        onClick={() => {
                          setIsPlaying(false);
                          setReplayIndex((i) => Math.max(15, i - 1));
                        }}
                      >
                        <SkipBack size={13} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="fx-btn fx-btn-primary px-3 py-1 text-xs"
                        onClick={() => {
                          if (history && replayIndex >= history.bars.length) setReplayIndex(20);
                          setIsPlaying((p) => !p);
                        }}
                      >
                        {isPlaying ? (
                          <>
                            <Pause size={13} aria-hidden="true" />
                            Pause
                          </>
                        ) : (
                          <>
                            <Play size={13} aria-hidden="true" />
                            Play
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        className="fx-btn px-2.5 py-1 text-xs"
                        aria-label="Step forward"
                        onClick={() => {
                          setIsPlaying(false);
                          setReplayIndex((i) => Math.min(history?.bars.length ?? i, i + 1));
                        }}
                      >
                        <SkipForward size={13} aria-hidden="true" />
                      </button>
                      <span className="fx-badge font-mono-num">
                        Bar {chartCandles.length}/{history?.bars.length ?? 0}
                      </span>
                    </div>
                  </div>

                  <CandlestickChart
                    candles={chartCandles}
                    newsMarkers={newsMarkers}
                    includeLowNews={includeLowNews}
                    tradeMarkers={tradeMarkers}
                    decimals={decimalsForPair(btResult.pair)}
                    priceLines={latestTradeLines}
                    height={340}
                    enableDrawing
                    storageKey={"fx-draw:tester:" + btResult.pair + ":" + btResult.interval}
                    ariaLabel={btResult.pair + " candlestick replay chart"}
                    summaryText={
                      btResult.pair +
                      " backtest with " +
                      String(btResult.summary.total_trades) +
                      " trades and net P&L " +
                      formatUsd(btResult.summary.net_pnl, true)
                    }
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]" style={{ color: "var(--muted)" }}>
                    <span>
                      Arrows: trade entries · Squares: trade exits · H/M/L: highest news impact in each group, with headline count
                    </span>
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={includeLowNews}
                        onChange={(e) => setIncludeLowNews(e.target.checked)}
                        style={{ accentColor: "var(--accent)" }}
                      />
                      Show low-impact news on chart
                    </label>
                  </div>
                </section>

                <PairHeadlines pair={selectedPair} />

                {/* Equity & Drawdown Charts */}
                <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                  <section aria-label="Equity curve" className="fx-card p-4">
                    <h3 className="m-0 mb-3 text-sm font-bold">Equity Curve (USD)</h3>
                    <div className="h-52 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={equitySeries}>
                          <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} />
                          <XAxis dataKey="date" stroke={chartColors.axis} fontSize={10} minTickGap={24} />
                          <YAxis stroke={chartColors.axis} fontSize={11} domain={["auto", "auto"]} width={62} />
                          <Tooltip
                            contentStyle={{
                              background: chartColors.tooltipBg,
                              border: "1px solid " + chartColors.tooltipBorder,
                              borderRadius: 8,
                              fontSize: 12,
                            }}
                          />
                          <ReferenceLine y={btResult.summary.initial_capital} stroke={chartColors.axis} strokeDasharray="4 4" />
                          <Area
                            type="monotone"
                            dataKey="equity"
                            stroke={chartColors.accent}
                            fill={chartColors.accent}
                            fillOpacity={0.18}
                            strokeWidth={2}
                            isAnimationActive={false}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </section>

                  <section aria-label="Drawdown chart" className="fx-card p-4">
                    <h3 className="m-0 mb-3 text-sm font-bold">Drawdown (%)</h3>
                    <div className="h-52 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={equitySeries}>
                          <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} />
                          <XAxis dataKey="date" stroke={chartColors.axis} fontSize={10} minTickGap={24} />
                          <YAxis stroke={chartColors.axis} fontSize={11} width={50} />
                          <Tooltip
                            contentStyle={{
                              background: chartColors.tooltipBg,
                              border: "1px solid " + chartColors.tooltipBorder,
                              borderRadius: 8,
                              fontSize: 12,
                            }}
                          />
                          <Area
                            type="monotone"
                            dataKey="drawdown_pct"
                            stroke={chartColors.bad}
                            fill={chartColors.bad}
                            fillOpacity={0.2}
                            strokeWidth={2}
                            isAnimationActive={false}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </section>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MONTE CARLO (SIMULATED) */}
      {tab === "montecarlo" && (
        <div className="flex flex-col gap-5">
          <DisclaimerBanner
            disclaimer={mcResult?.disclaimer ?? FALLBACK_DISCLAIMER}
            simulationWarning={mcResult?.simulation_warning ?? FALLBACK_SIM_WARNING}
          />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[310px_minmax(0,1fr)]">
            <form
              aria-label="Monte Carlo simulation parameters"
              className="fx-card flex h-fit flex-col gap-3.5 p-4"
              onSubmit={(e) => {
                e.preventDefault();
                void runMonteCarlo(mcForm);
              }}
            >
              <div className="flex items-center justify-between">
                <h2 className="m-0 text-sm font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                  Monte Carlo Inputs
                </h2>
                <span className="fx-badge fx-badge-info">SIMULATED</span>
              </div>

              <label className="flex flex-col gap-1 text-xs font-medium">
                Pair / Metal
                <select
                  className="fx-input"
                  value={mcForm.pair}
                  onChange={(e) => setMcForm((f) => ({ ...f, pair: e.target.value }))}
                >
                  {TESTER_PAIRS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs font-medium">
                Simulation Method
                <select
                  className="fx-input"
                  value={mcForm.method}
                  onChange={(e) =>
                    setMcForm((f) => ({
                      ...f,
                      method: e.target.value as MonteCarloRequest["method"],
                    }))
                  }
                >
                  <option value="block_bootstrap">Block Bootstrap (empirical)</option>
                  <option value="gbm">Geometric Brownian Motion</option>
                  <option value="garch_lite">GARCH-lite Volatility Clustering</option>
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1 text-xs font-medium">
                  Paths
                  <input
                    type="number"
                    min={50}
                    max={2000}
                    step={50}
                    className="fx-input font-mono-num"
                    value={mcForm.num_paths}
                    onChange={(e) =>
                      setMcForm((f) => ({ ...f, num_paths: Math.max(50, Number(e.target.value) || 500) }))
                    }
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium">
                  Horizon (steps)
                  <input
                    type="number"
                    min={5}
                    max={120}
                    className="fx-input font-mono-num"
                    value={mcForm.horizon_steps}
                    onChange={(e) =>
                      setMcForm((f) => ({ ...f, horizon_steps: Math.max(5, Number(e.target.value) || 30) }))
                    }
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1 text-xs font-medium">
                  SL (%)
                  <input
                    type="number"
                    step="0.25"
                    min={0.1}
                    className="fx-input font-mono-num"
                    value={mcForm.stop_loss_pct ?? 1.5}
                    onChange={(e) =>
                      setMcForm((f) => ({ ...f, stop_loss_pct: Math.max(0.1, Number(e.target.value) || 1.5) }))
                    }
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium">
                  TP (%)
                  <input
                    type="number"
                    step="0.25"
                    min={0.1}
                    className="fx-input font-mono-num"
                    value={mcForm.take_profit_pct ?? 3.0}
                    onChange={(e) =>
                      setMcForm((f) => ({ ...f, take_profit_pct: Math.max(0.1, Number(e.target.value) || 3.0) }))
                    }
                  />
                </label>
              </div>

              <button type="submit" className="fx-btn fx-btn-primary mt-1 w-full">
                Run Monte Carlo Paths
              </button>
            </form>

            <div className="flex min-w-0 flex-col gap-5">
              {mcError && (
                <div role="alert" className="fx-card p-4 text-sm" style={{ color: "var(--bad)" }}>
                  {mcError}
                </div>
              )}

              {mcResult && (
                <>
                  <div className="fx-kpi-grid">
                    <div className="fx-card p-3.5">
                      <div className="text-xs" style={{ color: "var(--muted)" }}>
                        Probability of Loss
                      </div>
                      <div className="font-mono-num mt-1 text-xl font-bold" style={{ color: "var(--bad)" }}>
                        {(100 - mcResult.prob_profit_pct).toFixed(1)}%
                      </div>
                      <div className="text-xs" style={{ color: "var(--dim)" }}>
                        Profit prob: {mcResult.prob_profit_pct.toFixed(1)}%
                      </div>
                    </div>
                    <div className="fx-card p-3.5">
                      <div className="text-xs" style={{ color: "var(--muted)" }}>
                        Mean / Median P&amp;L
                      </div>
                      <div
                        className="font-mono-num mt-1 text-xl font-bold"
                        style={{ color: mcResult.mean_pnl >= 0 ? "var(--good)" : "var(--bad)" }}
                      >
                        {formatUsd(mcResult.mean_pnl, true)}
                      </div>
                      <div className="font-mono-num text-xs" style={{ color: "var(--dim)" }}>
                        Median: {formatUsd(mcResult.median_pnl, true)}
                      </div>
                    </div>
                    <div className="fx-card p-3.5">
                      <div className="text-xs" style={{ color: "var(--muted)" }}>
                        95% VaR / CVaR
                      </div>
                      <div className="font-mono-num mt-1 text-xl font-bold" style={{ color: "var(--bad)" }}>
                        -{formatUsd(Math.abs(mcResult.var_95))}
                      </div>
                      <div className="font-mono-num text-xs" style={{ color: "var(--dim)" }}>
                        CVaR 95%: -{formatUsd(Math.abs(mcResult.cvar_95))}
                      </div>
                    </div>
                    <div className="fx-card p-3.5">
                      <div className="text-xs" style={{ color: "var(--muted)" }}>
                        Stop / Target Hit
                      </div>
                      <div className="font-mono-num mt-1 text-lg font-bold">
                        {mcResult.prob_hit_stop_pct.toFixed(0)}% / {mcResult.prob_hit_target_pct.toFixed(0)}%
                      </div>
                      <div className="text-xs" style={{ color: "var(--dim)" }}>
                        Liquidation: {mcResult.prob_liquidation_pct.toFixed(1)}%
                      </div>
                    </div>
                  </div>

                  {/* Fan Chart */}
                  <section aria-label="Monte Carlo percentile fan chart" className="fx-card p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="m-0 text-sm font-bold">
                        Simulated Price Percentile Fan (P5 / P25 / P50 / P75 / P95)
                      </h3>
                      <span className="fx-badge fx-badge-info">
                        SIMULATED · {mcResult.method} · {mcResult.num_paths} paths
                      </span>
                    </div>
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={mcResult.fan_chart}>
                          <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} />
                          <XAxis dataKey="step" stroke={chartColors.axis} fontSize={11} />
                          <YAxis stroke={chartColors.axis} fontSize={11} domain={["auto", "auto"]} width={64} />
                          <Tooltip
                            contentStyle={{
                              background: chartColors.tooltipBg,
                              border: "1px solid " + chartColors.tooltipBorder,
                              borderRadius: 8,
                              fontSize: 12,
                            }}
                          />
                          <ReferenceLine y={mcResult.start_price} stroke={chartColors.axis} strokeDasharray="4 4" />
                          <Line type="monotone" dataKey="p95" name="P95" stroke={chartColors.good} strokeDasharray="4 3" dot={false} strokeWidth={1.6} isAnimationActive={false} />
                          <Line type="monotone" dataKey="p75" name="P75" stroke={chartColors.info} dot={false} strokeWidth={1.5} isAnimationActive={false} />
                          <Line type="monotone" dataKey="p50" name="P50 (Median)" stroke={chartColors.accent} dot={false} strokeWidth={2.5} isAnimationActive={false} />
                          <Line type="monotone" dataKey="p25" name="P25" stroke={chartColors.warn} dot={false} strokeWidth={1.5} isAnimationActive={false} />
                          <Line type="monotone" dataKey="p5" name="P5" stroke={chartColors.bad} strokeDasharray="4 3" dot={false} strokeWidth={1.6} isAnimationActive={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </section>

                  {/* P&L Histogram */}
                  <section aria-label="Simulated P&L distribution histogram" className="fx-card p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="m-0 text-sm font-bold">Terminal P&amp;L Distribution Histogram</h3>
                      <span className="text-xs" style={{ color: "var(--muted)" }}>
                        Vermilion = Loss bins · Cobalt = Gain bins
                      </span>
                    </div>
                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={mcHistogram}>
                          <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} />
                          <XAxis dataKey="label" stroke={chartColors.axis} fontSize={10} interval={1} />
                          <YAxis stroke={chartColors.axis} fontSize={11} width={40} />
                          <Tooltip
                            contentStyle={{
                              background: chartColors.tooltipBg,
                              border: "1px solid " + chartColors.tooltipBorder,
                              borderRadius: 8,
                              fontSize: 12,
                            }}
                          />
                          <Bar dataKey="count" name="Paths" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                            {mcHistogram.map((bin, idx) => (
                              <Cell
                                key={idx}
                                fill={bin.isLoss ? chartColors.bad : chartColors.good}
                                fillOpacity={0.85}
                              />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </section>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: FUTURE · PAPER TRADING */}
      {tab === "paper" && paper && (
        <div className="flex flex-col gap-5">
          {paperError && (
            <div role="alert" className="fx-card p-4 text-sm" style={{ color: "var(--bad)" }}>
              {paperError}
            </div>
          )}

          <div className="fx-kpi-grid">
            <div className="fx-card p-3.5">
              <div className="text-xs" style={{ color: "var(--muted)" }}>
                Paper Equity
              </div>
              <div className="font-mono-num mt-1 text-xl font-bold">{formatUsd(paper.equity)}</div>
              <div className="text-xs" style={{ color: "var(--dim)" }}>
                Start {formatUsd(paper.starting_balance)}
              </div>
            </div>
            <div className="fx-card p-3.5">
              <div className="text-xs" style={{ color: "var(--muted)" }}>
                Cash / Free Margin
              </div>
              <div className="font-mono-num mt-1 text-xl font-bold">{formatUsd(paper.cash_balance)}</div>
              <div className="font-mono-num text-xs" style={{ color: "var(--dim)" }}>
                Free margin {formatUsd(paper.free_margin)}
              </div>
            </div>
            <div className="fx-card p-3.5">
              <div className="text-xs" style={{ color: "var(--muted)" }}>
                Unrealized P&amp;L
              </div>
              <div
                className="font-mono-num mt-1 text-xl font-bold"
                style={{ color: paper.unrealized_pnl >= 0 ? "var(--good)" : "var(--bad)" }}
              >
                {formatUsd(paper.unrealized_pnl, true)}
              </div>
              <div className="text-xs" style={{ color: "var(--dim)" }}>
                {paper.open_positions.length} open position(s)
              </div>
            </div>
            <div className="fx-card p-3.5">
              <div className="text-xs" style={{ color: "var(--muted)" }}>
                Realized P&amp;L
              </div>
              <div
                className="font-mono-num mt-1 text-xl font-bold"
                style={{ color: paper.realized_pnl >= 0 ? "var(--good)" : "var(--bad)" }}
              >
                {formatUsd(paper.realized_pnl, true)}
              </div>
              <div className="text-xs" style={{ color: "var(--dim)" }}>
                {paper.closed_trades.length} closed trade(s)
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[310px_minmax(0,1fr)]">
            <form
              aria-label="Open paper position"
              className="fx-card flex h-fit flex-col gap-3.5 p-4"
              onSubmit={async (e) => {
                e.preventDefault();
                setPaperError(null);
                try {
                  const updated = await apiClient.openPaperPosition({
                    account_id: "default",
                    pair: paperPair,
                    direction: paperDir,
                    units: paperUnits,
                    leverage: paperLev,
                    note: paperNote,
                  });
                  setPaper(updated);
                } catch (err) {
                  setPaperError(err instanceof Error ? err.message : "Could not open position.");
                }
              }}
            >
              <div className="flex items-center justify-between">
                <h2 className="m-0 text-sm font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                  Paper Ticket
                </h2>
                <span className="fx-badge fx-badge-info">PAPER ONLY</span>
              </div>

              <label className="flex flex-col gap-1 text-xs font-medium">
                Instrument
                <select
                  className="fx-input"
                  value={paperPair}
                  onChange={(e) => setPaperPair(e.target.value)}
                >
                  {TESTER_PAIRS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPaperDir("long")}
                  aria-pressed={paperDir === "long"}
                  className="fx-btn"
                  style={{
                    background: paperDir === "long" ? "var(--good-bg)" : "var(--bg-subtle)",
                    borderColor: paperDir === "long" ? "var(--good)" : "var(--line)",
                    color: paperDir === "long" ? "var(--good)" : "var(--text-soft)",
                  }}
                >
                  Long (Buy)
                </button>
                <button
                  type="button"
                  onClick={() => setPaperDir("short")}
                  aria-pressed={paperDir === "short"}
                  className="fx-btn"
                  style={{
                    background: paperDir === "short" ? "var(--bad-bg)" : "var(--bg-subtle)",
                    borderColor: paperDir === "short" ? "var(--bad)" : "var(--line)",
                    color: paperDir === "short" ? "var(--bad)" : "var(--text-soft)",
                  }}
                >
                  Short (Sell)
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-xs font-medium">
                  Units
                  <input
                    type="number"
                    step={500}
                    min={1}
                    className="fx-input font-mono-num"
                    value={paperUnits}
                    onChange={(e) => setPaperUnits(Math.max(1, Number(e.target.value) || 1000))}
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium">
                  Leverage
                  <input
                    type="number"
                    min={1}
                    max={100}
                    className="fx-input font-mono-num"
                    value={paperLev}
                    onChange={(e) => setPaperLev(Math.max(1, Number(e.target.value) || 10))}
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1 text-xs font-medium">
                Journal Note
                <input
                  type="text"
                  className="fx-input"
                  value={paperNote}
                  onChange={(e) => setPaperNote(e.target.value)}
                  placeholder="Why this setup?"
                />
              </label>

              <button type="submit" className="fx-btn fx-btn-primary w-full">
                <TrendingUp size={15} aria-hidden="true" />
                Open Paper Position
              </button>

              <div className="flex gap-2">
                <button
                  type="button"
                  className="fx-btn flex-1 text-xs"
                  onClick={async () => setPaper(await apiClient.getPaperPortfolio())}
                >
                  Refresh Live Marks
                </button>
                <button
                  type="button"
                  className="fx-btn text-xs"
                  onClick={async () => setPaper(await apiClient.resetPaperAccount())}
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  Reset
                </button>
              </div>
            </form>

            <div className="flex min-w-0 flex-col gap-5">
              <section aria-label="Open paper positions" className="fx-card overflow-hidden">
                <div className="border-b px-4 py-3" style={{ borderColor: "var(--line)" }}>
                  <h3 className="m-0 text-sm font-bold">Open Paper Positions</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr style={{ background: "var(--bg-subtle)", color: "var(--muted)" }}>
                        <th className="px-3 py-2 font-semibold">Pair</th>
                        <th className="px-3 py-2 font-semibold">Side</th>
                        <th className="px-3 py-2 text-right font-semibold">Units</th>
                        <th className="px-3 py-2 text-right font-semibold">Entry</th>
                        <th className="px-3 py-2 text-right font-semibold">Mark</th>
                        <th className="px-3 py-2 text-right font-semibold">Unrealized</th>
                        <th className="px-3 py-2 text-right font-semibold">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paper.open_positions.map((pos) => (
                        <tr key={pos.position_id} className="border-t" style={{ borderColor: "var(--line)" }}>
                          <td className="font-mono-num px-3 py-2.5 font-bold">{pos.pair}</td>
                          <td className="px-3 py-2.5">
                            <span className={pos.direction === "long" ? "fx-badge fx-badge-good uppercase" : "fx-badge fx-badge-bad uppercase"}>
                              {pos.direction}
                            </span>
                          </td>
                          <td className="font-mono-num px-3 py-2.5 text-right">{pos.units.toLocaleString()}</td>
                          <td className="font-mono-num px-3 py-2.5 text-right">
                            {formatRate(pos.entry_price, decimalsForPair(pos.pair))}
                          </td>
                          <td className="font-mono-num px-3 py-2.5 text-right">
                            {formatRate(pos.current_price, decimalsForPair(pos.pair))}
                          </td>
                          <td
                            className="font-mono-num px-3 py-2.5 text-right font-semibold"
                            style={{ color: pos.unrealized_pnl >= 0 ? "var(--good)" : "var(--bad)" }}
                          >
                            {formatUsd(pos.unrealized_pnl, true)}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <button
                              type="button"
                              className="fx-btn px-2.5 py-1 text-xs"
                              onClick={async () => setPaper(await apiClient.closePaperPosition(pos.position_id))}
                            >
                              Close
                            </button>
                          </td>
                        </tr>
                      ))}
                      {paper.open_positions.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-4 py-6 text-center text-xs" style={{ color: "var(--muted)" }}>
                            No open paper positions. Use the ticket to open a simulated trade marked to live rates.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              <section aria-label="Closed paper trades" className="fx-card overflow-hidden">
                <div className="border-b px-4 py-3" style={{ borderColor: "var(--line)" }}>
                  <h3 className="m-0 text-sm font-bold">Closed Trade Log</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr style={{ background: "var(--bg-subtle)", color: "var(--muted)" }}>
                        <th className="px-3 py-2 font-semibold">Pair</th>
                        <th className="px-3 py-2 font-semibold">Side</th>
                        <th className="px-3 py-2 text-right font-semibold">Entry → Exit</th>
                        <th className="px-3 py-2 text-right font-semibold">Return</th>
                        <th className="px-3 py-2 text-right font-semibold">Realized P&amp;L</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paper.closed_trades.map((tr) => (
                        <tr key={tr.position_id} className="border-t" style={{ borderColor: "var(--line)" }}>
                          <td className="font-mono-num px-3 py-2 font-bold">{tr.pair}</td>
                          <td className="px-3 py-2 uppercase">{tr.direction}</td>
                          <td className="font-mono-num px-3 py-2 text-right">
                            {formatRate(tr.entry_price, decimalsForPair(tr.pair))} →{" "}
                            {formatRate(tr.exit_price, decimalsForPair(tr.pair))}
                          </td>
                          <td className="font-mono-num px-3 py-2 text-right">{formatPct(tr.return_pct)}</td>
                          <td
                            className="font-mono-num px-3 py-2 text-right font-semibold"
                            style={{ color: tr.realized_pnl >= 0 ? "var(--good)" : "var(--bad)" }}
                          >
                            {formatUsd(tr.realized_pnl, true)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
