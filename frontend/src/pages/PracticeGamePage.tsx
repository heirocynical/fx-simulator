import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ArrowDownRight,
  ArrowUpRight,
  Award,
  BarChart3,
  CheckCircle2,
  Eye,
  Flame,
  Pencil,
  RefreshCw,
  Target,
  XCircle,
} from "lucide-react";
import { apiClient } from "../api/client";
import type {
  ChartCandle,
  EvidenceItem,
  GameRevealResponse,
  GameRoundResponse,
  GameStatsResponse,
} from "../api/types";
import { CandlestickChart, type PriceLevelLine } from "../components/charts/CandlestickChart";
import { ProvenanceBar } from "../components/ui/ProvenanceBar";
import {
  gradePredictedPath,
  type DrawingItem,
  type PredictedPathGrade,
} from "../lib/drawings";
import { formatPct, prefersReducedMotion } from "../lib/format";
import { buildPracticeTimeLabels } from "../lib/practiceTime";

const GAME_PAIRS = ["EURUSD", "GBPUSD", "USDJPY", "XAUUSD", "XAGUSD", "AUDUSD"];

const EVIDENCE_OPTIONS: Array<{ id: EvidenceItem; label: string; description: string }> = [
  { id: "trend", label: "Trend structure", description: "Higher highs/lows or directional slope" },
  { id: "support_resistance", label: "Support / Resistance", description: "Reaction near a prior swing level" },
  { id: "patterns", label: "Candlestick patterns", description: "Engulfing, hammer, doji, or break" },
  { id: "indicators", label: "Indicators / Momentum", description: "SMA/EMA slope, RSI, or volatility" },
];

function decimalsForPair(pair: string): number {
  if (pair.includes("JPY") || pair.startsWith("XA") || pair.startsWith("XP")) return 2;
  return 4;
}

function pipSizeForPair(pair: string): number {
  if (pair.includes("JPY") || pair.startsWith("XAG")) return 0.01;
  if (pair.startsWith("XAU") || pair.startsWith("XPT")) return 0.1;
  return 0.0001;
}

// Deterministic synthetic base timestamp for zero-leakage AnonymousBar indexing
const ANON_BASE_UNIX = 1700000000;
const ANON_STEP_SEC = 86400;

export default function PracticeGamePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const view: "drill" | "progress" =
    searchParams.get("view") === "progress" ? "progress" : "drill";

  const initialPair = searchParams.get("pair")?.toUpperCase();
  const [pair, setPair] = useState<string>(
    initialPair && GAME_PAIRS.includes(initialPair) ? initialPair : "EURUSD"
  );
  const [interval, setIntervalVal] = useState<"1d" | "1h">("1d");
  const [roundSeed, setRoundSeed] = useState<number>(101);
  const [round, setRound] = useState<GameRoundResponse | null>(null);
  const [reveal, setReveal] = useState<GameRevealResponse | null>(null);
  const [revealedCount, setRevealedCount] = useState<number>(0);
  const [stats, setStats] = useState<GameStatsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [prediction, setPrediction] = useState<"up" | "down" | "target">("up");
  const [targetPrice, setTargetPrice] = useState<string>("");
  const [confidence, setConfidence] = useState<number>(0.65);
  const [checkedIds, setCheckedIds] = useState<EvidenceItem[]>(["trend", "support_resistance"]);
  const [drawings, setDrawings] = useState<DrawingItem[]>([]);
  const [pathGrade, setPathGrade] = useState<PredictedPathGrade | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.startGameRound({
        user_id: "default",
        pair,
        interval,
        lookback_bars: 60,
        horizon_bars: 10,
        include_hints: true,
        seed: roundSeed,
      }),
      apiClient.getGameStats("default"),
    ])
      .then(([r, st]) => {
        if (!active) return;
        setReveal(null);
        setRevealedCount(0);
        setPathGrade(null);
        setError(null);
        setRound(r);
        setStats(st);
        setTargetPrice((r.last_close * 1.01).toFixed(decimalsForPair(r.pair)));
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not start practice round.");
      });
    return () => {
      active = false;
    };
  }, [pair, interval, roundSeed]);

  // Animated reveal respecting prefers-reduced-motion
  useEffect(() => {
    if (!reveal || revealedCount >= reveal.revealed_bars.length) return;
    const stepDelay = prefersReducedMotion() ? 0 : 90;
    const stepSize = prefersReducedMotion() ? reveal.revealed_bars.length : 2;
    const id = window.setTimeout(() => {
      setRevealedCount((c) => Math.min(reveal.revealed_bars.length, c + stepSize));
    }, stepDelay);
    return () => window.clearTimeout(id);
  }, [reveal, revealedCount]);

  const toggleEvidence = (id: EvidenceItem) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleDrawingsChange = useCallback((items: DrawingItem[]) => {
    setDrawings(items);
  }, []);

  const handleReveal = async () => {
    if (!round) return;
    setError(null);
    try {
      const res = await apiClient.revealGameRound({
        round_id: round.round_id,
        user_id: "default",
        prediction,
        target_price: prediction === "target" ? Number(targetPrice) || round.last_close : null,
        confidence,
        evidence: checkedIds,
        notes: "",
      });
      setReveal(res);
      setRevealedCount(prefersReducedMotion() ? res.revealed_bars.length : 2);
      setStats(res.stats);

      // Optional Predicted Path grading (separate from official backend score)
      const pathDrawing = drawings.find((d) => d.type === "path");
      if (pathDrawing && pathDrawing.anchors.length >= 2) {
        const grade = gradePredictedPath(
          pathDrawing.anchors,
          round.visible_bars.length - 1,
          round.last_close,
          res.revealed_bars,
          pipSizeForPair(round.pair)
        );
        setPathGrade(grade);
      } else {
        setPathGrade(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reveal round.");
    }
  };

  const hasRevealDates = Boolean(
    reveal &&
      Array.isArray(reveal.visible_dates) &&
      reveal.visible_dates.length === (round?.visible_bars.length ?? -1)
  );

  const displayedCandles: ChartCandle[] = useMemo(() => {
    if (!round) return [];
    if (reveal && hasRevealDates && reveal.visible_dates) {
      const visible: ChartCandle[] = round.visible_bars.map((b, idx) => {
        const parsed = Math.floor(Date.parse(reveal.visible_dates![idx]) / 1000);
        return {
          time: Number.isFinite(parsed) ? parsed : ANON_BASE_UNIX + b.bar_index * ANON_STEP_SEC,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
          volume: b.volume,
        };
      });
      const revealed: ChartCandle[] = reveal.revealed_bars.slice(0, revealedCount).map((b, idx) => {
        const parsed = Math.floor(Date.parse(b.timestamp) / 1000);
        return {
          time: Number.isFinite(parsed)
            ? parsed
            : ANON_BASE_UNIX + (round.visible_bars.length + idx) * ANON_STEP_SEC,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
          volume: b.volume,
        };
      });
      return [...visible, ...revealed];
    }

    const visible: ChartCandle[] = round.visible_bars.map((b) => ({
      time: ANON_BASE_UNIX + b.bar_index * ANON_STEP_SEC,
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close,
      volume: b.volume,
    }));
    if (!reveal) return visible;
    const baseIdx = round.visible_bars.length;
    const revealed: ChartCandle[] = reveal.revealed_bars.slice(0, revealedCount).map((b, idx) => ({
      time: ANON_BASE_UNIX + (baseIdx + idx) * ANON_STEP_SEC,
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close,
      volume: b.volume,
    }));
    return [...visible, ...revealed];
  }, [round, reveal, revealedCount, hasRevealDates]);

  const practiceTime = useMemo(
    () =>
      hasRevealDates
        ? undefined
        : buildPracticeTimeLabels(displayedCandles, round?.visible_bars.length ?? 0),
    [displayedCandles, round, hasRevealDates]
  );

  const priceLines: PriceLevelLine[] = useMemo(() => {
    if (!round) return [];
    const lines: PriceLevelLine[] = [
      { price: round.last_close, title: "CUTOFF", color: "#f59e0b", dashed: true },
    ];
    if (reveal && revealedCount >= reveal.revealed_bars.length) {
      lines.push({
        price: reveal.exit_price,
        title: "REVEAL",
        color: reveal.correct ? "#38bdf8" : "#fb7185",
      });
    }
    return lines;
  }, [round, reveal, revealedCount]);

  const switchView = (next: "drill" | "progress") => {
    const params = new URLSearchParams(searchParams);
    params.set("view", next);
    setSearchParams(params, { replace: true });
  };

  const hasPredictedPath = drawings.some((d) => d.type === "path");

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="m-0 font-extrabold tracking-tight" style={{ fontSize: "var(--text-h1)" }}>
            Chart-Reading Practice Game
          </h1>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => switchView("drill")}
              aria-pressed={view === "drill"}
              className={view === "drill" ? "fx-btn fx-btn-primary" : "fx-btn"}
            >
              <Eye size={14} aria-hidden="true" />
              Practice Drill
            </button>
            <button
              type="button"
              onClick={() => switchView("progress")}
              aria-pressed={view === "progress"}
              className={view === "progress" ? "fx-btn fx-btn-primary" : "fx-btn"}
            >
              <BarChart3 size={14} aria-hidden="true" />
              Progress Dashboard
            </button>
          </div>
        </div>
        <p className="m-0 max-w-3xl text-sm" style={{ color: "var(--text-soft)" }}>
          Zero-leakage candlestick drills with real dates stripped until reveal. Draw trendlines,
          support/resistance zones, Fibonacci levels, or a predicted path before committing.
        </p>
        <ProvenanceBar meta={round} hideDates={!reveal} />
      </header>

      {error && (
        <div role="alert" className="fx-card p-4 text-sm" style={{ color: "var(--bad)" }}>
          {error}
        </div>
      )}

      {view === "drill" && round && (
        <div className="fx-divider-grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_330px]">
          {/* Chart + Drawing Tools */}
          <section aria-label="Practice round chart" className="flex flex-col gap-3 p-4">
            <div className="fx-card-toolbar">
              <div className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor="game-pair">
                  Practice pair
                </label>
                <select
                  id="game-pair"
                  className="fx-input w-auto"
                  value={pair}
                  onChange={(e) => setPair(e.target.value)}
                >
                  {GAME_PAIRS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>

                <label className="sr-only" htmlFor="game-tf">
                  Practice interval
                </label>
                <select
                  id="game-tf"
                  className="fx-input w-auto"
                  value={interval}
                  onChange={(e) => setIntervalVal(e.target.value as "1d" | "1h")}
                >
                  <option value="1d">1d</option>
                  <option value="1h">1h</option>
                </select>

                {!reveal && (
                  <span className="fx-badge fx-badge-warn">
                    Next {round.horizon_bars} bars hidden · Dates stripped
                  </span>
                )}
                {hasPredictedPath && !reveal && (
                  <span className="fx-badge fx-badge-info">
                    <Pencil size={11} aria-hidden="true" />
                    Predicted Path Ready
                  </span>
                )}
              </div>

              <button
                type="button"
                className="fx-btn px-3 py-1.5 text-xs"
                onClick={() => setRoundSeed((s) => s + 17)}
              >
                <RefreshCw size={13} aria-hidden="true" />
                New Round
              </button>
            </div>

            <CandlestickChart
              candles={displayedCandles}
              practiceTime={practiceTime}
              decimals={decimalsForPair(round.pair)}
              priceLines={priceLines}
              height={370}
              enableDrawing
              enablePredictedPath
              rightOffsetBars={reveal ? 4 : 14}
              storageKey={"fx-draw:game:" + round.pair + ":" + round.interval + ":" + round.round_id}
              onDrawingsChange={handleDrawingsChange}
              ariaLabel={round.pair + " chart reading practice round"}
              summaryText={
                reveal
                  ? "Revealed " + round.pair + " round: " + reveal.feedback
                  : "Hidden future " + round.pair + " round with " + String(round.visible_bars.length) + " visible bars."
              }
            />

            {/* Reveal Outcome + Optional Predicted Path Grade */}
            {reveal && (
              <div className="flex flex-col gap-3">
                <div
                  role="status"
                  aria-live="polite"
                  className="fx-card-subtle flex flex-col gap-2 p-4"
                  style={{
                    borderColor: reveal.correct ? "var(--good-border)" : "var(--bad-border)",
                    background: reveal.correct ? "var(--good-bg)" : "var(--bad-bg)",
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold">
                      {reveal.correct ? (
                        <CheckCircle2 size={18} style={{ color: "var(--good)" }} aria-hidden="true" />
                      ) : (
                        <XCircle size={18} style={{ color: "var(--bad)" }} aria-hidden="true" />
                      )}
                      <span>
                        {reveal.correct ? "Prediction Correct" : "Prediction Missed"} · Actual:{" "}
                        {reveal.actual_direction.toUpperCase()} ({formatPct(reveal.actual_return_pct)})
                      </span>
                    </div>
                    <span className="fx-badge font-mono-num">
                      Score {reveal.score.toFixed(0)}/100 · Cutoff {reveal.cutoff_date.slice(0, 10)}
                    </span>
                  </div>
                  <p className="m-0 text-sm" style={{ color: "var(--text-soft)" }}>
                    {reveal.feedback}
                  </p>
                </div>

                {pathGrade && (
                  <div
                    className="fx-card-subtle flex flex-col gap-1.5 p-3.5 text-xs"
                    style={{ borderColor: "var(--info-border)", background: "var(--info-bg)" }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="flex items-center gap-1.5" style={{ color: "var(--text)" }}>
                        <Pencil size={13} style={{ color: "var(--info)" }} aria-hidden="true" />
                        Optional Predicted Path Grade
                      </strong>
                      <span className="fx-badge fx-badge-info font-mono-num">
                        Path Score {pathGrade.pathScore}/100 · Error {pathGrade.endPriceErrorPct}% ({pathGrade.endPriceErrorPips} pips)
                      </span>
                    </div>
                    <p className="m-0" style={{ color: "var(--text-soft)" }}>
                      {pathGrade.summary}
                    </p>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Prediction & Evidence Panel */}
          <aside aria-label="Prediction and evidence checklist" className="flex flex-col gap-4 p-4">
            <h2 className="m-0 text-sm font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
              1. Your Prediction
            </h2>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={Boolean(reveal)}
                aria-pressed={prediction === "up"}
                onClick={() => setPrediction("up")}
                className="fx-btn px-2 py-2 text-xs"
                style={{
                  background: prediction === "up" ? "var(--good-bg)" : "var(--bg-subtle)",
                  borderColor: prediction === "up" ? "var(--good)" : "var(--line)",
                  color: prediction === "up" ? "var(--good)" : "var(--text-soft)",
                }}
              >
                <ArrowUpRight size={14} aria-hidden="true" />
                UP
              </button>
              <button
                type="button"
                disabled={Boolean(reveal)}
                aria-pressed={prediction === "down"}
                onClick={() => setPrediction("down")}
                className="fx-btn px-2 py-2 text-xs"
                style={{
                  background: prediction === "down" ? "var(--bad-bg)" : "var(--bg-subtle)",
                  borderColor: prediction === "down" ? "var(--bad)" : "var(--line)",
                  color: prediction === "down" ? "var(--bad)" : "var(--text-soft)",
                }}
              >
                <ArrowDownRight size={14} aria-hidden="true" />
                DOWN
              </button>
              <button
                type="button"
                disabled={Boolean(reveal)}
                aria-pressed={prediction === "target"}
                onClick={() => setPrediction("target")}
                className="fx-btn px-2 py-2 text-xs"
                style={{
                  background: prediction === "target" ? "var(--info-bg)" : "var(--bg-subtle)",
                  borderColor: prediction === "target" ? "var(--info)" : "var(--line)",
                  color: prediction === "target" ? "var(--info)" : "var(--text-soft)",
                }}
              >
                <Target size={14} aria-hidden="true" />
                Target
              </button>
            </div>

            {prediction === "target" && (
              <label className="flex flex-col gap-1 text-xs font-medium">
                Target Price
                <input
                  type="number"
                  step="0.0001"
                  disabled={Boolean(reveal)}
                  className="fx-input font-mono-num"
                  value={targetPrice}
                  onChange={(e) => setTargetPrice(e.target.value)}
                />
              </label>
            )}

            <label className="flex flex-col gap-1 text-xs font-medium">
              Confidence: <span className="font-mono-num">{Math.round(confidence * 100)}%</span>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                disabled={Boolean(reveal)}
                value={confidence}
                onChange={(e) => setConfidence(Number(e.target.value))}
                className="w-full accent-[var(--accent)]"
              />
            </label>

            <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
              <legend
                className="mb-1 text-xs font-bold uppercase tracking-wider"
                style={{ color: "var(--muted)" }}
              >
                2. Evidence Checklist
              </legend>
              {EVIDENCE_OPTIONS.map((opt) => {
                const checked = checkedIds.includes(opt.id);
                return (
                  <label
                    key={opt.id}
                    className="flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-xs transition-colors"
                    style={{
                      borderColor: checked ? "var(--accent-border)" : "var(--line)",
                      background: checked ? "var(--accent-soft)" : "var(--bg-subtle)",
                    }}
                  >
                    <input
                      type="checkbox"
                      disabled={Boolean(reveal)}
                      checked={checked}
                      onChange={() => toggleEvidence(opt.id)}
                      className="mt-0.5 accent-[var(--accent)]"
                    />
                    <span>
                      <strong className="block" style={{ color: "var(--text)" }}>
                        {opt.label}
                      </strong>
                      <span style={{ color: "var(--muted)" }}>{opt.description}</span>
                    </span>
                  </label>
                );
              })}
            </fieldset>

            {round.hints && round.hints.patterns.length > 0 && (
              <div className="fx-card-subtle p-2.5 text-[11px]" style={{ color: "var(--muted)" }}>
                <strong style={{ color: "var(--text)" }}>Detected patterns:</strong>{" "}
                {round.hints.patterns
                  .slice(-3)
                  .map((p) => p.pattern.replace("_", " ") + " (#" + String(p.bar_index) + ")")
                  .join(", ")}
              </div>
            )}

            {!reveal ? (
              <button type="button" onClick={() => void handleReveal()} className="fx-btn fx-btn-primary w-full py-2.5">
                <Eye size={15} aria-hidden="true" />
                Reveal Future Candles
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setRoundSeed((s) => s + 17)}
                className="fx-btn fx-btn-primary w-full py-2.5"
              >
                <RefreshCw size={15} aria-hidden="true" />
                Play Next Round
              </button>
            )}
          </aside>
        </div>
      )}

      {/* PROGRESS DASHBOARD */}
      {view === "progress" && stats && (
        <div className="flex flex-col gap-6">
          <div className="fx-kpi-grid">
            <div className="fx-card p-4">
              <div className="text-xs" style={{ color: "var(--muted)" }}>
                Overall Accuracy
              </div>
              <div className="font-mono-num mt-1 text-2xl font-extrabold" style={{ color: "var(--accent)" }}>
                {stats.accuracy_pct.toFixed(1)}%
              </div>
              <div className="text-xs" style={{ color: "var(--dim)" }}>
                {stats.correct_rounds} of {stats.total_rounds} rounds correct
              </div>
            </div>
            <div className="fx-card p-4">
              <div className="flex items-center gap-1.5 text-xs" style={{ color: "var(--muted)" }}>
                <Flame size={14} style={{ color: "var(--warn)" }} aria-hidden="true" />
                Current Streak
              </div>
              <div className="font-mono-num mt-1 text-2xl font-extrabold">{stats.current_streak}</div>
              <div className="text-xs" style={{ color: "var(--dim)" }}>
                Avg score {stats.avg_score.toFixed(1)}/100
              </div>
            </div>
            <div className="fx-card p-4">
              <div className="flex items-center gap-1.5 text-xs" style={{ color: "var(--muted)" }}>
                <Award size={14} style={{ color: "var(--good)" }} aria-hidden="true" />
                Best Streak
              </div>
              <div className="font-mono-num mt-1 text-2xl font-extrabold">{stats.best_streak}</div>
              <div className="text-xs" style={{ color: "var(--dim)" }}>
                Tracked by /api/game/stats
              </div>
            </div>
          </div>

          <section aria-labelledby="checklist-acc-heading" className="fx-card p-5">
            <h2 id="checklist-acc-heading" className="m-0 mb-4 text-base font-bold">
              Accuracy by Evidence Checklist Cue
            </h2>
            <div className="flex flex-col gap-3">
              {stats.by_evidence.map((item) => (
                <div key={item.key} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold capitalize">{item.key.replace("_", " ")}</span>
                    <span className="font-mono-num" style={{ color: "var(--muted)" }}>
                      {item.accuracy_pct.toFixed(0)}% ({item.correct}/{item.rounds})
                    </span>
                  </div>
                  <div
                    className="h-2.5 w-full overflow-hidden rounded-full"
                    style={{ background: "var(--bg-subtle)" }}
                    role="progressbar"
                    aria-valuenow={Math.round(item.accuracy_pct)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={item.key + " accuracy"}
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: Math.min(100, item.accuracy_pct) + "%",
                        background: item.accuracy_pct >= 55 ? "var(--good)" : "var(--warn)",
                      }}
                    />
                  </div>
                </div>
              ))}
              {stats.by_evidence.length === 0 && (
                <p className="m-0 text-xs" style={{ color: "var(--muted)" }}>
                  Complete a round with evidence cues checked to populate breakdown stats.
                </p>
              )}
            </div>
          </section>

          <section aria-labelledby="history-heading" className="fx-card overflow-hidden">
            <div className="border-b px-5 py-3.5" style={{ borderColor: "var(--line)" }}>
              <h2 id="history-heading" className="m-0 text-base font-bold">
                Recent Drill History
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr style={{ background: "var(--bg-subtle)", color: "var(--muted)" }}>
                    <th className="px-4 py-2.5 font-semibold">Pair</th>
                    <th className="px-4 py-2.5 font-semibold">Call</th>
                    <th className="px-4 py-2.5 font-semibold">Actual</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Score</th>
                    <th className="px-4 py-2.5 font-semibold">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.recent_history.map((h) => (
                    <tr key={h.round_id} className="border-t" style={{ borderColor: "var(--line)" }}>
                      <td className="font-mono-num px-4 py-2.5 font-bold">
                        {h.pair} <span style={{ color: "var(--dim)" }}>({h.interval})</span>
                      </td>
                      <td className="px-4 py-2.5 uppercase">{h.prediction}</td>
                      <td className="px-4 py-2.5 uppercase">{h.actual_direction}</td>
                      <td className="font-mono-num px-4 py-2.5 text-right">{h.score.toFixed(0)}</td>
                      <td className="px-4 py-2.5">
                        <span className={h.correct ? "fx-badge fx-badge-good" : "fx-badge fx-badge-bad"}>
                          {h.correct ? "Hit" : "Miss"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
