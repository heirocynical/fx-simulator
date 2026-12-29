import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import {
  DemoBanner,
  EventsStrip,
  NewsEmpty,
  NewsError,
  NewsHeadline,
  NewsProvenance,
  NewsSkeleton,
} from "../components/news/NewsBits";
import { categoryLabel, filterNewsItems, normalizeSymbol, parseNewsFilters, relatedToLabel } from "../lib/news";
import { useNewsFeed } from "../lib/useNewsFeed";

const INSTRUMENT_CHOICES = ["EUR", "USD", "GBP", "JPY", "CHF", "AUD", "CAD", "XAU", "XAG", "XPT"];
const IMPACT_CHOICES = [
  ["", "All impact"],
  ["high", "High"],
  ["medium", "Medium"],
  ["low", "Low"],
] as const;

export default function NewsPage() {
  const [params, setParams] = useSearchParams();
  const filters = parseNewsFilters(params);
  const { feed, loading, error, retry } = useNewsFeed(filters.includeRoutine === true);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const item of feed?.items ?? []) set.add(item.category);
    return [...set].sort();
  }, [feed]);

  const sources = useMemo(() => {
    const set = new Set<string>();
    for (const item of feed?.items ?? []) set.add(item.source);
    return [...set].sort();
  }, [feed]);

  const visible = useMemo(
    () => filterNewsItems(feed?.items ?? [], filters),
    [feed, filters]
  );

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (!value) next.delete(key);
      else next.set(key, value);
    }
    setParams(next, { replace: true });
  };

  const toggleInstrument = (sym: string) => {
    const normalized = normalizeSymbol(sym);
    const next = filters.instruments.includes(normalized)
      ? filters.instruments.filter((s) => s !== normalized)
      : [...filters.instruments, normalized];
    update({ instrument: next.length ? next.join(",") : null });
  };

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="m-0 font-bold tracking-tight" style={{ fontSize: "var(--text-h1)" }}>
            Market News
          </h1>
          <span className="font-mono-num text-xs" style={{ color: "var(--muted)" }}>
            {visible.length} shown
          </span>
        </div>
        <p className="m-0 max-w-3xl text-sm" style={{ color: "var(--text-soft)" }}>
          Headlines that can move FX and precious metals, with affected currencies, category, and impact.
          Educational context only — not a trading signal.
        </p>
        {feed && <NewsProvenance feed={feed} />}
        <DemoBanner feed={feed} />
      </header>

      <div className="fx-panel flex flex-col gap-3 p-3">
        <div>
          <div className="fx-eyebrow mb-1.5" id="news-instrument-label">
            Instruments
          </div>
          <p className="m-0 mb-1.5 text-[11px]" style={{ color: "var(--muted)" }}>
            A pair filter matches either currency
            {filters.instruments.length > 0
              ? ". " + filters.instruments.map((sym) => relatedToLabel(sym)).filter(Boolean).join(" · ")
              : ", for example Related to USD or XAU."}
          </p>
          <div className="flex flex-wrap gap-1" role="group" aria-labelledby="news-instrument-label">
            {INSTRUMENT_CHOICES.map((sym) => {
              const active = filters.instruments.includes(sym);
              return (
                <button
                  key={sym}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleInstrument(sym)}
                  className="fx-btn font-mono-num px-2 py-1 text-xs"
                  style={{
                    background: active ? "var(--accent-soft)" : "var(--bg-subtle)",
                    borderColor: active ? "var(--accent)" : "var(--line)",
                    color: active ? "var(--accent)" : "var(--text-soft)",
                  }}
                >
                  {sym}
                </button>
              );
            })}
          </div>
        </div>

        <label className="flex flex-col gap-1 text-xs font-medium">
          Search headlines
          <input
            type="search"
            className="fx-input"
            value={filters.q}
            placeholder="Search title, summary, or currency"
            onChange={(e) => update({ q: e.target.value || null })}
          />
        </label>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-xs font-medium">
            Category
            <select
              className="fx-input"
              value={filters.category}
              onChange={(e) => update({ category: e.target.value || null })}
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {categoryLabel(c)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium">
            Impact
            <select
              className="fx-input"
              value={filters.impact}
              onChange={(e) => update({ impact: e.target.value || null })}
            >
              {IMPACT_CHOICES.map(([value, label]) => (
                <option key={value || "all"} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium">
            Source
            <select
              className="fx-input"
              value={filters.source}
              onChange={(e) => update({ source: e.target.value || null })}
            >
              <option value="">All sources</option>
              {sources.map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="flex w-fit cursor-pointer items-center gap-2 text-xs">
          <input
            type="checkbox"
            role="switch"
            aria-checked={filters.includeRoutine === true}
            checked={filters.includeRoutine === true}
            onChange={(e) => update({ include_routine: e.target.checked ? "true" : null })}
            className="h-4 w-4"
            style={{ accentColor: "var(--accent)" }}
          />
          Show routine posts
          <span className="font-normal" style={{ color: "var(--muted)" }}>(central-bank notices and schedules)</span>
        </label>
      </div>

      {loading && <NewsSkeleton rows={5} />}
      {error && <NewsError message={error} onRetry={retry} />}

      {!loading && !error && feed && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section aria-labelledby="news-list-heading" className="flex flex-col gap-2">
            <h2 id="news-list-heading" className="sr-only">
              Headlines
            </h2>
            {visible.length === 0 ? (
              <NewsEmpty message="No headlines match these filters." />
            ) : (
              visible.map((item) => <NewsHeadline key={item.id} item={item} />)
            )}
            {feed.sentimentDisclaimer && (
              <p className="m-0 text-[11px]" style={{ color: "var(--muted)" }}>
                {feed.sentimentDisclaimer}
              </p>
            )}
          </section>
          <EventsStrip
            events={feed.events}
            stale={feed.calendarStale}
            notices={feed.calendarNotices}
            source={feed.calendarSource}
          />
        </div>
      )}

      {!loading && !error && feed && (
        <footer data-testid="news-sources" className="fx-panel px-3.5 py-3 text-xs" style={{ color: "var(--muted)" }}>
          <div className="fx-eyebrow mb-1.5">Sources &amp; attribution</div>
          {feed.attribution && <p className="m-0 mb-1.5">{feed.attribution}</p>}
          {feed.sources.length === 0 ? (
            <p className="m-0">No source attribution was returned.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {feed.sources.map((src) => (
                <li key={src.name}>
                  <strong style={{ color: "var(--text)" }}>{src.name}</strong>
                  {" · "}
                  <span className={src.status === "error" || src.status === "stale" || src.status === "timeout" ? "fx-badge fx-badge-warn" : undefined}>
                    {src.status === "error" || src.status === "stale" || src.status === "timeout"
                      ? src.status + " provider"
                      : src.status}
                  </span>
                  {src.attribution ? " · " + src.attribution : ""}
                  {src.note ? " · " + src.note : ""}
                </li>
              ))}
            </ul>
          )}
          <p className="m-0 mt-2">Links open the original articles only. Full article text is not shown here.</p>
          {feed.disclaimer && <p className="m-0 mt-1">{feed.disclaimer}</p>}
        </footer>
      )}
    </div>
  );
}
