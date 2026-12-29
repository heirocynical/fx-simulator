import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpDown, Search, Star } from "lucide-react";
import { apiClient } from "../api/client";
import type { AssetClass, LatestRatesResponse, RateQuote } from "../api/types";
import { Sparkline } from "../components/charts/Sparkline";
import { ProvenanceBar } from "../components/ui/ProvenanceBar";
import { formatPct, formatRate } from "../lib/format";

const FAV_KEY = "fx-sim-favorites-v1";
const DEFAULT_FAVS = ["EURUSD", "USDJPY", "XAUUSD", "XAGUSD"];

type FilterTab = "all" | "favorites" | AssetClass;
type SortKey = "symbol" | "rate" | "change_24h_pct" | "spread_pips";

function loadFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAV_KEY);
    if (!raw) return DEFAULT_FAVS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : DEFAULT_FAVS;
  } catch {
    return DEFAULT_FAVS;
  }
}

const FILTER_TABS: Array<{ id: FilterTab; label: string }> = [
  { id: "all", label: "All" },
  { id: "favorites", label: "Favorites" },
  { id: "major", label: "G10 Majors" },
  { id: "metal", label: "Metals (Au/Ag/Pt)" },
  { id: "cross", label: "Crosses" },
  { id: "em", label: "Emerging Markets" },
];

export default function RatesBoardPage() {
  const [data, setData] = useState<LatestRatesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterTab>("all");
  const [sortKey, setSortKey] = useState<SortKey>("symbol");
  const [sortAsc, setSortAsc] = useState(true);
  const [favorites, setFavorites] = useState<string[]>(loadFavorites);

  useEffect(() => {
    let active = true;
    apiClient
      .getLatestRates("USD")
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load rates.");
      });
    return () => {
      active = false;
    };
  }, []);

  const toggleFavorite = (symbol: string) => {
    setFavorites((prev) => {
      const next = prev.includes(symbol) ? prev.filter((s) => s !== symbol) : [...prev, symbol];
      try {
        localStorage.setItem(FAV_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((v) => !v);
    } else {
      setSortKey(key);
      setSortAsc(key === "symbol");
    }
  };

  const filteredQuotes: RateQuote[] = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    const list = data.quotes.filter((item) => {
      if (filter === "favorites" && !favorites.includes(item.symbol)) return false;
      if (filter !== "all" && filter !== "favorites" && item.asset_class !== filter) return false;
      if (!q) return true;
      return (
        item.symbol.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.quote.toLowerCase().includes(q) ||
        item.base.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      const dir = sortAsc ? 1 : -1;
      if (sortKey === "symbol") return a.symbol.localeCompare(b.symbol) * dir;
      return (a[sortKey] - b[sortKey]) * dir;
    });
  }, [data, query, filter, favorites, sortKey, sortAsc]);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="m-0 font-extrabold tracking-tight" style={{ fontSize: "var(--text-h1)" }}>
            Live Rates Board
          </h1>
          <span className="text-xs" style={{ color: "var(--muted)" }}>
            Base: USD · {data?.quotes.length ?? 0} instruments including Gold, Silver &amp; Platinum
          </span>
        </div>
        <p className="m-0 max-w-2xl text-sm" style={{ color: "var(--text-soft)" }}>
          Search world currencies and spot precious metals, star favorites for quick access, and
          launch any instrument directly into the Strategy Tester.
        </p>
        <ProvenanceBar meta={data} />
      </header>

      {/* Search & Category Filter Card */}
      <section aria-label="Filter rates" className="fx-card p-4">
        <div className="fx-card-toolbar">
          <div className="relative min-w-0 flex-1 sm:max-w-sm">
            <Search
              size={15}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
              style={{ color: "var(--muted)" }}
            />
            <label htmlFor="rates-search" className="sr-only">
              Search currency pair or metal
            </label>
            <input
              id="rates-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search EUR, JPY, Gold, XAU, MXN..."
              className="fx-input pl-9"
            />
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Asset class filter">
            {FILTER_TABS.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  aria-pressed={active}
                  className="fx-btn px-2.5 py-1 text-xs"
                  style={{
                    background: active ? "var(--accent-soft)" : "var(--bg-subtle)",
                    borderColor: active ? "var(--accent)" : "var(--line)",
                    color: active ? "var(--accent)" : "var(--text-soft)",
                  }}
                >
                  {tab.label}
                  {tab.id === "favorites" ? " (" + favorites.length + ")" : ""}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {error && (
        <div role="alert" className="fx-card p-4 text-sm" style={{ borderColor: "var(--bad-border)", color: "var(--bad)" }}>
          {error}
        </div>
      )}

      {/* Rates Table */}
      <section aria-label="Currency and metals rates table" className="fx-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr
                className="border-b text-xs uppercase tracking-wider"
                style={{ borderColor: "var(--line)", color: "var(--muted)", background: "var(--bg-subtle)" }}
              >
                <th scope="col" className="px-3 py-3 font-semibold">
                  <span className="sr-only">Favorite</span>
                </th>
                <th scope="col" className="px-3 py-3 font-semibold">
                  <button
                    type="button"
                    onClick={() => handleSort("symbol")}
                    className="inline-flex items-center gap-1 bg-transparent p-0 text-xs font-semibold uppercase tracking-wider"
                    style={{ color: "inherit", border: "none", cursor: "pointer" }}
                  >
                    Instrument
                    <ArrowUpDown size={12} aria-hidden="true" />
                  </button>
                </th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">
                  <button
                    type="button"
                    onClick={() => handleSort("rate")}
                    className="inline-flex items-center gap-1 bg-transparent p-0 text-xs font-semibold uppercase tracking-wider"
                    style={{ color: "inherit", border: "none", cursor: "pointer" }}
                  >
                    Mid Rate
                    <ArrowUpDown size={12} aria-hidden="true" />
                  </button>
                </th>
                <th scope="col" className="hidden px-3 py-3 text-right font-semibold md:table-cell">
                  Bid / Ask
                </th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">
                  <button
                    type="button"
                    onClick={() => handleSort("change_24h_pct")}
                    className="inline-flex items-center gap-1 bg-transparent p-0 text-xs font-semibold uppercase tracking-wider"
                    style={{ color: "inherit", border: "none", cursor: "pointer" }}
                  >
                    24h Change
                    <ArrowUpDown size={12} aria-hidden="true" />
                  </button>
                </th>
                <th scope="col" className="hidden px-3 py-3 text-right font-semibold sm:table-cell">
                  <button
                    type="button"
                    onClick={() => handleSort("spread_pips")}
                    className="inline-flex items-center gap-1 bg-transparent p-0 text-xs font-semibold uppercase tracking-wider"
                    style={{ color: "inherit", border: "none", cursor: "pointer" }}
                  >
                    Spread
                    <ArrowUpDown size={12} aria-hidden="true" />
                  </button>
                </th>
                <th scope="col" className="hidden px-3 py-3 font-semibold lg:table-cell">
                  24h Trend
                </th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">
                  Action
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredQuotes.map((q) => {
                const isFav = favorites.includes(q.symbol);
                const pos = q.change_24h_pct >= 0;
                return (
                  <tr
                    key={q.symbol}
                    className="border-b transition-colors hover:bg-[var(--hover-row)]"
                    style={{ borderColor: "var(--line)" }}
                  >
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => toggleFavorite(q.symbol)}
                        aria-label={isFav ? "Remove " + q.symbol + " from favorites" : "Add " + q.symbol + " to favorites"}
                        aria-pressed={isFav}
                        className="rounded p-1"
                        style={{
                          background: "transparent",
                          border: "none",
                          cursor: "pointer",
                          color: isFav ? "var(--warn)" : "var(--dim)",
                        }}
                      >
                        <Star size={15} fill={isFav ? "currentColor" : "none"} aria-hidden="true" />
                      </button>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num font-bold">{q.symbol}</span>
                        <span className="fx-badge hidden text-[10px] uppercase sm:inline-flex">
                          {q.asset_class}
                        </span>
                      </div>
                      <div className="text-xs" style={{ color: "var(--muted)" }}>
                        {q.name}
                      </div>
                    </td>
                    <td className="font-mono-num px-3 py-2.5 text-right font-semibold">
                      {formatRate(q.rate, q.decimals)}
                    </td>
                    <td
                      className="font-mono-num hidden px-3 py-2.5 text-right text-xs md:table-cell"
                      style={{ color: "var(--muted)" }}
                    >
                      {formatRate(q.bid, q.decimals)} / {formatRate(q.ask, q.decimals)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <span className={pos ? "fx-badge fx-badge-good font-mono-num" : "fx-badge fx-badge-bad font-mono-num"}>
                        {formatPct(q.change_24h_pct)}
                      </span>
                    </td>
                    <td
                      className="font-mono-num hidden px-3 py-2.5 text-right text-xs sm:table-cell"
                      style={{ color: "var(--muted)" }}
                    >
                      {q.spread_pips.toFixed(1)} pips
                    </td>
                    <td className="hidden px-3 py-2.5 lg:table-cell">
                      <Sparkline
                        values={q.sparkline}
                        positive={pos}
                        label={q.symbol + " 24-hour sparkline"}
                      />
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Link
                        to={"/tester?pair=" + q.symbol}
                        className="fx-btn px-2.5 py-1 text-xs"
                      >
                        Test
                      </Link>
                    </td>
                  </tr>
                );
              })}

              {filteredQuotes.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-sm" style={{ color: "var(--muted)" }}>
                    No instruments match your current filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
