import { buildDemoNews } from "./newsDemo";
import type { NewsCalendarResponse, NewsFeed, NewsResponse, NewsSourcesResponse } from "./newsTypes";
import { calendarNotices, normalizeNewsEvent, normalizeNewsResponse, normalizeNewsSources } from "../lib/news";

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000/api").replace(/\/+$/, "");

export class NewsApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function getJson(path: string): Promise<{ status: number; body: unknown }> {
  const res = await fetch(API_BASE + path, { headers: { Accept: "application/json" } });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

function asResponse(body: unknown): NewsResponse {
  if (Array.isArray(body)) return { items: body as NewsResponse["items"] };
  if (body && typeof body === "object") return body as NewsResponse;
  return {};
}

async function newsEndpointAvailable(): Promise<boolean> {
  const origin = API_BASE.replace(/\/api$/, "");
  try {
    const res = await fetch(origin + "/openapi.json", { headers: { Accept: "application/json" } });
    if (!res.ok) return false;
    const spec = (await res.json()) as { paths?: Record<string, unknown> };
    return Boolean(
      spec.paths && Object.keys(spec.paths).some((path) => path === "/api/news" || path.startsWith("/api/news/"))
    );
  } catch {
    return false;
  }
}

function demoFeed(): NewsFeed {
  const feed = normalizeNewsResponse(buildDemoNews(), true);
  feed.sources = [
    {
      name: "Demo fixture",
      status: "demo",
      attribution: "Sample headlines for layout only. Not live market news.",
      url: null,
    },
  ];
  feed.attribution = "Demo data. Live sources will appear here when /api/news/sources is available.";
  feed.sentimentDisclaimer = "Heuristic tone is sample labeling only, not a forecast or trading signal.";
  feed.disclaimer = "Educational only, not financial advice.";
  feed.calendarStale = false;
  return feed;
}

/**
 * Loads GET /api/news, GET /api/news/calendar and GET /api/news/sources when the backend exposes them.
 * If /api/news is absent, the UI uses clearly marked demo data.
 */
export async function loadNewsFeed(includeRoutine = false): Promise<NewsFeed> {
  if (!(await newsEndpointAvailable())) return demoFeed();

  const news = await getJson("/news?limit=200&include_routine=" + String(includeRoutine));
  if (news.status === 404) return demoFeed();
  if (news.status < 200 || news.status >= 300) {
    throw new NewsApiError("News feed returned HTTP " + String(news.status), news.status);
  }

  const newsBody = asResponse(news.body);
  const feed = normalizeNewsResponse(newsBody, false);
  if (!includeRoutine) feed.items = feed.items.filter((item) => !item.isRoutine);

  const [calendarResult, sourcesResult] = await Promise.allSettled([
    getJson("/news/calendar?range=both"),
    getJson("/news/sources"),
  ]);
  let calendarProviders: NonNullable<NewsCalendarResponse["providers"]> = [];

  try {
    if (calendarResult.status === "rejected") throw calendarResult.reason;
    const calendar = calendarResult.value;
    if (calendar.status >= 200 && calendar.status < 300) {
      const body = calendar.body;
      const payload = (Array.isArray(body) ? { events: body } : body ?? {}) as NewsCalendarResponse;
      const raw = payload.events ?? payload.upcoming_events ?? payload.calendar ?? payload.items ?? [];
      const stale = Boolean(payload.stale);
      feed.calendarStale = stale;
      feed.calendarNotices = calendarNotices(payload);
      feed.calendarSource = payload.data_source ?? undefined;
      calendarProviders = payload.providers ?? [];
      feed.events = raw
        .map((item, index) => normalizeNewsEvent(item, index))
        .filter((item): item is NonNullable<typeof item> => item !== null)
        .map((item) => ({ ...item, stale }));
      if (!feed.disclaimer && payload.disclaimer) feed.disclaimer = payload.disclaimer;
    } else {
      feed.calendarNotices = ["The economic calendar could not be loaded. Headlines are still available."];
    }
  } catch {
    feed.calendarNotices = ["The economic calendar could not be loaded. Headlines are still available."];
  }

  try {
    if (sourcesResult.status === "rejected") throw sourcesResult.reason;
    const sources = sourcesResult.value;
    if (sources.status >= 200 && sources.status < 300) {
      const normalized = normalizeNewsSources(
        (sources.body ?? null) as NewsSourcesResponse | null
      );
      const statuses = new Map<string, { status?: string | null; note?: string | null }>();
      for (const p of [...(newsBody.providers ?? []), ...calendarProviders]) {
        if (p.provider) statuses.set(p.provider, p);
      }
      feed.sources = normalized.sources.map((src) => {
        const current = src.provider ? statuses.get(src.provider) : undefined;
        if (!current || src.status === "disabled") return src;
        return {
          ...src,
          status: current.status || src.status,
          note: (current.note ?? "").trim(),
        };
      });
      feed.attribution = normalized.attribution;
    }
  } catch {
    // Sources footer is optional.
  }

  return feed;
}
