import type {
  NewsCalendarResponse,
  NewsEvent,
  NewsFeed,
  NewsImpact,
  NewsItem,
  NewsResponse,
  NewsSourceInfo,
  NewsSourcesResponse,
  NormalizedNewsEvent,
  NormalizedNewsItem,
  NormalizedNewsSource,
} from "../api/newsTypes";

const METAL_ALIASES: Record<string, string> = {
  GOLD: "XAU",
  XAU: "XAU",
  SILVER: "XAG",
  XAG: "XAG",
  PLATINUM: "XPT",
  XPT: "XPT",
};

export function normalizeImpact(value: string | null | undefined): NewsImpact {
  const v = (value ?? "").trim().toLowerCase();
  if (v === "high" || v === "3" || v === "h") return "high";
  if (v === "low" || v === "1" || v === "l") return "low";
  return "medium";
}

export function normalizeSymbol(value: string): string {
  const raw = value.trim().toUpperCase().replace(/[^A-Z]/g, "");
  if (METAL_ALIASES[raw]) return METAL_ALIASES[raw];
  if (raw.length === 6) return raw;
  return raw;
}

function collectAffected(item: {
  currencies?: string[] | null;
  metals?: string[] | null;
  affected?: string[] | null;
  affected_currencies?: string[] | null;
  instruments?: string[] | null;
  pairs?: string[] | null;
}): string[] {
  const raw = [
    ...(item.currencies ?? []),
    ...(item.metals ?? []),
    ...(item.affected ?? []),
    ...(item.affected_currencies ?? []),
    ...(item.instruments ?? []),
    ...(item.pairs ?? []),
  ];
  const out: string[] = [];
  for (const value of raw) {
    if (!value) continue;
    const sym = normalizeSymbol(value);
    if (sym && !out.includes(sym)) out.push(sym);
  }
  return out;
}


function sentimentLabel(value: NewsItem["sentiment_hint"]): string {
  if (!value) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "object") return (value.label ?? "").trim();
  return "";
}

export function categoryLabel(category: string): string {
  const cleaned = category.replace(/_/g, " ").trim();
  if (!cleaned) return "Other";
  return cleaned.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function relatedToLabel(pairOrCode: string): string {
  const sym = normalizeSymbol(pairOrCode);
  if (sym.length === 6) return "Related to " + sym.slice(0, 3) + " or " + sym.slice(3);
  return sym ? "Related to " + sym : "";
}

function safeUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "http:" || url.protocol === "https:") return url.toString();
  } catch {
    return null;
  }
  return null;
}

export function normalizeNewsItem(item: NewsItem, index: number): NormalizedNewsItem | null {
  const title = (item.title ?? item.headline ?? "").trim();
  if (!title) return null;
  return {
    id: String(item.id ?? "news-" + String(index) + "-" + title.slice(0, 24)),
    title,
    summary: (item.summary ?? "").trim(),
    url: safeUrl(item.url ?? item.link),
    source: (item.source ?? item.source_name ?? "Unknown source").trim() || "Unknown source",
    provider: (item.provider ?? "").trim(),
    publishedAt: item.published_at ?? item.published ?? item.timestamp ?? null,
    category: (item.category ?? "other").trim() || "other",
    impact: normalizeImpact(item.impact ?? item.impact_level),
    impactReason: (item.impact_reason ?? "").trim(),
    isRoutine: item.is_routine === true,
    sentimentHint: sentimentLabel(item.sentiment_hint),
    affected: collectAffected(item),
  };
}

export function normalizeNewsEvent(item: NewsEvent, index: number): NormalizedNewsEvent | null {
  const title = (item.title ?? item.name ?? item.event ?? "").trim();
  if (!title) return null;
  return {
    id: String(item.id ?? "event-" + String(index) + "-" + title.slice(0, 24)),
    title,
    scheduledAt: item.time_utc ?? item.scheduled_at ?? item.time_iso ?? item.datetime ?? item.time ?? null,
    impact:
      (item.impact ?? "").trim().toLowerCase() === "holiday"
        ? "holiday"
        : normalizeImpact(item.impact ?? item.impact_level ?? "high"),
    affected: collectAffected({
      ...item,
      currencies: [...(item.currencies ?? []), ...(item.currency ? [item.currency] : [])],
    }),
    source: (item.source ?? "Calendar").trim() || "Calendar",
    category: (item.category ?? "Calendar").trim() || "Calendar",
    forecast: item.forecast ?? null,
    previous: item.previous ?? null,
    actual: item.actual ?? null,
    stale: false,
  };
}

export function normalizeNewsResponse(payload: NewsResponse, demo = false): NewsFeed {
  const rawItems = payload.items ?? payload.news ?? payload.articles ?? [];
  const rawEvents = payload.events ?? payload.upcoming_events ?? payload.calendar ?? [];
  return {
    items: rawItems
      .map((item, index) => normalizeNewsItem(item, index))
      .filter((item): item is NormalizedNewsItem => item !== null),
    events: rawEvents
      .map((item, index) => normalizeNewsEvent(item, index))
      .filter((item): item is NormalizedNewsEvent => item !== null),
    demo,
    dataSource: payload.data_source ?? (demo ? "demo fixture" : "news feed"),
    delayed: payload.delayed ?? true,
    delayNote: payload.delay_note ?? null,
    asOf: payload.as_of ?? null,
    sources: [],
    attribution: "",
    sentimentDisclaimer: (payload.sentiment_disclaimer ?? "").trim(),
    disclaimer: (payload.disclaimer ?? "").trim(),
    calendarStale: false,
    calendarNotices: [],
  };
}

export function normalizeNewsSources(payload: NewsSourcesResponse | NewsSourceInfo[] | null): {
  sources: NormalizedNewsSource[];
  attribution: string;
} {
  const list = Array.isArray(payload)
    ? payload
    : payload?.sources ?? payload?.providers ?? [];
  const sources = list.map((src) => ({
    provider: (src.provider ?? "").trim(),
    name: (src.name ?? src.source ?? "Unnamed source").trim() || "Unnamed source",
    status: (src.status ?? "unknown").trim() || "unknown",
    attribution: (src.attribution ?? src.note ?? "").trim(),
    url: safeUrl(src.url),
  }));
  const attribution = Array.isArray(payload) ? "" : (payload?.attribution ?? "").trim();
  return { sources, attribution };
}

export function calendarNotices(payload: NewsCalendarResponse): string[] {
  const notices: string[] = [];
  const add = (value: string | null | undefined) => {
    const text = (value ?? "").trim();
    if (text && !notices.includes(text)) notices.push(text);
  };
  for (const p of payload.providers ?? []) {
    const failed = ["error", "timeout", "stale"].includes(p.status);
    if (failed) {
      if (p.provider === "forexfactory_nextweek") {
        add(
          p.status === "stale"
            ? "Next week's calendar could not be refreshed. Showing previously loaded events."
            : "Next week's calendar is not available yet. Any events available for this week are still shown."
        );
      } else if (p.provider === "forexfactory") {
        add("This week's calendar is unavailable or out of date.");
      } else {
        add("Calendar provider " + p.provider + ": " + p.status + ".");
      }
    }
    add(p.note);
  }
  add(payload.holiday_week_note);
  add(payload.holiday_note);
  add(payload.note);
  for (const note of payload.notes ?? []) add(note);
  if (payload.delay_note && /holiday/i.test(payload.delay_note)) add(payload.delay_note);
  return notices;
}

export interface NewsFilters {
  includeRoutine?: boolean;
  instruments: string[];
  category: string;
  impact: string;
  source: string;
  q: string;
}

export function parseNewsFilters(params: URLSearchParams): NewsFilters {
  const instruments = (params.get("instrument") ?? "")
    .split(",")
    .map((s) => normalizeSymbol(s))
    .filter(Boolean);
  return {
    instruments: [...new Set(instruments)],
    category: (params.get("category") ?? "").trim(),
    impact: (() => {
      const raw = (params.get("impact") ?? "").trim().toLowerCase();
      return raw === "med" ? "medium" : raw;
    })(),
    source: (params.get("source") ?? "").trim(),
    q: params.get("q") ?? "",
    includeRoutine: params.get("include_routine") === "true",
  };
}

export function itemMatchesInstrument(affected: string[], instrument: string): boolean {
  const target = normalizeSymbol(instrument);
  if (!target) return true;
  if (affected.includes(target)) return true;
  if (target.length === 6) {
    const legs = [target.slice(0, 3), target.slice(3)];
    return legs.some((leg) => affected.includes(leg));
  }
  // A currency filter also matches pairs that contain that currency.
  return affected.some((sym) => sym.length === 6 && (sym.startsWith(target) || sym.endsWith(target)));
}

export function filterNewsItems(
  items: NormalizedNewsItem[],
  filters: NewsFilters
): NormalizedNewsItem[] {
  return items.filter((item) => {
    if (item.isRoutine && !filters.includeRoutine) return false;
    if (filters.instruments.length > 0) {
      const hit = filters.instruments.some((inst) => itemMatchesInstrument(item.affected, inst));
      if (!hit) return false;
    }
    if (filters.category && item.category.toLowerCase() !== filters.category.toLowerCase()) {
      return false;
    }
    if (filters.impact && item.impact !== filters.impact) return false;
    if (filters.source) {
      const wanted = filters.source.toLowerCase();
      if (item.source.toLowerCase() !== wanted && item.provider.toLowerCase() !== wanted) return false;
    }
    if (filters.q.trim()) {
      const hay = (item.title + " " + item.summary + " " + item.source + " " + item.affected.join(" ")).toLowerCase();
      if (!hay.includes(filters.q.trim().toLowerCase())) return false;
    }
    return true;
  });
}

export function pairLegs(pair: string): string[] {
  const p = normalizeSymbol(pair);
  if (p.length < 6) return p ? [p] : [];
  return [p.slice(0, 3), p.slice(3), p];
}

export function newsRelevantToPair(item: { affected: string[] }, pair: string): boolean {
  const legs = pairLegs(pair);
  if (legs.length === 0) return false;
  return item.affected.some((sym) => legs.includes(sym) || (sym.length === 6 && legs.includes(sym)));
}

export function filterNewsForPair(items: NormalizedNewsItem[], pair: string): NormalizedNewsItem[] {
  return items.filter((item) => newsRelevantToPair(item, pair));
}

export function formatRelativeTime(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "Time unknown";
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "Time unknown";
  const diffSec = Math.round((then - now) / 1000);
  const abs = Math.abs(diffSec);
  const future = diffSec > 0;
  const unit = (n: number, label: string) => {
    const text = String(n) + label;
    return future ? "in " + text : text + " ago";
  };
  if (abs < 45) return future ? "in moments" : "just now";
  if (abs < 3600) return unit(Math.max(1, Math.round(abs / 60)), "m");
  if (abs < 86400) return unit(Math.max(1, Math.round(abs / 3600)), "h");
  if (abs < 86400 * 14) return unit(Math.max(1, Math.round(abs / 86400)), "d");
  return new Date(then).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function formatAbsoluteTime(iso: string | null | undefined): string {
  if (!iso) return "Time unknown";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

export function impactLabel(impact: NewsImpact): string {
  if (impact === "high") return "High impact";
  if (impact === "low") return "Low impact";
  return "Medium impact";
}

export function impactGlyph(impact: NewsImpact): string {
  if (impact === "high") return "▲";
  if (impact === "low") return "○";
  return "◆";
}
