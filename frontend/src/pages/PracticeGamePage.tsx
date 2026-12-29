import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ArrowDownRight,
  ArrowUpRight,
  Award,
  BarChart3,
  CheckCircle2,
  Eye,
  Flame,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { apiClient } from "../api/client";
import { INSTRUMENTS } from "../api/mockAdapter";
import type {
  DirectionPrediction,
  PracticeRevealResponse,
  PracticeRoundResponse,
  PracticeStatsResponse,
  Timeframe,
} from "../api/types";
import { CandlestickChart, type PriceLevelLine } from "../components/charts/CandlestickChart";
import { ProvenanceBar } from "../components/ui/ProvenanceBar";
import { formatPips, prefersReducedMotion } from "../lib/format";

const GAME_PAIRS = ["EURUSD", "GBPUSD", "USDJPY", "XAUUSD", "XAGUSD", "AUDUSD"];

function getDecimals(pair: string): number {
  return INSTRUMENTS.find((i) => i.symbol === pair)?.decimals ?? 4;
}

export default function PracticeGamePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const view: "drill" | "progress" =
    searchParams.get("view") === "progress" ? "progress" : "drill";

  const [pair, setPair] = useState<string>("EURUSD");
  const [timeframe, setTimeframe] = useState<Timeframe>("1h");
  const [roundNumber, setRoundNumber] = useState<number>(1);
  const [round, setRound] = useState<PracticeRoundResponse | null>(null);
  const [reveal, setReveal] = useState<PracticeRevealResponse | null>(null);
  const [revealedCount, setRevealedCount] = useState<number>(0);
  const [stats, setStats] = useState<PracticeStatsResponse | null>(null);

  const [direction, setDirection] = useState<DirectionPrediction>("up");
  const [targetPips, setTargetPips] = useState<string>("20");
  const [checkedIds, setCheckedIds] = useState<string[]>(["trend", "sr"]);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.getGameRound({ pair, timeframe, roundNumber }),
      apiClient.getGameStats(),
    ])
      .then(([r, st]) => {
        if (!active) return;
        setReveal(null);
        setRevealedCount(0);
        setRound(r);
        setStats(st);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pair, timeframe, roundNumber]);

  // Animated reveal respecting prefers-reduced-motion
  useEffect(() => {
    if (!reveal || revealedCount >= reveal.hidden_candles.length) return;
    const stepDelay = prefersReducedMotion() ? 0 : 90;
    const stepSize = prefersReducedMotion() ? reveal.hidden_candles.length : 2;
    const id = window.setTimeout(() => {
      setRevealedCount((c) => Math.min(reveal.hidden_candles.length, c + stepSize));
    }, stepDelay);
    return () => window.clearTimeout(id);
  }, [reveal, revealedCount]);

  const toggleChecklist = (id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleReveal = async () => {
    if (!round) return;
    const parsedTarget = Number(targetPips);
    const res = await apiClient.revealGameRound({
      round_id: round.round_id,
      direction,
      target_pips: parsedTarget > 0 ? parsedTarget : undefined,
      checklist_ids: checkedIds,
    });
    setReveal(res);
    setRevealedCount(prefersReducedMotion() ? res.hidden_candles.length : 2);
    const updatedStats = await apiClient.getGameStats();
    setStats(updatedStats);
  };

  const displayedCandles = useMemo(() => {
    if (!round) return [];
    if (!reveal) return round.visible_candles;
    return [...round.visible_candles, ...reveal.hidden_candles.slice(0, revealedCount)];
  }, [round, reveal, revealedCount]);

  const priceLines: PriceLevelLine[] = useMemo(() => {
    if (!round || round.visible_candles.length === 0) return [];
    const cutoffClose = round.visible_candles[round.visible_candles.length - 1].close;
    const lines: PriceLevelLine[] = [
      { price: cutoffClose, title: "CUTOFF", color: "#7dd3fc", dashed: true },
    ];
    if (reveal && revealedCount >= reveal.hidden_candles.length) {
      lines.push({
        price: reveal.reveal_close,
        title: "REVEAL",
        color: reveal.is_correct ? "#34d399" : "#fb7185",
      });
    }
    return lines;
  }, [round, reveal, revealedCount]);

  const switchView = (next: "drill" | "progress") => {
    const params = new URLSearchParams(searchParams);
    params.set("view", next);
    setSearchParams(params, { replace: true });
  };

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
          Train price-action calibration without hindsight bias. Commit to a direction and evidence
          checklist before revealing the hidden future candles.
        </p>
        <ProvenanceBar meta={round ?? stats} forceSimulated />
      </header>

      {view === "drill" && round && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          {/* Chart Area */}
          <section aria-label="Practice round chart" className="fx-card flex flex-col gap-4 p-4">
            <div className="fx-card-toolbar">
              <div className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor="game-pair">
                  Practice pair
                </label>
                <select
                  id="game-pair"
                  className="fx-input w-auto"
                  value={pair}
                  onChange={(e) => {
                    setPair(e.target.value);
                    setRoundNumber(1);
                  }}
                >
                  {GAME_PAIRS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>

                <label className="sr-only" htmlFor="game-tf">
                  Practice timeframe
                </label>
                <select
                  id="game-tf"
                  className="fx-input w-auto"
                  value={timeframe}
                  onChange={(e) => {
                    setTimeframe(e.target.value as Timeframe);
                    setRoundNumber(1);
                  }}
                >
                  <option value="15m">15m</option>
                  <option value="1h">1h</option>
                  <option value="1d">1d</option>
                </select>

                <span className="fx-badge font-mono-num">Round #{roundNumber}</span>
                {!reveal && (
                  <span className="fx-badge fx-badge-warn">
                    {round.hidden_count} future candles hidden
                  </span>
                )}
              </div>

              <button
                type="button"
                className="fx-btn px-3 py-1.5 text-xs"
                onClick={() => setRoundNumber((n) => n + 1)}
              >
                <RefreshCw size={13} aria-hidden="true" />
                Next Round
              </button>
            </div>

            <CandlestickChart
              candles={displayedCandles}
              decimals={getDecimals(round.pair)}
              priceLines={priceLines}
              height={370}
              ariaLabel={round.pair + " chart reading practice round"}
              summaryText={
                reveal
                  ? "Revealed " + round.pair + " round: " + reveal.feedback
                  : round.prompt
              }
            />

            {/* Reveal Outcome Banner */}
            {reveal ? (
              <div
                role="status"
                aria-live="polite"
                className="fx-card-subtle flex flex-col gap-2 p-4"
                style={{
                  borderColor: reveal.is_correct ? "var(--good-border)" : "var(--bad-border)",
                  background: reveal.is_correct ? "var(--good-bg)" : "var(--bad-bg)",
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold">
                    {reveal.is_correct ? (
                      <CheckCircle2 size={18} style={{ color: "var(--good)" }} aria-hidden="true" />
                    ) : (
                      <XCircle size={18} style={{ color: "var(--bad)" }} aria-hidden="true" />
                    )}
                    <span>
                      {reveal.is_correct ? "Prediction Correct" : "Prediction Missed"} · Actual:{" "}
                      {reveal.actual_direction.toUpperCase()} ({formatPips(reveal.actual_move_pips)})
                    </span>
                  </div>
                  <span className="fx-badge font-mono-num">
                    Score {reveal.score_delta >= 0 ? "+" : ""}
                    {reveal.score_delta}
                  </span>
                </div>
                <p className="m-0 text-sm" style={{ color: "var(--text-soft)" }}>
                  {reveal.feedback}
                </p>
              </div>
            ) : (
              <p className="m-0 text-xs" style={{ color: "var(--muted)" }}>
                {round.prompt}
              </p>
            )}
          </section>

          {/* Prediction & Evidence Checklist Panel */}
          <aside aria-label="Prediction and evidence checklist" className="fx-card flex h-fit flex-col gap-4 p-4">
            <h2 className="m-0 text-sm font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
              1. Your Prediction
            </h2>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={Boolean(reveal)}
                aria-pressed={direction === "up"}
                onClick={() => setDirection("up")}
                className="fx-btn py-2.5"
                style={{
                  background: direction === "up" ? "var(--good-bg)" : "var(--bg-subtle)",
                  borderColor: direction === "up" ? "var(--good)" : "var(--line)",
                  color: direction === "up" ? "var(--good)" : "var(--text-soft)",
                }}
              >
                <ArrowUpRight size={16} aria-hidden="true" />
                Higher (UP)
              </button>
              <button
                type="button"
                disabled={Boolean(reveal)}
                aria-pressed={direction === "down"}
                onClick={() => setDirection("down")}
                className="fx-btn py-2.5"
                style={{
                  background: direction === "down" ? "var(--bad-bg)" : "var(--bg-subtle)",
                  borderColor: direction === "down" ? "var(--bad)" : "var(--line)",
                  color: direction === "down" ? "var(--bad)" : "var(--text-soft)",
                }}
              >
                <ArrowDownRight size={16} aria-hidden="true" />
                Lower (DOWN)
              </button>
            </div>

            <label className="flex flex-col gap-1 text-xs font-medium">
              Optional Target Move (pips)
              <input
                type="number"
                min={0}
                max={300}
                disabled={Boolean(reveal)}
                className="fx-input font-mono-num"
                value={targetPips}
                onChange={(e) => setTargetPips(e.target.value)}
              />
            </label>

            <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
              <legend
                className="mb-1 text-xs font-bold uppercase tracking-wider"
                style={{ color: "var(--muted)" }}
              >
                2. Evidence Checklist
              </legend>
              {round.checklist_options.map((opt) => {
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
                      onChange={() => toggleChecklist(opt.id)}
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

            {!reveal ? (
              <button type="button" onClick={() => void handleReveal()} className="fx-btn fx-btn-primary w-full py-2.5">
                <Eye size={15} aria-hidden="true" />
                Reveal Future Candles
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setRoundNumber((n) => n + 1)}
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
                Consecutive correct calls
              </div>
            </div>
            <div className="fx-card p-4">
              <div className="flex items-center gap-1.5 text-xs" style={{ color: "var(--muted)" }}>
                <Award size={14} style={{ color: "var(--good)" }} aria-hidden="true" />
                Best Streak
              </div>
              <div className="font-mono-num mt-1 text-2xl font-extrabold">{stats.best_streak}</div>
              <div className="text-xs" style={{ color: "var(--dim)" }}>
                Persisted in localStorage
              </div>
            </div>
          </div>

          {/* Checklist Breakdown */}
          <section aria-labelledby="checklist-acc-heading" className="fx-card p-5">
            <h2 id="checklist-acc-heading" className="m-0 mb-4 text-base font-bold">
              Accuracy by Evidence Checklist Cue
            </h2>
            <div className="flex flex-col gap-3">
              {stats.checklist_accuracy.map((item) => (
                <div key={item.id} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold">{item.label}</span>
                    <span className="font-mono-num" style={{ color: "var(--muted)" }}>
                      {item.accuracy_pct.toFixed(0)}% ({item.correct}/{item.attempts})
                    </span>
                  </div>
                  <div
                    className="h-2.5 w-full overflow-hidden rounded-full"
                    style={{ background: "var(--bg-subtle)" }}
                    role="progressbar"
                    aria-valuenow={Math.round(item.accuracy_pct)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={item.label + " accuracy"}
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
            </div>
          </section>

          {/* Recent History */}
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
                    <th className="px-4 py-2.5 text-right font-semibold">Move</th>
                    <th className="px-4 py-2.5 font-semibold">Result</th>
                    <th className="hidden px-4 py-2.5 font-semibold sm:table-cell">Cues Tagged</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.history.map((h) => (
                    <tr key={h.round_id} className="border-t" style={{ borderColor: "var(--line)" }}>
                      <td className="font-mono-num px-4 py-2.5 font-bold">
                        {h.pair} <span style={{ color: "var(--dim)" }}>({h.timeframe})</span>
                      </td>
                      <td className="px-4 py-2.5 uppercase">{h.prediction}</td>
                      <td className="px-4 py-2.5 uppercase">{h.actual_direction}</td>
                      <td className="font-mono-num px-4 py-2.5 text-right">
                        {formatPips(h.actual_move_pips)}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={h.is_correct ? "fx-badge fx-badge-good" : "fx-badge fx-badge-bad"}>
                          {h.is_correct ? "Hit" : "Miss"}
                        </span>
                      </td>
                      <td className="hidden px-4 py-2.5 text-xs sm:table-cell" style={{ color: "var(--muted)" }}>
                        {h.checklist_ids.join(", ") || "—"}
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
