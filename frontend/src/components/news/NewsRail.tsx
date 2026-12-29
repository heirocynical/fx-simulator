import { Link } from "react-router-dom";
import { useNewsFeed } from "../../lib/useNewsFeed";
import { DemoBanner, NewsError, NewsHeadline, NewsSkeleton } from "./NewsBits";

export function NewsRail() {
  const { feed, loading, error, retry } = useNewsFeed();
  const items = (feed?.items ?? []).slice(0, 5);

  return (
    <section aria-labelledby="news-rail-heading" data-testid="news-rail" className="fx-panel overflow-hidden">
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2"
        style={{ borderColor: "var(--line)" }}
      >
        <h2 id="news-rail-heading" className="m-0 text-sm font-bold">
          Market news
        </h2>
        <Link to="/news" className="text-xs font-semibold no-underline" style={{ color: "var(--accent)" }}>
          Open news
        </Link>
      </div>
      <div className="flex flex-col gap-2 p-3">
        <DemoBanner feed={feed} />
        {!loading && !error && feed && (
          <p data-testid="news-source-label" className="m-0 text-[11px]" style={{ color: "var(--muted)" }}>
            Delayed / indicative · Source: {feed.dataSource}
          </p>
        )}
        {loading && <NewsSkeleton rows={3} />}
        {error && <NewsError message={error} onRetry={retry} />}
        {!loading && !error && items.length === 0 && (
          <p className="m-0 text-xs" style={{ color: "var(--muted)" }}>
            No headlines in the current feed.
          </p>
        )}
        {!loading &&
          !error &&
          items.map((item) => <NewsHeadline key={item.id} item={item} compact />)}
        {!loading && !error && feed?.sentimentDisclaimer && items.some((item) => item.sentimentHint) && (
          <p className="m-0 text-[11px]" style={{ color: "var(--muted)" }}>
            {feed.sentimentDisclaimer}
          </p>
        )}
      </div>
    </section>
  );
}
