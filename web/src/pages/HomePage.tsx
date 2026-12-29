import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  BookOpen,
  CandlestickChart,
  CheckCircle2,
  ShieldAlert,
  Sparkles,
  Target,
} from "lucide-react";
import { apiClient } from "../api/client";
import type { LatestRatesResponse, RateQuote } from "../api/types";
import { Sparkline } from "../components/charts/Sparkline";
import { ProvenanceBar } from "../components/ui/ProvenanceBar";
import { formatPct, formatRate } from "../lib/format";

const FEATURED_SYMBOLS = ["EURUSD", "USDJPY", "XAUUSD", "XAGUSD"];

const MODULES = [
  {
    to: "/rates",
    icon: Activity,
    title: "Live Rates Board",
    badge: "30 pairs + metals",
    description:
      "Track USD against major and emerging world currencies plus Gold, Silver, and Platinum with spreads, sparklines, and persistent favorites.",
  },
  {
    to: "/tester",
    icon: CandlestickChart,
    title: "Strategy Tester & Monte Carlo",
    badge: "Replay + Simulated",
    description:
      "Replay historical OHLC setups with spread costs, leverage, and SL/TP levels, then stress-test tail risk with Monte Carlo paths and paper trading.",
  },
  {
    to: "/practice",
    icon: Target,
    title: "Chart-Reading Practice Game",
    badge: "Hidden-future drills",
    description:
      "Hide future candles, commit to a direction and evidence checklist, reveal the outcome, and measure which cues actually improve your hit rate.",
  },
  {
    to: "/learn",
    icon: BookOpen,
    title: "Learning Library",
    badge: "Structured guides",
    description:
      "Clear, honest reference guides on pips, leverage, risk of ruin, candlestick structure, macro drivers, and disciplined trading psychology.",
  },
];

export default function HomePage() {
  const [rates, setRates] = useState<LatestRatesResponse | null>(null);

  useEffect(() => {
    let active = true;
    apiClient
      .getLatestRates("USD")
      .then((res) => {
        if (active) setRates(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const featured: RateQuote[] = rates
    ? FEATURED_SYMBOLS.map((sym) => rates.quotes.find((q) => q.symbol === sym)).filter(
        (q): q is RateQuote => Boolean(q)
      )
    : [];

  return (
    <div className="flex flex-col gap-8">
      {/* Hero */}
      <section
        aria-labelledby="hero-heading"
        className="fx-card relative overflow-hidden p-6 sm:p-8"
        style={{
          background:
            "radial-gradient(900px 360px at 90% -10%, var(--accent-soft), transparent 65%), var(--card)",
        }}
      >
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="fx-badge fx-badge-info">
              <Sparkles size={12} aria-hidden="true" />
              Educational FX &amp; Metals Simulator
            </span>
            <span className="fx-badge fx-badge-warn">No profit guarantees · Practice only</span>
          </div>

          <h1
            id="hero-heading"
            className="m-0 max-w-3xl font-extrabold tracking-tight"
            style={{ fontSize: "var(--text-hero)", lineHeight: 1.1 }}
          >
            Build skill with measurable practice.
          </h1>

          <p
            className="m-0 max-w-2xl"
            style={{ fontSize: "var(--text-lede)", color: "var(--text-soft)" }}
          >
            A transparent forex and precious-metals workbench for students and developing traders.
            Inspect delayed market rates, replay cost-aware strategies with realistic spreads and
            leverage, inspect Monte Carlo tail risk, and train chart reading with blind reveals.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link to="/tester" className="fx-btn fx-btn-primary">
              Launch Strategy Tester
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
            <Link to="/practice" className="fx-btn">
              Start Practice Drill
            </Link>
            <Link to="/rates" className="fx-btn">
              Browse Live Rates
            </Link>
          </div>

          <ProvenanceBar meta={rates} />
        </div>
      </section>

      {/* Market Snapshot Strip */}
      <section aria-labelledby="snapshot-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="snapshot-heading" className="m-0 text-lg font-bold">
            Indicative Market Snapshot
          </h2>
          <Link
            to="/rates"
            className="text-xs font-semibold no-underline hover:underline"
            style={{ color: "var(--accent)" }}
          >
            View all {rates?.quotes.length ?? 30} pairs &amp; metals →
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {featured.map((q) => {
            const pos = q.change_24h_pct >= 0;
            return (
              <Link
                key={q.symbol}
                to={"/tester?pair=" + q.symbol}
                className="fx-card flex flex-col gap-2 p-4 no-underline transition-colors hover:border-[var(--accent)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-mono-num text-sm font-bold" style={{ color: "var(--text)" }}>
                      {q.symbol}
                    </div>
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      {q.name}
                    </div>
                  </div>
                  <span className={pos ? "fx-badge fx-badge-good" : "fx-badge fx-badge-bad"}>
                    {formatPct(q.change_24h_pct)}
                  </span>
                </div>
                <div className="flex items-end justify-between gap-2 pt-1">
                  <div>
                    <div className="font-mono-num text-xl font-bold" style={{ color: "var(--text)" }}>
                      {formatRate(q.rate, q.decimals)}
                    </div>
                    <div className="font-mono-num text-[11px]" style={{ color: "var(--dim)" }}>
                      Spread {q.spread_pips.toFixed(1)} pips
                    </div>
                  </div>
                  <Sparkline
                    values={q.sparkline}
                    positive={pos}
                    label={q.symbol + " 24-hour trend sparkline"}
                  />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Four Core Modules */}
      <section aria-labelledby="modules-heading" className="flex flex-col gap-3">
        <h2 id="modules-heading" className="m-0 text-lg font-bold">
          Workbench Modules
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {MODULES.map(({ to, icon: Icon, title, badge, description }) => (
            <article key={to} className="fx-card flex flex-col justify-between gap-4 p-5">
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="flex h-9 w-9 items-center justify-center rounded-lg border"
                    style={{
                      background: "var(--accent-soft)",
                      borderColor: "var(--accent-border)",
                      color: "var(--accent)",
                    }}
                    aria-hidden="true"
                  >
                    <Icon size={18} />
                  </span>
                  <span className="fx-badge">{badge}</span>
                </div>
                <h3 className="m-0 text-base font-bold">{title}</h3>
                <p className="m-0 text-sm" style={{ color: "var(--text-soft)" }}>
                  {description}
                </p>
              </div>
              <div>
                <Link
                  to={to}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold no-underline hover:underline"
                  style={{ color: "var(--accent)" }}
                >
                  Open {title}
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Honesty & Methodology Strip */}
      <section
        aria-labelledby="honesty-heading"
        className="fx-card-subtle grid grid-cols-1 gap-4 p-5 md:grid-cols-3"
      >
        <div className="flex items-start gap-3">
          <CheckCircle2 size={18} className="mt-0.5 shrink-0" style={{ color: "var(--good)" }} aria-hidden="true" />
          <div>
            <h2 id="honesty-heading" className="m-0 text-sm font-bold">
              Cost-Aware &amp; Conservative
            </h2>
            <p className="m-0 mt-1 text-xs" style={{ color: "var(--muted)" }}>
              Replays deduct typical bid-ask spreads and check stop-losses before take-profits when
              both occur inside the same candle.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <ShieldAlert size={18} className="mt-0.5 shrink-0" style={{ color: "var(--warn)" }} aria-hidden="true" />
          <div>
            <h3 className="m-0 text-sm font-bold">Clear Provenance Labels</h3>
            <p className="m-0 mt-1 text-xs" style={{ color: "var(--muted)" }}>
              Every feed displays its data source, delay flag, and as-of timestamp. Monte Carlo and
              paper trading are always marked SIMULATED.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <Target size={18} className="mt-0.5 shrink-0" style={{ color: "var(--info)" }} aria-hidden="true" />
          <div>
            <h3 className="m-0 text-sm font-bold">Evidence-Based Practice</h3>
            <p className="m-0 mt-1 text-xs" style={{ color: "var(--muted)" }}>
              Blind chart reveals track accuracy per checklist cue so you can separate real
              structural reads from hindsight bias.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
