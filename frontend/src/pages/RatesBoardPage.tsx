import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpDown, Layers, Search, Star } from "lucide-react";
import { apiClient } from "../api/client";
import type { Instrument, LatestRatesResponse, RateQuote } from "../api/types";
import { ProvenanceBar } from "../components/ui/ProvenanceBar";
import { formatRate } from "../lib/format";

const FAV_KEY = "fx-sim-favorites-v2";
const DEFAULT_FAVS = ["USDEUR", "USDGBP", "USDJPY", "XAUUSD", "XAGUSD", "XPTUSD"];

// Request a broad set of world currencies + precious metals in one live /api/rates/latest call
const BOARD_SYMBOLS = [
  "EUR", "GBP", "JPY", "CHF", "CAD", "AUD", "NZD",
  "XAU", "XAG", "XPT",
  "CNY", "HKD", "SGD", "INR", "MXN", "BRL", "ZAR",
  "SEK", "NOK", "DKK", "PLN", "TRY", "KRW", "TWD",
  "THB", "CZK", "HUF", "ILS", "AED", "SAR",
];

type FilterTab = "all" | "favorites" | "fx" | "metal";
type SortKey = "pair" | "rate" | "asset_class";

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

function decimalsFor(rate: number, assetClass: string): number {
  if (assetClass === "metal") return 2;
  if (rate >= 50) return 2;
  return 4;
}

function testerPairFor(q: RateQuote): string {
  if (q.asset_class === "metal") return q.pair;
  if (["EUR", "GBP", "AUD", "NZD"].includes(q.quote)) return q.quote + "USD";
  return q.pair;
}

export default function RatesBoardPage() {
  const [data, setData] = useState<LatestRatesResponse | null>(null);
  const [instruments, setInstruments] = useState<Instrument[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterTab>("all");
  const [sortKey, setSortKey] = useState<SortKey>("pair");
  const [sortAsc, setSortAsc] = useState(true);
  const [favorites, setFavorites] = useState<string[]>(loadFavorites);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.getLatestRates({ base: "USD", symbols: BOARD_SYMBOLS }),
      apiClient.getInstruments(),
    ])
      .then(([ratesRes, instRes]) => {
        if (!active) return;
        setData(ratesRes);
        setInstruments(instRes.instruments);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load live rates.");
      });
    return () => {
      active = false;
    };
  }, []);

  const instrumentMap = useMemo(() => {
    const map = new Map<string, Instrument>();
    for (const inst of instruments) {
      map.set(inst.pair, inst);
      map.set(inst.quote, inst);
    }
    return map;
  }, [instruments]);

  const toggleFavorite = (pair: string) => {
    setFavorites((prev) => {
      const next = prev.includes(pair) ? prev.filter((s) => s !== pair) : [...prev, pair];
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
      setSortAsc(key !== "rate");
    }
  };

  const filteredQuotes: RateQuote[] = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    const list = data.quotes.filter((item) => {
      if (filter === "favorites" && !favorites.includes(item.pair)) return false;
      if ((filter === "fx" || filter === "metal") && item.asset_class !== filter) return false;
      if (!q) return true;
      const inst = instrumentMap.get(item.pair) ?? instrumentMap.get(item.quote);
      const name = inst?.name?.toLowerCase() ?? "";
      return (
        item.pair.toLowerCase().includes(q) ||
        item.quote.toLowerCase().includes(q) ||
        item.base.toLowerCase().includes(q) ||
        name.includes(q)
      );
    });

    return [...list].sort((a, b) => {
      const dir = sortAsc ? 1 : -1;
      if (sortKey === "pair") return a.pair.localeCompare(b.pair) * dir;
      if (sortKey === "asset_class") return a.asset_class.localeCompare(b.asset_class) * dir;
      return (a.rate - b.rate) * dir;
    });
  }, [data, query, filter, favorites, sortKey, sortAsc, instrumentMap]);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="m-0 font-extrabold tracking-tight" style={{ fontSize: "var(--text-h1)" }}>
            Live Rates Board
          </h1>
          <span className="text-xs" style={{ color: "var(--muted)" }}>
            Base: USD · Showing {data?.quotes.length ?? 0} live quotes ({instruments.length || 168} supported instruments)
          </span>
        </div>
        <p className="m-0 max-w-2xl text-sm" style={{ color: "var(--text-soft)" }}>
          Indicative USD exchange rates across world currencies plus spot Gold (XAU), Silver (XAG),
          and Platinum (XPT). Star favorites to keep them pinned locally.
        </p>
        <ProvenanceBar meta={data} />
      </header>

      {/* Search & Category Filter */}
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
              className="fx-input" style={{ paddingLeft: "2.25rem" }}
            />
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Asset class filter">
            {(
              [
                { id: "all", label: "All" },
                { id: "favorites", label: "Favorites (" + String(favorites.length) + ")" },
                { id: "fx", label: "World FX" },
                { id: "metal", label: "Metals (Au/Ag/Pt)" },
              ] as const
            ).map((tab) => {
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
                    onClick={() => handleSort("pair")}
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
                    Rate
                    <ArrowUpDown size={12} aria-hidden="true" />
                  </button>
                </th>
                <th scope="col" className="hidden px-3 py-3 font-semibold sm:table-cell">
                  <button
                    type="button"
                    onClick={() => handleSort("asset_class")}
                    className="inline-flex items-center gap-1 bg-transparent p-0 text-xs font-semibold uppercase tracking-wider"
                    style={{ color: "inherit", border: "none", cursor: "pointer" }}
                  >
                    Class
                    <ArrowUpDown size={12} aria-hidden="true" />
                  </button>
                </th>
                <th scope="col" className="hidden px-3 py-3 font-semibold md:table-cell">
                  Provider &amp; Status
                </th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">
                  Action
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredQuotes.map((q) => {
                const isFav = favorites.includes(q.pair);
                const inst = instrumentMap.get(q.pair) ?? instrumentMap.get(q.quote);
                return (
                  <tr
                    key={q.pair}
                    className="border-b transition-colors hover:bg-[var(--hover-row)]"
                    style={{ borderColor: "var(--line)" }}
                  >
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => toggleFavorite(q.pair)}
                        aria-label={isFav ? "Remove " + q.pair + " from favorites" : "Add " + q.pair + " to favorites"}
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
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-num font-bold">{q.pair}</span>
                        {inst?.is_proxy && (
                          <span
                            className="fx-badge fx-badge-warn text-[10px]"
                            title={inst.proxy_note ?? "Historical OHLC uses futures proxy"}
                          >
                            <Layers size={10} aria-hidden="true" />
                            OHLC Proxy
                          </span>
                        )}
                      </div>
                      <div className="text-xs" style={{ color: "var(--muted)" }}>
                        {inst?.name ?? q.base + " / " + q.quote}
                      </div>
                    </td>
                    <td className="font-mono-num px-3 py-2.5 text-right font-semibold">
                      {formatRate(q.rate, decimalsFor(q.rate, q.asset_class))}
                    </td>
                    <td className="hidden px-3 py-2.5 sm:table-cell">
                      <span className={q.asset_class === "metal" ? "fx-badge fx-badge-warn uppercase" : "fx-badge uppercase"}>
                        {q.asset_class}
                      </span>
                    </td>
                    <td className="hidden px-3 py-2.5 text-xs md:table-cell" style={{ color: "var(--muted)" }}>
                      <div className="font-mono-num">{q.data_source}</div>
                      <div className="max-w-xs truncate text-[11px]" title={q.delay_note}>
                        {q.delayed ? "Delayed · " : ""}
                        {q.delay_note}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Link
                        to={"/tester?pair=" + testerPairFor(q)}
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
                  <td colSpan={6} className="px-4 py-8 text-center text-sm" style={{ color: "var(--muted)" }}>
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
