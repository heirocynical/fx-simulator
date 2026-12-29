import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  FastForward,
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
import { DISCLAIMER_TEXT, INSTRUMENTS } from "../api/mockAdapter";
import type {
  BacktestRequest,
  BacktestResponse,
  MonteCarloRequest,
  MonteCarloResponse,
  PaperSessionResponse,
  Timeframe,
  TradeSide,
} from "../api/types";
import { CandlestickChart, type PriceLevelLine } from "../components/charts/CandlestickChart";
import { DisclaimerBanner, ProvenanceBar } from "../components/ui/ProvenanceBar";
import { formatPct, formatPips, formatRate, formatUsd, prefersReducedMotion } from "../lib/format";
import { useTheme } from "../lib/themeContext";

type TesterTab = "replay" | "montecarlo" | "paper";

const POPULAR_PAIRS = [
  "EURUSD",
  "GBPUSD",
  "USDJPY",
  "USDCAD",
  "AUDUSD",
  "XAUUSD",
  "XAGUSD",
  "XPTUSD",
  "USDMXN",
  "USDCHF",
];

function getDecimals(pair: string): number {
  return INSTRUMENTS.find((i) => i.symbol === pair)?.decimals ?? 4;
}

export default function StrategyTesterPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { theme } = useTheme();

  const rawTab = searchParams.get("tab");
  const tab: TesterTab =
    rawTab === "montecarlo" || rawTab === "paper" ? rawTab : "replay";
  const initialPair = searchParams.get("pair") ?? "EURUSD";

  // Historical Replay form state
  const [btForm, setBtForm] = useState<BacktestRequest>({
    pair: initialPair,
    timeframe: "1h",
    start_date: "2026-12-01",
    end_date: "2026-12-28",
    side: "buy",
    hold_bars: 28,
    size_lots: 0.25,
    leverage: 20,
    stop_loss_pips: 25,
    take_profit_pips: 50,
    initial_capital: 10000,
  });
  const [btResult, setBtResult] = useState<BacktestResponse | null>(null);
  const [replayIndex, setReplayIndex] = useState<number>(60);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  // Monte Carlo form state
  const [mcForm, setMcForm] = useState<MonteCarloRequest>({
    pair: initialPair,
    side: "buy",
    size_lots: 0.25,
    leverage: 20,
    stop_loss_pips: 30,
    take_profit_pips: 60,
    initial_capital: 10000,
    n_paths: 500,
    horizon_bars: 30,
    annual_vol_pct: 9.5,
    annual_drift_pct: 0,
    seed: 202612,
  });
  const [mcResult, setMcResult] = useState<MonteCarloResponse | null>(null);

  // Paper Trading state
  const [paper, setPaper] = useState<PaperSessionResponse | null>(null);
  const [paperPair, setPaperPair] = useState<string>(initialPair);
  const [paperSide, setPaperSide] = useState<TradeSide>("buy");
  const [paperSize, setPaperSize] = useState<number>(0.1);
  const [paperLeverage, setPaperLeverage] = useState<number>(20);
  const [paperSl, setPaperSl] = useState<number>(25);
  const [paperTp, setPaperTp] = useState<number>(50);

  const runBacktest = useCallback(async (req: BacktestRequest) => {
    setIsPlaying(false);
    const res = await apiClient.runBacktest(req);
    setBtResult(res);
    setReplayIndex(res.candles.length);
  }, []);

  const runMonteCarlo = useCallback(async (req: MonteCarloRequest) => {
    const res = await apiClient.runMonteCarlo(req);
    setMcResult(res);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.runBacktest(btForm),
      apiClient.runMonteCarlo(mcForm),
      apiClient.getPaperSession(),
    ])
      .then(([bt, mc, pp]) => {
        if (!active) return;
        setBtResult(bt);
        setReplayIndex(bt.candles.length);
        setMcResult(mc);
        setPaper(pp);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Replay timer
  useEffect(() => {
    if (!isPlaying || !btResult) return;
    const stepMs = prefersReducedMotion() ? 650 : 280;
    const id = window.setInterval(() => {
      setReplayIndex((curr) => {
        if (curr >= btResult.candles.length) {
          setIsPlaying(false);
          return btResult.candles.length;
        }
        return curr + 1;
      });
    }, stepMs);
    return () => window.clearInterval(id);
  }, [isPlaying, btResult]);

  const switchTab = (next: TesterTab) => {
    const params = new URLSearchParams(searchParams);
    params.set("tab", next);
    setSearchParams(params, { replace: true });
  };

  const visibleCandles = useMemo(() => {
    if (!btResult) return [];
    return btResult.candles.slice(0, Math.max(btResult.entry_index + 1, replayIndex));
  }, [btResult, replayIndex]);

  const visibleEquity = useMemo(() => {
    if (!btResult) return [];
    return btResult.equity_curve.slice(0, Math.max(btResult.entry_index + 1, replayIndex));
  }, [btResult, replayIndex]);

  const replayPriceLines: PriceLevelLine[] = useMemo(() => {
    if (!btResult) return [];
    const lines: PriceLevelLine[] = [
      { price: btResult.trade.entry_price, title: "ENTRY", color: "#7dd3fc" },
      { price: btResult.trade.stop_loss_price, title: "SL", color: "#fb7185", dashed: true },
      { price: btResult.trade.take_profit_price, title: "TP", color: "#34d399", dashed: true },
    ];
    if (replayIndex > btResult.exit_index) {
      lines.push({ price: btResult.trade.exit_price, title: "EXIT", color: "#fbbf24" });
    }
    return lines;
  }, [btResult, replayIndex]);

  const chartColors = useMemo(() => {
    const isLight = theme === "light";
    return {
      grid: isLight ? "#dce4ef" : "#1f2e48",
      axis: isLight ? "#475569" : "#9eb0c9",
      accent: isLight ? "#0f766e" : "#2dd4bf",
      good: isLight ? "#047857" : "#34d399",
      bad: isLight ? "#be123c" : "#fb7185",
      warn: isLight ? "#b45309" : "#fbbf24",
      info: isLight ? "#0369a1" : "#7dd3fc",
      tooltipBg: isLight ? "#ffffff" : "#10192b",
      tooltipBorder: isLight ? "#cbd5e1" : "#2d4062",
    };
  }, [theme]);

  const activeMeta =
    tab === "replay" ? btResult : tab === "montecarlo" ? mcResult : paper;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="m-0 font-extrabold tracking-tight" style={{ fontSize: "var(--text-h1)" }}>
            Strategy Tester &amp; Simulator
          </h1>
          <span className="fx-badge fx-badge-info">
            <FlaskConical size={12} aria-hidden="true" />
            SIMULATED ENVIRONMENT
          </span>
        </div>
        <p className="m-0 max-w-3xl text-sm" style={{ color: "var(--text-soft)" }}>
          Test historical entries with spread costs, leverage, and stop/target rules, stress-test
          uncertainty with Monte Carlo paths, or run a forward paper-trading session.
        </p>
        <ProvenanceBar meta={activeMeta} forceSimulated />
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
            { id: "paper", label: "Future · Paper Trading (SIMULATED)" },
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
          {/* Parameters Form */}
          <form
            aria-label="Historical backtest parameters"
            className="fx-card flex h-fit flex-col gap-3.5 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              void runBacktest(btForm);
            }}
          >
            <h2 className="m-0 text-sm font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
              Replay Parameters
            </h2>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1 text-xs font-medium">
                Pair / Metal
                <select
                  className="fx-input"
                  value={btForm.pair}
                  onChange={(e) => setBtForm((f) => ({ ...f, pair: e.target.value }))}
                >
                  {POPULAR_PAIRS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs font-medium">
                Timeframe
                <select
                  className="fx-input"
                  value={btForm.timeframe}
                  onChange={(e) =>
                    setBtForm((f) => ({ ...f, timeframe: e.target.value as Timeframe }))
                  }
                >
                  <option value="15m">15m</option>
                  <option value="1h">1h</option>
                  <option value="1d">1d</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1 text-xs font-medium">
                Start Date
                <input
                  type="date"
                  className="fx-input"
                  value={btForm.start_date}
                  onChange={(e) => setBtForm((f) => ({ ...f, start_date: e.target.value }))}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium">
                End Date
                <input
                  type="date"
                  className="fx-input"
                  value={btForm.end_date}
                  onChange={(e) => setBtForm((f) => ({ ...f, end_date: e.target.value }))}
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={btForm.side === "buy"}
                onClick={() => setBtForm((f) => ({ ...f, side: "buy" }))}
                className="fx-btn"
                style={{
                  background: btForm.side === "buy" ? "var(--good-bg)" : "var(--bg-subtle)",
                  borderColor: btForm.side === "buy" ? "var(--good)" : "var(--line)",
                  color: btForm.side === "buy" ? "var(--good)" : "var(--text-soft)",
                }}
              >
                Buy (Long)
              </button>
              <button
                type="button"
                aria-pressed={btForm.side === "sell"}
                onClick={() => setBtForm((f) => ({ ...f, side: "sell" }))}
                className="fx-btn"
                style={{
                  background: btForm.side === "sell" ? "var(--bad-bg)" : "var(--bg-subtle)",
                  borderColor: btForm.side === "sell" ? "var(--bad)" : "var(--line)",
                  color: btForm.side === "sell" ? "var(--bad)" : "var(--text-soft)",
                }}
              >
                Sell (Short)
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1 text-xs font-medium">
                Hold Duration (bars)
                <input
                  type="number"
                  min={2}
                  max={80}
                  className="fx-input font-mono-num"
                  value={btForm.hold_bars}
                  onChange={(e) =>
                    setBtForm((f) => ({ ...f, hold_bars: Math.max(2, Number(e.target.value) || 10) }))
                  }
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium">
                Size (lots)
                <input
                  type="number"
                  step="0.05"
                  min={0.01}
                  max={5}
                  className="fx-input font-mono-num"
                  value={btForm.size_lots}
                  onChange={(e) =>
                    setBtForm((f) => ({ ...f, size_lots: Math.max(0.01, Number(e.target.value) || 0.1) }))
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
                SL (pips)
                <input
                  type="number"
                  min={5}
                  max={500}
                  className="fx-input font-mono-num"
                  value={btForm.stop_loss_pips}
                  onChange={(e) =>
                    setBtForm((f) => ({ ...f, stop_loss_pips: Math.max(0, Number(e.target.value) || 0) }))
                  }
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium">
                TP (pips)
                <input
                  type="number"
                  min={5}
                  max={1000}
                  className="fx-input font-mono-num"
                  value={btForm.take_profit_pips}
                  onChange={(e) =>
                    setBtForm((f) => ({ ...f, take_profit_pips: Math.max(0, Number(e.target.value) || 0) }))
                  }
                />
              </label>
            </div>

            <button type="submit" className="fx-btn fx-btn-primary mt-1 w-full">
              Run Historical Replay
            </button>
          </form>

          {/* Replay Charts & Metrics */}
          <div className="flex min-w-0 flex-col gap-5">
            {btResult && (
              <>
                {/* Summary KPIs */}
                <div className="fx-kpi-grid">
                  <div className="fx-card p-3.5">
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      Net P&amp;L (after spread)
                    </div>
                    <div
                      className="font-mono-num mt-1 text-xl font-bold"
                      style={{ color: btResult.summary.net_pnl >= 0 ? "var(--good)" : "var(--bad)" }}
                    >
                      {formatUsd(btResult.summary.net_pnl, true)}
                    </div>
                    <div className="font-mono-num text-xs" style={{ color: "var(--dim)" }}>
                      {formatPips(btResult.trade.pips)} · Spread {formatUsd(btResult.trade.spread_cost)}
                    </div>
                  </div>
                  <div className="fx-card p-3.5">
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      Ending Equity
                    </div>
                    <div className="font-mono-num mt-1 text-xl font-bold">
                      {formatUsd(btResult.summary.ending_equity)}
                    </div>
                    <div className="font-mono-num text-xs" style={{ color: "var(--dim)" }}>
                      Return {formatPct(btResult.summary.return_pct)}
                    </div>
                  </div>
                  <div className="fx-card p-3.5">
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      Max Drawdown
                    </div>
                    <div className="font-mono-num mt-1 text-xl font-bold" style={{ color: "var(--bad)" }}>
                      -{btResult.summary.max_drawdown_pct.toFixed(2)}%
                    </div>
                    <div className="font-mono-num text-xs" style={{ color: "var(--dim)" }}>
                      Margin {formatUsd(btResult.summary.margin_used)}
                    </div>
                  </div>
                  <div className="fx-card p-3.5">
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      Exit Trigger
                    </div>
                    <div className="mt-1 text-base font-bold uppercase">
                      {btResult.summary.exit_reason.replace("_", " ")}
                    </div>
                    <div className="font-mono-num text-xs" style={{ color: "var(--dim)" }}>
                      Planned R:R {btResult.summary.risk_reward_planned}:1
                    </div>
                  </div>
                </div>

                {/* Candlestick Replay Card */}
                <section aria-label="Candlestick replay" className="fx-card flex flex-col gap-3 p-4">
                  <div className="fx-card-toolbar">
                    <div>
                      <h2 className="m-0 text-base font-bold">
                        {btResult.request.pair} ({btResult.request.timeframe}) ·{" "}
                        {btResult.request.side.toUpperCase()} Replay
                      </h2>
                      <div className="font-mono-num text-xs" style={{ color: "var(--muted)" }}>
                        Entry {formatRate(btResult.trade.entry_price, getDecimals(btResult.request.pair))} ·
                        SL {formatRate(btResult.trade.stop_loss_price, getDecimals(btResult.request.pair))} ·
                        TP {formatRate(btResult.trade.take_profit_price, getDecimals(btResult.request.pair))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        className="fx-btn px-2.5 py-1 text-xs"
                        aria-label="Reset replay to entry bar"
                        onClick={() => {
                          setIsPlaying(false);
                          setReplayIndex(btResult.entry_index + 1);
                        }}
                      >
                        <RotateCcw size={13} aria-hidden="true" />
                        Reset
                      </button>
                      <button
                        type="button"
                        className="fx-btn px-2.5 py-1 text-xs"
                        aria-label="Step back one bar"
                        onClick={() => {
                          setIsPlaying(false);
                          setReplayIndex((i) => Math.max(btResult.entry_index + 1, i - 1));
                        }}
                      >
                        <SkipBack size={13} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="fx-btn fx-btn-primary px-3 py-1 text-xs"
                        onClick={() => {
                          if (replayIndex >= btResult.candles.length) {
                            setReplayIndex(btResult.entry_index + 1);
                          }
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
                        aria-label="Step forward one bar"
                        onClick={() => {
                          setIsPlaying(false);
                          setReplayIndex((i) => Math.min(btResult.candles.length, i + 1));
                        }}
                      >
                        <SkipForward size={13} aria-hidden="true" />
                      </button>
                      <span className="fx-badge font-mono-num">
                        Bar {visibleCandles.length}/{btResult.candles.length}
                      </span>
                    </div>
                  </div>

                  <CandlestickChart
                    candles={visibleCandles}
                    decimals={getDecimals(btResult.request.pair)}
                    priceLines={replayPriceLines}
                    height={330}
                    ariaLabel={btResult.request.pair + " candlestick replay chart"}
                    summaryText={
                      btResult.request.pair +
                      " " +
                      btResult.request.side +
                      " replay from entry " +
                      String(btResult.trade.entry_price) +
                      " to exit " +
                      String(btResult.trade.exit_price) +
                      ", net P&L " +
                      formatUsd(btResult.summary.net_pnl, true)
                    }
                  />
                </section>

                {/* Equity & Drawdown Charts */}
                <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                  <section aria-label="Equity curve" className="fx-card p-4">
                    <h3 className="m-0 mb-3 text-sm font-bold">Equity Curve (USD)</h3>
                    <div className="h-52 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={visibleEquity}>
                          <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} />
                          <XAxis dataKey="bar" stroke={chartColors.axis} fontSize={11} />
                          <YAxis
                            stroke={chartColors.axis}
                            fontSize={11}
                            domain={["auto", "auto"]}
                            width={62}
                          />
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
                        <AreaChart data={visibleEquity}>
                          <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} />
                          <XAxis dataKey="bar" stroke={chartColors.axis} fontSize={11} />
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
                {POPULAR_PAIRS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1 text-xs font-medium">
                Simulated Paths
                <input
                  type="number"
                  min={100}
                  max={2000}
                  step={100}
                  className="fx-input font-mono-num"
                  value={mcForm.n_paths}
                  onChange={(e) =>
                    setMcForm((f) => ({ ...f, n_paths: Math.max(100, Number(e.target.value) || 500) }))
                  }
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium">
                Horizon (bars)
                <input
                  type="number"
                  min={5}
                  max={100}
                  className="fx-input font-mono-num"
                  value={mcForm.horizon_bars}
                  onChange={(e) =>
                    setMcForm((f) => ({ ...f, horizon_bars: Math.max(5, Number(e.target.value) || 30) }))
                  }
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1 text-xs font-medium">
                Annual Vol (%)
                <input
                  type="number"
                  step="0.5"
                  min={1}
                  max={60}
                  className="fx-input font-mono-num"
                  value={mcForm.annual_vol_pct}
                  onChange={(e) =>
                    setMcForm((f) => ({ ...f, annual_vol_pct: Math.max(1, Number(e.target.value) || 9) }))
                  }
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium">
                Annual Drift (%)
                <input
                  type="number"
                  step="0.5"
                  min={-30}
                  max={30}
                  className="fx-input font-mono-num"
                  value={mcForm.annual_drift_pct}
                  onChange={(e) =>
                    setMcForm((f) => ({ ...f, annual_drift_pct: Number(e.target.value) || 0 }))
                  }
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1 text-xs font-medium">
                SL (pips)
                <input
                  type="number"
                  min={5}
                  max={500}
                  className="fx-input font-mono-num"
                  value={mcForm.stop_loss_pips}
                  onChange={(e) =>
                    setMcForm((f) => ({ ...f, stop_loss_pips: Math.max(0, Number(e.target.value) || 0) }))
                  }
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium">
                TP (pips)
                <input
                  type="number"
                  min={5}
                  max={1000}
                  className="fx-input font-mono-num"
                  value={mcForm.take_profit_pips}
                  onChange={(e) =>
                    setMcForm((f) => ({ ...f, take_profit_pips: Math.max(0, Number(e.target.value) || 0) }))
                  }
                />
              </label>
            </div>

            <button type="submit" className="fx-btn fx-btn-primary mt-1 w-full">
              Run Monte Carlo Paths
            </button>
          </form>

          <div className="flex min-w-0 flex-col gap-5">
            {mcResult && (
              <>
                <div className="fx-kpi-grid">
                  <div className="fx-card p-3.5">
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      Probability of Loss
                    </div>
                    <div className="font-mono-num mt-1 text-xl font-bold" style={{ color: "var(--bad)" }}>
                      {mcResult.probability_of_loss_pct.toFixed(1)}%
                    </div>
                    <div className="text-xs" style={{ color: "var(--dim)" }}>
                      Across {mcResult.n_paths} simulated paths
                    </div>
                  </div>
                  <div className="fx-card p-3.5">
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      Expected P&amp;L (Mean)
                    </div>
                    <div
                      className="font-mono-num mt-1 text-xl font-bold"
                      style={{ color: mcResult.expected_pnl >= 0 ? "var(--good)" : "var(--bad)" }}
                    >
                      {formatUsd(mcResult.expected_pnl, true)}
                    </div>
                    <div className="text-xs" style={{ color: "var(--dim)" }}>
                      Median (P50): {formatUsd(mcResult.percentiles.p50, true)}
                    </div>
                  </div>
                  <div className="fx-card p-3.5">
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      P5 Tail Downside
                    </div>
                    <div className="font-mono-num mt-1 text-xl font-bold" style={{ color: "var(--bad)" }}>
                      {formatUsd(mcResult.percentiles.p5, true)}
                    </div>
                    <div className="text-xs" style={{ color: "var(--dim)" }}>
                      P25: {formatUsd(mcResult.percentiles.p25, true)}
                    </div>
                  </div>
                  <div className="fx-card p-3.5">
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      P95 Upside
                    </div>
                    <div className="font-mono-num mt-1 text-xl font-bold" style={{ color: "var(--good)" }}>
                      {formatUsd(mcResult.percentiles.p95, true)}
                    </div>
                    <div className="text-xs" style={{ color: "var(--dim)" }}>
                      P75: {formatUsd(mcResult.percentiles.p75, true)}
                    </div>
                  </div>
                </div>

                {/* Fan Chart */}
                <section aria-label="Monte Carlo percentile fan chart" className="fx-card p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="m-0 text-sm font-bold">
                      Simulated Equity Percentile Fan (P5 / P25 / P50 / P75 / P95)
                    </h3>
                    <span className="fx-badge fx-badge-info">SIMULATED · GBM + SL/TP</span>
                  </div>
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={mcResult.fan_series}>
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
                        <ReferenceLine y={mcResult.initial_capital} stroke={chartColors.axis} strokeDasharray="4 4" />
                        <Line type="monotone" dataKey="p95" name="P95" stroke={chartColors.good} strokeDasharray="4 3" dot={false} strokeWidth={1.6} isAnimationActive={false} />
                        <Line type="monotone" dataKey="p75" name="P75" stroke={chartColors.info} dot={false} strokeWidth={1.5} isAnimationActive={false} />
                        <Line type="monotone" dataKey="p50" name="P50 (Median)" stroke={chartColors.accent} dot={false} strokeWidth={2.5} isAnimationActive={false} />
                        <Line type="monotone" dataKey="p25" name="P25" stroke={chartColors.warn} dot={false} strokeWidth={1.5} isAnimationActive={false} />
                        <Line type="monotone" dataKey="p5" name="P5" stroke={chartColors.bad} strokeDasharray="4 3" dot={false} strokeWidth={1.6} isAnimationActive={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                {/* Histogram */}
                <section aria-label="Simulated P&L distribution histogram" className="fx-card p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="m-0 text-sm font-bold">Terminal P&amp;L Distribution Histogram</h3>
                    <span className="text-xs" style={{ color: "var(--muted)" }}>
                      Red = Loss bins · Green = Gain bins
                    </span>
                  </div>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={mcResult.histogram}>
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
                          {mcResult.histogram.map((bin, idx) => (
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
      )}

      {/* TAB 3: FUTURE / PAPER TRADING (SIMULATED) */}
      {tab === "paper" && paper && (
        <div className="flex flex-col gap-5">
          <div className="fx-kpi-grid">
            <div className="fx-card p-3.5">
              <div className="text-xs" style={{ color: "var(--muted)" }}>
                Simulated Equity
              </div>
              <div className="font-mono-num mt-1 text-xl font-bold">{formatUsd(paper.equity)}</div>
              <div className="text-xs" style={{ color: "var(--dim)" }}>
                Start {formatUsd(paper.starting_balance)}
              </div>
            </div>
            <div className="fx-card p-3.5">
              <div className="text-xs" style={{ color: "var(--muted)" }}>
                Cash Balance
              </div>
              <div className="font-mono-num mt-1 text-xl font-bold">{formatUsd(paper.balance)}</div>
              <div className="text-xs" style={{ color: "var(--dim)" }}>
                Tick #{paper.tick_index}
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
            {/* Paper Order Ticket */}
            <form
              aria-label="Open paper position"
              className="fx-card flex h-fit flex-col gap-3.5 p-4"
              onSubmit={async (e) => {
                e.preventDefault();
                const updated = await apiClient.openPaperPosition({
                  pair: paperPair,
                  side: paperSide,
                  size_lots: paperSize,
                  leverage: paperLeverage,
                  stop_loss_pips: paperSl,
                  take_profit_pips: paperTp,
                });
                setPaper(updated);
              }}
            >
              <div className="flex items-center justify-between">
                <h2 className="m-0 text-sm font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                  Paper Ticket
                </h2>
                <span className="fx-badge fx-badge-info">SIMULATED</span>
              </div>

              <label className="flex flex-col gap-1 text-xs font-medium">
                Instrument
                <select
                  className="fx-input"
                  value={paperPair}
                  onChange={(e) => setPaperPair(e.target.value)}
                >
                  {POPULAR_PAIRS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPaperSide("buy")}
                  aria-pressed={paperSide === "buy"}
                  className="fx-btn"
                  style={{
                    background: paperSide === "buy" ? "var(--good-bg)" : "var(--bg-subtle)",
                    borderColor: paperSide === "buy" ? "var(--good)" : "var(--line)",
                    color: paperSide === "buy" ? "var(--good)" : "var(--text-soft)",
                  }}
                >
                  Buy
                </button>
                <button
                  type="button"
                  onClick={() => setPaperSide("sell")}
                  aria-pressed={paperSide === "sell"}
                  className="fx-btn"
                  style={{
                    background: paperSide === "sell" ? "var(--bad-bg)" : "var(--bg-subtle)",
                    borderColor: paperSide === "sell" ? "var(--bad)" : "var(--line)",
                    color: paperSide === "sell" ? "var(--bad)" : "var(--text-soft)",
                  }}
                >
                  Sell
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-xs font-medium">
                  Size (lots)
                  <input
                    type="number"
                    step="0.05"
                    min={0.01}
                    max={5}
                    className="fx-input font-mono-num"
                    value={paperSize}
                    onChange={(e) => setPaperSize(Math.max(0.01, Number(e.target.value) || 0.1))}
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium">
                  Leverage
                  <input
                    type="number"
                    min={1}
                    max={100}
                    className="fx-input font-mono-num"
                    value={paperLeverage}
                    onChange={(e) => setPaperLeverage(Math.max(1, Number(e.target.value) || 20))}
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-xs font-medium">
                  SL (pips)
                  <input
                    type="number"
                    min={0}
                    className="fx-input font-mono-num"
                    value={paperSl}
                    onChange={(e) => setPaperSl(Math.max(0, Number(e.target.value) || 0))}
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium">
                  TP (pips)
                  <input
                    type="number"
                    min={0}
                    className="fx-input font-mono-num"
                    value={paperTp}
                    onChange={(e) => setPaperTp(Math.max(0, Number(e.target.value) || 0))}
                  />
                </label>
              </div>

              <button type="submit" className="fx-btn fx-btn-primary w-full">
                <TrendingUp size={15} aria-hidden="true" />
                Open Paper Position
              </button>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  className="fx-btn flex-1 text-xs"
                  onClick={async () => setPaper(await apiClient.advancePaperTick())}
                >
                  <FastForward size={13} aria-hidden="true" />
                  Next Tick
                </button>
                <button
                  type="button"
                  className="fx-btn text-xs"
                  onClick={async () => setPaper(await apiClient.resetPaperSession())}
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  Reset
                </button>
              </div>
            </form>

            {/* Open Positions & Closed Log */}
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
                        <th className="px-3 py-2 text-right font-semibold">Size</th>
                        <th className="px-3 py-2 text-right font-semibold">Entry</th>
                        <th className="px-3 py-2 text-right font-semibold">Mark</th>
                        <th className="px-3 py-2 text-right font-semibold">Unrealized</th>
                        <th className="px-3 py-2 text-right font-semibold">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paper.open_positions.map((pos) => (
                        <tr key={pos.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                          <td className="font-mono-num px-3 py-2.5 font-bold">{pos.pair}</td>
                          <td className="px-3 py-2.5">
                            <span className={pos.side === "buy" ? "fx-badge fx-badge-good uppercase" : "fx-badge fx-badge-bad uppercase"}>
                              {pos.side}
                            </span>
                          </td>
                          <td className="font-mono-num px-3 py-2.5 text-right">{pos.size_lots.toFixed(2)}</td>
                          <td className="font-mono-num px-3 py-2.5 text-right">
                            {formatRate(pos.entry_price, getDecimals(pos.pair))}
                          </td>
                          <td className="font-mono-num px-3 py-2.5 text-right">
                            {formatRate(pos.current_price, getDecimals(pos.pair))}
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
                              onClick={async () => setPaper(await apiClient.closePaperPosition(pos.id))}
                            >
                              Close
                            </button>
                          </td>
                        </tr>
                      ))}
                      {paper.open_positions.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-4 py-6 text-center text-xs" style={{ color: "var(--muted)" }}>
                            No open paper positions. Use the ticket to open a simulated trade.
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
                        <th className="px-3 py-2 text-right font-semibold">Pips</th>
                        <th className="px-3 py-2 text-right font-semibold">Realized P&amp;L</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paper.closed_trades.map((tr) => (
                        <tr key={tr.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                          <td className="font-mono-num px-3 py-2 font-bold">{tr.pair}</td>
                          <td className="px-3 py-2 uppercase">{tr.side}</td>
                          <td className="font-mono-num px-3 py-2 text-right">
                            {formatRate(tr.entry_price, getDecimals(tr.pair))} →{" "}
                            {formatRate(tr.exit_price, getDecimals(tr.pair))}
                          </td>
                          <td className="font-mono-num px-3 py-2 text-right">{formatPips(tr.pips)}</td>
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

      <DisclaimerBanner text={DISCLAIMER_TEXT} />
    </div>
  );
}
