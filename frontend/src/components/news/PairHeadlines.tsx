import { Link } from "react-router-dom";
import { filterNewsForPair, relatedToLabel } from "../../lib/news";
import { useNewsFeed } from "../../lib/useNewsFeed";
import { DemoBanner, NewsError, NewsHeadline, NewsSkeleton } from "./NewsBits";

export function PairHeadlines({ pair }: { pair: string }) {
  const { feed, loading, error, retry } = useNewsFeed();
  const items = filterNewsForPair(feed?.items ?? [], pair).slice(0, 4);

  return (
    <section
      aria-labelledby="pair-news-heading"
      data-testid="pair-headlines"
      className="fx-panel overflow-hidden"
    >
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2"
        style={{ borderColor: "var(--line)" }}
      >
        <h2 id="pair-news-heading" className="m-0 text-sm font-bold">
          Headlines for <span className="font-mono-num">{pair}</span>
          <span className="ml-1 text-xs font-normal" style={{ color: "var(--muted)" }}>
            {relatedToLabel(pair)}
          </span>
        </h2>
        <Link
          to={"/news?instrument=" + encodeURIComponent(pair)}
          className="text-xs font-semibold no-underline"
          style={{ color: "var(--accent)" }}
        >
          Filter news
        </Link>
      </div>
      <div className="flex flex-col gap-2 p-3">
        <DemoBanner feed={feed} />
        {!loading && !error && feed && (
          <p data-testid="news-source-label" className="m-0 text-[11px]" style={{ color: "var(--muted)" }}>
            Delayed / indicative · Source: {feed.dataSource}
          </p>
        )}
        {loading && <NewsSkeleton rows={2} />}
        {error && <NewsError message={error} onRetry={retry} />}
        {!loading && !error && items.length === 0 && (
          <p className="m-0 text-xs" style={{ color: "var(--muted)" }}>
            No headlines tagged for {pair} in this feed.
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
