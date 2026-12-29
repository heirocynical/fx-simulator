import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  BookOpen,
  CalendarDays,
  CandlestickChart,
  CheckCircle2,
  Globe2,
  ShieldAlert,
  Sparkles,
  Target,
} from "lucide-react";
import { apiClient } from "../api/client";
import type { LatestRatesResponse, RateQuote } from "../api/types";
import { ProvenanceBar } from "../components/ui/ProvenanceBar";
import { formatRate } from "../lib/format";

const FEATURED_SYMBOLS = ["EUR", "GBP", "JPY", "XAU", "XAG", "XPT"];

const MODULES = [
  {
    to: "/rates",
    icon: Activity,
    title: "Live Rates Board",
    badge: "168 instruments + metals",
    description:
      "Search USD against world currencies plus spot Gold, Silver, and Platinum with persistent favorites, asset-class filters, and delay provenance.",
  },
  {
    to: "/tester",
    icon: CandlestickChart,
    title: "Strategy Tester & Monte Carlo",
    badge: "Replay + Simulated",
    description:
      "Run no-lookahead historical strategy backtests with spread & slippage costs, inspect Monte Carlo VaR/CVaR fan charts, and practice forward paper trading.",
  },
  {
    to: "/practice",
    icon: Target,
    title: "Chart-Reading Practice Game",
    badge: "Zero-leakage + Drawing tools",
    description:
      "Annotate blind charts with trendlines, zones, Fibonacci retracements, and a predicted path, commit your evidence checklist, and track calibration.",
  },
  {
    to: "/learn",
    icon: BookOpen,
    title: "Learning Library & Market Drivers",
    badge: "Structured guides",
    description:
      "Read honest guides on FX mechanics, risk of ruin, position sizing, candlestick structure, macro market drivers, and economic calendars.",
  },
];

function decimalsForQuote(q: RateQuote): number {
  if (q.asset_class === "metal") return 2;
  if (q.rate >= 50) return 2;
  return 4;
}

export default function HomePage() {
  const [rates, setRates] = useState<LatestRatesResponse | null>(null);

  useEffect(() => {
    let active = true;
    apiClient
      .getLatestRates({ base: "USD", symbols: FEATURED_SYMBOLS })
      .then((res) => {
        if (active) setRates(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const featured = (rates?.quotes ?? []).slice(0, 6);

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
            Inspect delayed market rates, replay no-lookahead strategies with realistic spreads and
            leverage, inspect Monte Carlo tail risk, and train chart reading with blind reveals and
            interactive drawing tools.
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
            View all rates &amp; 168 instruments →
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {featured.map((q) => (
            <Link
              key={q.pair}
              to={"/tester?pair=" + (q.asset_class === "metal" ? q.pair : q.quote + q.base)}
              className="fx-card flex flex-col gap-2 p-4 no-underline transition-colors hover:border-[var(--accent)]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="font-mono-num text-sm font-bold" style={{ color: "var(--text)" }}>
                  {q.pair}
                </div>
                <span className={q.asset_class === "metal" ? "fx-badge fx-badge-warn uppercase" : "fx-badge uppercase"}>
                  {q.asset_class}
                </span>
              </div>
              <div className="flex items-end justify-between gap-2 pt-1">
                <div className="font-mono-num text-2xl font-bold" style={{ color: "var(--text)" }}>
                  {formatRate(q.rate, decimalsForQuote(q))}
                </div>
                <span className="text-[11px]" style={{ color: "var(--muted)" }}>
                  via {q.data_source}
                </span>
              </div>
            </Link>
          ))}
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

      {/* Quick Macro Links */}
      <section aria-label="Macro and calendar guides" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Link
          to="/learn?category=Market+drivers"
          className="fx-card-subtle flex items-center justify-between gap-3 p-4 no-underline transition-colors hover:border-[var(--accent)]"
        >
          <div className="flex items-center gap-3">
            <Globe2 size={18} style={{ color: "var(--accent)" }} aria-hidden="true" />
            <div>
              <div className="text-sm font-bold">Market Drivers Guides</div>
              <div className="text-xs" style={{ color: "var(--muted)" }}>
                Central banks, carry, CPI, NFP, risk-on/off, and metals
              </div>
            </div>
          </div>
          <ArrowRight size={15} style={{ color: "var(--accent)" }} aria-hidden="true" />
        </Link>
        <Link
          to="/learn/09-economic-calendar"
          className="fx-card-subtle flex items-center justify-between gap-3 p-4 no-underline transition-colors hover:border-[var(--accent)]"
        >
          <div className="flex items-center gap-3">
            <CalendarDays size={18} style={{ color: "var(--accent)" }} aria-hidden="true" />
            <div>
              <div className="text-sm font-bold">How to Read an Economic Calendar</div>
              <div className="text-xs" style={{ color: "var(--muted)" }}>
                Surprise vs consensus, revisions, and volatility around releases
              </div>
            </div>
          </div>
          <ArrowRight size={15} style={{ color: "var(--accent)" }} aria-hidden="true" />
        </Link>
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
              No-Lookahead &amp; Conservative
            </h2>
            <p className="m-0 mt-1 text-xs" style={{ color: "var(--muted)" }}>
              Signals computed on bar t close fill at bar t+1 open. Stop-losses trigger before
              take-profits when both lie inside the same bar.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <ShieldAlert size={18} className="mt-0.5 shrink-0" style={{ color: "var(--warn)" }} aria-hidden="true" />
          <div>
            <h3 className="m-0 text-sm font-bold">Explicit Delay &amp; Proxy Labels</h3>
            <p className="m-0 mt-1 text-xs" style={{ color: "var(--muted)" }}>
              Every feed displays its provider, delay note, and as-of timestamp. Futures-proxy
              metals history and Monte Carlo paths are always labeled.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <Target size={18} className="mt-0.5 shrink-0" style={{ color: "var(--info)" }} aria-hidden="true" />
          <div>
            <h3 className="m-0 text-sm font-bold">Zero-Leakage Practice Drills</h3>
            <p className="m-0 mt-1 text-xs" style={{ color: "var(--muted)" }}>
              Real dates are stripped until reveal. Annotate structure, draw a predicted path, and
              measure calibration over dozens of rounds.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
