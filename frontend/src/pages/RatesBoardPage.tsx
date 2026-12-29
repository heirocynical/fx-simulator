import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpDown, RefreshCw, Search, Star } from "lucide-react";
import { apiClient } from "../api/client";
import type { Instrument, LatestRatesResponse, RateQuote } from "../api/types";
import { Sparkline } from "../components/charts/Sparkline";
import { ProvenanceBar } from "../components/ui/ProvenanceBar";
import { NewsRail } from "../components/news/NewsRail";
import { formatRate } from "../lib/format";

const FAV_KEY = "fx-sim-favorites-v2";
const DEFAULT_FAVS = ["EURUSD", "GBPUSD", "USDJPY", "XAUUSD", "XAGUSD", "XPTUSD"];

function loadFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAV_KEY);
    if (!raw) return DEFAULT_FAVS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as string[]) : DEFAULT_FAVS;
  } catch {
    return DEFAULT_FAVS;
  }
}

function decimalsFor(quote: RateQuote): number {
  if (quote.asset_class === "metal" || quote.quote === "JPY") return 2;
  return 4;
}

type FilterTab = "all" | "favorites" | "fx" | "metal";
type SortCol = "pair" | "rate" | "change" | "asset_class";

export default function RatesBoardPage() {
  const [rates, setRates] = useState<LatestRatesResponse | null>(null);
  const [instruments, setInstruments] = useState<Instrument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<FilterTab>("all");
  const [sortCol, setSortCol] = useState<SortCol>("pair");
  const [sortAsc, setSortAsc] = useState(true);
  const [favorites, setFavorites] = useState<string[]>(loadFavorites);
  const [showAllRows, setShowAllRows] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      apiClient.getLatestRates({
        base: "USD",
        symbols: "ALL",
        include: ["change", "sparkline"],
      }),
      apiClient.getInstruments(),
    ])
      .then(([r, inst]) => {
        if (!active) return;
        setRates(r);
        setInstruments(inst.instruments);
        setError(null);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load rates.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadTick]);

  const nameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const inst of instruments) {
      map.set(inst.pair.toUpperCase(), inst.name);
    }
    return map;
  }, [instruments]);

  const toggleFav = (pair: string) => {
    setFavorites((prev) => {
      const next = prev.includes(pair) ? prev.filter((p) => p !== pair) : [...prev, pair];
      try {
        localStorage.setItem(FAV_KEY, JSON.stringify(next));
      } catch {
        // ignore storage failure
      }
      return next;
    });
  };

  const toggleSort = (col: SortCol) => {
    if (sortCol === col) {
      setSortAsc((a) => !a);
    } else {
      setSortCol(col);
      setSortAsc(col === "pair");
    }
  };

  const filtered = useMemo(() => {
    const list = rates?.quotes ?? [];
    const q = query.trim().toLowerCase();
    return list
      .filter((item) => {
        if (tab === "favorites" && !favorites.includes(item.pair)) return false;
        if (tab === "fx" && item.asset_class !== "fx") return false;
        if (tab === "metal" && item.asset_class !== "metal") return false;
        if (!q) return true;
        const name = (nameMap.get(item.pair.toUpperCase()) ?? "").toLowerCase();
        return (
          item.pair.toLowerCase().includes(q) ||
          item.quote.toLowerCase().includes(q) ||
          name.includes(q)
        );
      })
      .sort((a, b) => {
        const dir = sortAsc ? 1 : -1;
        if (sortCol === "rate") return (a.rate - b.rate) * dir;
        if (sortCol === "change") {
          const av = a.change_pct_24h ?? -9999;
          const bv = b.change_pct_24h ?? -9999;
          return (av - bv) * dir;
        }
        if (sortCol === "asset_class") return a.asset_class.localeCompare(b.asset_class) * dir;
        return a.pair.localeCompare(b.pair) * dir;
      });
  }, [rates, query, tab, favorites, nameMap, sortCol, sortAsc]);

  const visibleRows = showAllRows || query.trim() !== "" || tab !== "all" ? filtered : filtered.slice(0, 50);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <h1 className="m-0 font-bold tracking-tight" style={{ fontSize: "var(--text-h1)" }}>
              Live Rates Board
            </h1>
            <span className="fx-badge fx-badge-accent font-mono-num">
              {rates?.quotes.length ?? instruments.length} LIVE
            </span>
          </div>
          <span className="font-mono-num text-xs" style={{ color: "var(--muted)" }}>
            Base: {rates?.base ?? "USD"} · 1d change compares last two daily closes
          </span>
        </div>
        <p className="m-0 max-w-3xl text-xs sm:text-sm" style={{ color: "var(--text-soft)" }}>
          Indicative USD exchange rates across all world currencies plus spot Gold (XAU), Silver
          (XAG), and Platinum (XPT) with 30-day daily sparklines.
        </p>
        <ProvenanceBar meta={rates} />
      </header>

      <NewsRail />

      {/* Hairline Control Strip */}
      <div className="fx-panel flex flex-col gap-2.5 p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search
            size={14}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2"
            style={{ color: "var(--dim)" }}
          />
          <label htmlFor="rates-search" className="sr-only">
            Filter currencies and metals
          </label>
          <input
            id="rates-search"
            type="search"
            className="fx-input"
            style={{ paddingLeft: "2rem" }}
            placeholder="Filter EUR, JPY, Gold, XAU, MXN..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Asset class filter">
          {(
            [
              ["all", "All (" + String(rates?.quotes.length ?? 0) + ")"],
              ["favorites", "Favorites (" + String(favorites.length) + ")"],
              ["fx", "World FX"],
              ["metal", "Metals (Au/Ag/Pt)"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className="fx-btn px-2.5 py-1 text-xs"
              style={{
                background: tab === id ? "var(--accent-soft)" : "var(--bg-subtle)",
                borderColor: tab === id ? "var(--accent)" : "var(--line)",
                color: tab === id ? "var(--accent)" : "var(--text-soft)",
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="fx-panel flex items-center justify-between gap-3 p-4 text-xs" style={{ color: "var(--bad)" }}>
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setReloadTick((t) => t + 1)}
            className="fx-btn px-2.5 py-1 text-xs"
          >
            <RefreshCw size={12} aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {/* Dense Terminal Rates Table */}
      <div className="fx-panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr style={{ background: "var(--bg-subtle)", color: "var(--muted)" }}>
                <th className="w-9 px-3 py-2.5">
                  <span className="sr-only">Favorite</span>
                </th>
                <th className="px-3 py-2.5 font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort("pair")}
                    className="fx-eyebrow inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0"
                  >
                    Instrument <ArrowUpDown size={11} aria-hidden="true" />
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort("rate")}
                    className="fx-eyebrow inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0"
                  >
                    Rate <ArrowUpDown size={11} aria-hidden="true" />
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort("change")}
                    className="fx-eyebrow inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0"
                  >
                    1d Change <ArrowUpDown size={11} aria-hidden="true" />
                  </button>
                </th>
                <th className="px-3 py-2.5 font-semibold">
                  <span className="fx-eyebrow">30d Trend</span>
                </th>
                <th className="hidden px-3 py-2.5 font-semibold md:table-cell">
                  <button
                    type="button"
                    onClick={() => toggleSort("asset_class")}
                    className="fx-eyebrow inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0"
                  >
                    Class <ArrowUpDown size={11} aria-hidden="true" />
                  </button>
                </th>
                <th className="hidden px-3 py-2.5 font-semibold lg:table-cell">
                  <span className="fx-eyebrow">Provider</span>
                </th>
                <th className="px-3 py-2.5 text-right font-semibold">
                  <span className="fx-eyebrow">Action</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {loading &&
                Array.from({ length: 8 }).map((_, idx) => (
                  <tr key={idx} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td colSpan={8} className="px-3 py-2.5">
                      <div className="fx-skeleton h-5 w-full" />
                    </td>
                  </tr>
                ))}

              {!loading && visibleRows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center" style={{ color: "var(--muted)" }}>
                    <p className="m-0 mb-2 text-sm font-medium" style={{ color: "var(--text)" }}>
                      No instruments match &ldquo;{query}&rdquo;.
                    </p>
                    <button
                      type="button"
                      className="fx-btn px-3 py-1 text-xs"
                      onClick={() => {
                        setQuery("");
                        setTab("all");
                      }}
                    >
                      Reset filters
                    </button>
                  </td>
                </tr>
              )}

              {!loading &&
                visibleRows.map((item) => {
                  const isFav = favorites.includes(item.pair);
                  const fullName = nameMap.get(item.pair.toUpperCase()) ?? item.base + " / " + item.quote;
                  const pct = item.change_pct_24h;
                  const up = (pct ?? 0) > 0;
                  const down = (pct ?? 0) < 0;
                  const glyph = up ? "▲ +" : down ? "▼ −" : "▪ ";
                  return (
                    <tr
                      key={item.pair}
                      className="border-t transition-colors hover:bg-[var(--hover-row)]"
                      style={{ borderColor: "var(--line)" }}
                    >
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          onClick={() => toggleFav(item.pair)}
                          aria-label={
                            isFav ? "Remove " + item.pair + " from favorites" : "Add " + item.pair + " to favorites"
                          }
                          aria-pressed={isFav}
                          className="cursor-pointer border-0 bg-transparent p-0.5"
                          style={{ color: isFav ? "var(--accent)" : "var(--dim)" }}
                        >
                          <Star size={14} fill={isFav ? "currentColor" : "none"} aria-hidden="true" />
                        </button>
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-mono-num font-bold" style={{ color: "var(--text)" }}>
                          {item.pair}
                        </div>
                        <div className="text-[11px]" style={{ color: "var(--dim)" }}>
                          {fullName}
                        </div>
                      </td>
                      <td className="font-mono-num px-3 py-2 text-right font-semibold" style={{ color: "var(--text)" }}>
                        {formatRate(item.rate, decimalsFor(item))}
                      </td>
                      <td className="font-mono-num px-3 py-2 text-right">
                        {pct === null || pct === undefined ? (
                          <span style={{ color: "var(--dim)" }}>—</span>
                        ) : (
                          <span
                            className={
                              up ? "fx-badge fx-badge-good" : down ? "fx-badge fx-badge-bad" : "fx-badge"
                            }
                          >
                            {glyph}
                            {Math.abs(pct).toFixed(2)}%
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {item.sparkline && item.sparkline.length >= 2 ? (
                          <div className="flex items-center gap-1.5">
                            <Sparkline
                              values={item.sparkline}
                              positive={(pct ?? 0) >= 0}
                              label={item.pair + " 30-day sparkline"}
                            />
                            {item.sparkline_is_proxy && (
                              <span
                                className="fx-badge fx-badge-warn px-1 py-0 text-[9px]"
                                title="Sparkline derived from futures proxy"
                              >
                                Proxy
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="font-mono-num text-[11px]" style={{ color: "var(--dim)" }}>
                            n/a
                          </span>
                        )}
                      </td>
                      <td className="hidden px-3 py-2 md:table-cell">
                        <span className={item.asset_class === "metal" ? "fx-badge fx-badge-warn" : "fx-badge"}>
                          {item.asset_class === "metal" ? "METAL" : "FX"}
                        </span>
                      </td>
                      <td className="hidden px-3 py-2 lg:table-cell">
                        <span className="font-mono-num text-[11px]" style={{ color: "var(--muted)" }}>
                          {item.data_source}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <Link to={"/tester?pair=" + item.pair} className="fx-btn px-2.5 py-1 text-[11px]">
                          Test
                        </Link>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>

        {!loading && filtered.length > visibleRows.length && (
          <div
            className="flex items-center justify-between border-t px-4 py-2.5 text-xs"
            style={{ borderColor: "var(--line)", background: "var(--bg-subtle)" }}
          >
            <span style={{ color: "var(--muted)" }}>
              Showing {visibleRows.length} of {filtered.length} instruments
            </span>
            <button
              type="button"
              onClick={() => setShowAllRows(true)}
              className="fx-btn px-3 py-1 text-xs"
            >
              Show all {filtered.length} instruments
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
