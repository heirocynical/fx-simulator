import { ExternalLink, RefreshCw } from "lucide-react";
import type { NewsFeed, NormalizedNewsEvent, NormalizedNewsItem } from "../../api/newsTypes";
import {
  categoryLabel,
  formatAbsoluteTime,
  formatRelativeTime,
  impactGlyph,
  impactLabel,
} from "../../lib/news";

export function ImpactBadge({ impact }: { impact: NormalizedNewsItem["impact"] | "holiday" }) {
  if (impact === "holiday") {
    return (
      <span className="fx-badge font-mono-num">
        <span aria-hidden="true">○</span>
        Holiday
      </span>
    );
  }
  const cls =
    impact === "high" ? "fx-badge fx-badge-warn" : impact === "low" ? "fx-badge" : "fx-badge fx-badge-info";
  return (
    <span className={cls + " font-mono-num"}>
      <span aria-hidden="true">{impactGlyph(impact)}</span>
      {impactLabel(impact)}
    </span>
  );
}

export function RelativeTime({ iso }: { iso: string | null }) {
  const absolute = formatAbsoluteTime(iso);
  return (
    <time dateTime={iso ?? undefined} title={absolute} className="font-mono-num">
      {formatRelativeTime(iso)}
    </time>
  );
}

export function DemoBanner({ feed }: { feed: NewsFeed | null }) {
  if (!feed?.demo) return null;
  return (
    <div
      role="status"
      data-testid="news-demo-banner"
      className="fx-card-subtle px-3 py-2 text-xs"
      style={{ borderColor: "var(--warn-border)", background: "var(--warn-bg)", color: "var(--text-soft)" }}
    >
      <strong style={{ color: "var(--warn)" }}>DEMO</strong> — the live <span className="font-mono-num">/api/news</span>{" "}
      feed is not available yet. These headlines and events are sample data, not live market news.
    </div>
  );
}

export function NewsProvenance({ feed }: { feed: NewsFeed }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs" aria-label="News provenance">
      {feed.demo && <span className="fx-badge fx-badge-warn">DEMO</span>}
      <span className="fx-badge fx-badge-warn">Delayed / indicative</span>
      <span className="fx-badge">Source: {feed.dataSource}</span>
      {feed.asOf && (
        <span className="fx-badge font-mono-num">As of {formatAbsoluteTime(feed.asOf)}</span>
      )}
      {feed.delayNote && (
        <span className="w-full text-[11px]" style={{ color: "var(--muted)" }}>
          {feed.delayNote}
        </span>
      )}
    </div>
  );
}

export function NewsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-2" role="status" aria-live="polite" aria-label="Loading news">
      <p className="m-0 text-xs" style={{ color: "var(--muted)" }}>
        Loading headlines from news providers…
      </p>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="fx-panel flex flex-col gap-2 p-3">
          <div className="fx-skeleton h-3 w-24" />
          <div className="fx-skeleton h-4 w-4/5" />
          <div className="fx-skeleton h-3 w-2/5" />
        </div>
      ))}
    </div>
  );
}

export function NewsError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="fx-panel flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
      <span style={{ color: "var(--bad)" }}>{message}</span>
      <button type="button" className="fx-btn px-3 py-1.5 text-xs" onClick={onRetry}>
        <RefreshCw size={13} aria-hidden="true" />
        Retry
      </button>
    </div>
  );
}

export function NewsEmpty({ message }: { message: string }) {
  return (
    <div className="fx-panel px-4 py-8 text-center text-sm" style={{ color: "var(--muted)" }}>
      {message}
    </div>
  );
}

export function NewsHeadline({ item, compact = false }: { item: NormalizedNewsItem; compact?: boolean }) {
  return (
    <article className={compact ? "flex flex-col gap-1 py-2" : "fx-panel flex flex-col gap-2 p-3.5"}>
      <div className="flex flex-wrap items-center gap-1.5">
        <ImpactBadge impact={item.impact} />
        <span className="fx-badge">{categoryLabel(item.category)}</span>
        {item.isRoutine && <span className="fx-badge">Routine</span>}
        <RelativeTime iso={item.publishedAt} />
      </div>
      <h3 className="m-0 text-sm font-semibold leading-snug" style={{ color: "var(--text)" }}>
        {item.url ? (
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-start gap-1 no-underline hover:underline"
            style={{ color: "var(--text)" }}
          >
            {item.title}
            <ExternalLink size={12} aria-hidden="true" className="mt-0.5 shrink-0" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : (
          item.title
        )}
      </h3>
      {!compact && item.summary && (
        <p className="m-0 text-xs leading-relaxed" style={{ color: "var(--text-soft)" }}>
          {item.summary}
        </p>
      )}
      {!compact && item.impactReason?.trim() && (
        <p className="m-0 text-[11px] leading-relaxed" style={{ color: "var(--muted)" }} title={item.impactReason}>
          Why it matters: {item.impactReason}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]" style={{ color: "var(--muted)" }}>
        <span>Source: {item.source}</span>
        {item.sentimentHint && (
          <span className="fx-badge" title="Heuristic tone, not a forecast or trading signal">
            Heuristic tone: {item.sentimentHint}
          </span>
        )}
        {item.affected.map((sym) => (
          <span key={sym} className="fx-badge font-mono-num px-1.5 py-0">
            {sym}
          </span>
        ))}
      </div>
    </article>
  );
}

export function EventsStrip({
  events,
  stale = false,
  notices = [],
  source,
}: {
  events: NormalizedNewsEvent[];
  stale?: boolean;
  notices?: string[];
  source?: string;
}) {
  const now = Date.now();
  const upcoming = events
    .filter((e) => e.impact === "high")
    .filter((e) => {
      const t = Date.parse(e.scheduledAt ?? "");
      return !Number.isFinite(t) || t >= now - 60_000;
    })
    .slice()
    .sort((a, b) => Date.parse(a.scheduledAt ?? "") - Date.parse(b.scheduledAt ?? ""));

  return (
    <section aria-labelledby="events-heading" data-testid="news-events" className="fx-panel overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b px-3.5 py-2" style={{ borderColor: "var(--line)" }}>
        <h2 id="events-heading" className="m-0 text-sm font-bold">
          Upcoming high-impact events
        </h2>
        <span className="flex items-center gap-1.5">
          {stale && <span className="fx-badge fx-badge-warn">Stale calendar</span>}
          <span className="fx-eyebrow">Calendar</span>
        </span>
      </div>
      {(source || notices.length > 0) && (
        <div className="flex flex-col gap-1 px-3.5 pt-2.5 text-[11px] leading-relaxed" style={{ color: "var(--muted)" }}>
          {source && <p className="m-0">Source: {source} · This week and next week · Delayed / indicative</p>}
          {notices.map((notice) => (
            <p key={notice} data-testid="calendar-notice" className="m-0" style={{ color: "var(--text-soft)" }}>
              {notice}
            </p>
          ))}
        </div>
      )}
      {upcoming.length === 0 ? (
        <p className="m-0 px-3.5 py-4 text-xs" style={{ color: "var(--muted)" }}>
          No upcoming high-impact events in this feed.
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col divide-y p-0" style={{ borderColor: "var(--line)" }}>
          {upcoming.map((event) => (
            <li key={event.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="text-sm font-medium" style={{ color: "var(--text)" }}>
                  {event.title}
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {event.affected.map((sym) => (
                    <span key={sym} className="fx-badge font-mono-num">
                      {sym}
                    </span>
                  ))}
                  {event.stale && <span className="fx-badge fx-badge-warn">Stale</span>}
                </div>
                <div className="mt-1 text-[11px] font-mono-num" style={{ color: "var(--muted)" }}>
                  Forecast: {event.forecast ?? "—"} · Previous: {event.previous ?? "—"}
                  {event.actual ? " · Actual: " + event.actual : ""}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <ImpactBadge impact={event.impact} />
                <RelativeTime iso={event.scheduledAt} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
