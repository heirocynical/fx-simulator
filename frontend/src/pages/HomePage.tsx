import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  BookOpen,
  CalendarDays,
  CandlestickChart as CandleIcon,
  Globe2,
  Target,
} from "lucide-react";
import { apiClient } from "../api/client";
import type { InstrumentsResponse, LatestRatesResponse, RateQuote } from "../api/types";
import { Sparkline } from "../components/charts/Sparkline";
import { ProvenanceBar } from "../components/ui/ProvenanceBar";
import { formatRate } from "../lib/format";

const FEATURED_SYMBOLS = ["EUR", "GBP", "JPY", "CHF", "AUD", "XAU", "XAG", "XPT"];

function decimalsFor(q: RateQuote): number {
  if (q.asset_class === "metal" || q.quote === "JPY") return 2;
  return 4;
}

function ChangeBadge({ pct }: { pct?: number | null }) {
  if (pct === null || pct === undefined) {
    return (
      <span className="font-mono-num text-[11px]" style={{ color: "var(--dim)" }}>
        —
      </span>
    );
  }
  const up = pct > 0;
  const down = pct < 0;
  const glyph = up ? "▲ +" : down ? "▼ −" : "▪ ";
  const cls = up ? "fx-badge fx-badge-good" : down ? "fx-badge fx-badge-bad" : "fx-badge";
  return (
    <span className={cls + " font-mono-num"}>
      {glyph}
      {Math.abs(pct).toFixed(2)}%
    </span>
  );
}

export default function HomePage() {
  const [rates, setRates] = useState<LatestRatesResponse | null>(null);
  const [instruments, setInstruments] = useState<InstrumentsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.getLatestRates({
        base: "USD",
        symbols: FEATURED_SYMBOLS,
        include: ["change", "sparkline"],
      }),
      apiClient.getInstruments(),
    ])
      .then(([r, inst]) => {
        if (!active) return;
        setRates(r);
        setInstruments(inst);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load live market snapshot.");
      });
    return () => {
      active = false;
    };
  }, []);

  const totalInstruments = instruments?.count ?? 168;

  return (
    <div className="flex flex-col gap-6">
      {/* Editorial Swiss-Terminal Hero */}
      <section className="fx-panel overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.9fr)]">
          <div className="flex flex-col justify-between gap-5 p-6 sm:p-8">
            <div className="flex flex-col gap-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="fx-badge fx-badge-accent font-mono-num">
                  FX &amp; METALS WORKSPACE
                </span>
                <span className="fx-badge font-mono-num">
                  {totalInstruments} INSTRUMENTS · ZERO BROKER KEYS
                </span>
              </div>

              <h1
                className="m-0 font-bold tracking-tight"
                style={{ fontSize: "var(--text-hero)", lineHeight: 1.06 }}
              >
                Build skill with{" "}
                <span style={{ color: "var(--accent)" }}>measurable practice</span>.
              </h1>

              <p
                className="m-0 max-w-2xl leading-relaxed"
                style={{ fontSize: "var(--text-lede)", color: "var(--text-soft)" }}
              >
                Replay historical currency and precious-metals candles with realistic spreads, run
                Monte Carlo path simulations, and drill zero-leakage chart reading with anchored
                drawing tools and Brier calibration scoring.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Link to="/practice" className="fx-btn fx-btn-primary px-4 py-2 text-sm">
                <Target size={15} aria-hidden="true" />
                Start Practice Drill
              </Link>
              <Link to="/tester" className="fx-btn px-4 py-2 text-sm">
                <CandleIcon size={15} aria-hidden="true" />
                Strategy Tester
              </Link>
              <Link to="/rates" className="fx-btn px-4 py-2 text-sm">
                <Activity size={15} aria-hidden="true" />
                All {totalInstruments} Rates
              </Link>
              <span
                className="ml-auto hidden items-center gap-1.5 text-xs xl:inline-flex"
                style={{ color: "var(--dim)" }}
              >
                Press <kbd className="fx-kbd">⌘K</kbd> to jump anywhere
              </span>
            </div>
          </div>

          {/* Right Telemetry Column */}
          <div
            className="flex flex-col justify-between border-t p-5 sm:p-6 lg:border-t-0 lg:border-l"
            style={{ borderColor: "var(--line)", background: "var(--bg-subtle)" }}
          >
            <div className="flex items-center justify-between gap-2 pb-3">
              <span className="fx-eyebrow">Workspace Telemetry</span>
              <span className="font-mono-num text-[11px]" style={{ color: "var(--accent)" }}>
                ● {apiClient.mode === "mock" ? "FIXTURES" : "LIVE FEED"}
              </span>
            </div>

            <dl className="m-0 grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-sm)] border" style={{ borderColor: "var(--line)", background: "var(--line)" }}>
              <div className="p-3" style={{ background: "var(--panel)" }}>
                <dt className="fx-eyebrow">Coverage</dt>
                <dd className="font-mono-num m-0 mt-1 text-lg font-bold">{totalInstruments}</dd>
                <span className="text-[11px]" style={{ color: "var(--dim)" }}>World FX + Au/Ag/Pt</span>
              </div>
              <div className="p-3" style={{ background: "var(--panel)" }}>
                <dt className="fx-eyebrow">Practice Drills</dt>
                <dd className="font-mono-num m-0 mt-1 text-lg font-bold">Zero-Leak</dd>
                <span className="text-[11px]" style={{ color: "var(--dim)" }}>Dates hidden pre-reveal</span>
              </div>
              <div className="p-3" style={{ background: "var(--panel)" }}>
                <dt className="fx-eyebrow">Drawing Dock</dt>
                <dd className="font-mono-num m-0 mt-1 text-lg font-bold">6 Tools</dd>
                <span className="text-[11px]" style={{ color: "var(--dim)" }}>T · H · R · Z · F · P</span>
              </div>
              <div className="p-3" style={{ background: "var(--panel)" }}>
                <dt className="fx-eyebrow">Curriculum</dt>
                <dd className="font-mono-num m-0 mt-1 text-lg font-bold">13 Guides</dd>
                <span className="text-[11px]" style={{ color: "var(--dim)" }}>Learn + Market Drivers</span>
              </div>
            </dl>

            <div className="pt-3">
              <ProvenanceBar meta={rates} />
            </div>
          </div>
        </div>
      </section>

      {/* Live Indicative Market Tape */}
      <section aria-labelledby="tape-heading" className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 id="tape-heading" className="m-0 text-sm font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
              Indicative Market Tape
            </h2>
            <span className="text-xs" style={{ color: "var(--dim)" }}>
              · 1d change &amp; 30d trend
            </span>
          </div>
          <Link
            to="/rates"
            className="inline-flex items-center gap-1 text-xs font-semibold no-underline"
            style={{ color: "var(--accent)" }}
          >
            Open all {totalInstruments} instruments
            <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </div>

        {error && (
          <div role="alert" className="fx-panel p-4 text-xs" style={{ color: "var(--bad)" }}>
            {error}
          </div>
        )}

        <div className="fx-divider-grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
          {!rates && !error
            ? Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="flex flex-col gap-2 p-4">
                  <div className="fx-skeleton h-4 w-20" />
                  <div className="fx-skeleton h-6 w-28" />
                  <div className="fx-skeleton h-6 w-full" />
                </div>
              ))
            : (rates?.quotes ?? []).slice(0, 8).map((q) => (
                <Link
                  key={q.pair}
                  to={"/tester?pair=" + q.pair}
                  className="flex flex-col justify-between gap-2.5 p-3.5 no-underline transition-colors hover:bg-[var(--hover-row)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-num text-xs font-bold" style={{ color: "var(--text)" }}>
                      {q.pair}
                    </span>
                    <div className="flex items-center gap-1">
                      {q.sparkline_is_proxy && (
                        <span className="fx-badge fx-badge-warn px-1 py-0 text-[9px]">Proxy</span>
                      )}
                      <span className="fx-badge px-1.5 py-0 text-[10px]">
                        {q.asset_class === "metal" ? "METAL" : "FX"}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-end justify-between gap-2">
                    <div className="flex flex-col gap-1">
                      <span className="font-mono-num text-lg font-bold leading-none" style={{ color: "var(--text)" }}>
                        {formatRate(q.rate, decimalsFor(q))}
                      </span>
                      <ChangeBadge pct={q.change_pct_24h} />
                    </div>
                    {q.sparkline && q.sparkline.length >= 2 && (
                      <Sparkline
                        values={q.sparkline}
                        positive={(q.change_pct_24h ?? 0) >= 0}
                        label={q.pair + " 30-day trend"}
                      />
                    )}
                  </div>
                </Link>
              ))}
        </div>
      </section>

      {/* Hairline-Divided 4-Module Capability Grid */}
      <section aria-labelledby="modules-heading" className="flex flex-col gap-2.5">
        <h2 id="modules-heading" className="fx-eyebrow m-0">
          Core Modules
        </h2>
        <div className="fx-divider-grid grid-cols-1 md:grid-cols-2">
          {[
            {
              to: "/rates",
              icon: Activity,
              tag: "168 PAIRS",
              title: "Live Rates Board",
              body: "Indicative USD quotes across world currencies plus spot Gold, Silver, and Platinum—with 1d change, 30-day sparklines, proxy disclosures, and pinned favorites.",
            },
            {
              to: "/tester",
              icon: CandleIcon,
              tag: "REPLAY · MC · PAPER",
              title: "Strategy Tester & Monte Carlo",
              body: "Backtest SMA, EMA, RSI, and MACD rules with spread/slippage costs, inspect SIMULATED Monte Carlo percentile fans, or manage virtual paper positions.",
            },
            {
              to: "/practice",
              icon: Target,
              tag: "ZERO-LEAKAGE",
              title: "Chart-Reading Practice Game",
              body: "Dates are stripped to relative bars until reveal. Mark structure with the floating drawing dock, sketch a Predicted Path, and track Brier calibration.",
            },
            {
              to: "/learn/09-economic-calendar",
              icon: CalendarDays,
              tag: "13 GUIDES",
              title: "Learning Library & Market Drivers",
              body: "Structured FX foundations, risk management, central banks, inflation, labor releases, and an Economic Calendar guide with GFM reference tables.",
            },
          ].map(({ to, icon: Icon, tag, title, body }) => (
            <Link
              key={to}
              to={to}
              className="group flex flex-col justify-between gap-3 p-5 no-underline transition-colors hover:bg-[var(--hover-row)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] border"
                  style={{
                    borderColor: "var(--line-strong)",
                    background: "var(--bg-subtle)",
                    color: "var(--accent)",
                  }}
                >
                  <Icon size={16} aria-hidden="true" />
                </span>
                <span className="fx-eyebrow">{tag}</span>
              </div>
              <div>
                <h3
                  className="m-0 mb-1 flex items-center gap-1.5 text-base font-bold"
                  style={{ color: "var(--text)" }}
                >
                  {title}
                  <ArrowRight
                    size={14}
                    aria-hidden="true"
                    className="opacity-50 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100"
                    style={{ color: "var(--accent)" }}
                  />
                </h3>
                <p className="m-0 text-xs leading-relaxed" style={{ color: "var(--text-soft)" }}>
                  {body}
                </p>
              </div>
            </Link>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs" style={{ color: "var(--muted)" }}>
          <Link to="/learn" className="fx-btn px-3 py-1.5 text-xs">
            <BookOpen size={13} aria-hidden="true" />
            All 13 Guides
          </Link>
          <Link to="/learn?category=Market+drivers" className="fx-btn px-3 py-1.5 text-xs">
            <Globe2 size={13} aria-hidden="true" />
            Market Drivers
          </Link>
        </div>
      </section>
    </div>
  );
}
