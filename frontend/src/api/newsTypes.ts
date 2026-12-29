/**
 * News input types. Canonical API types are in the generated OpenAPI schema;
 * optional fields let the same normalizers read the labeled demo fallback.
 */
import type { components } from "./openapi.generated";

export type ApiNewsItem = components["schemas"]["NewsItem"];
export type ApiCalendarResponse = components["schemas"]["CalendarResponse"];

export type NewsImpact = "high" | "medium" | "low";

export interface NewsItem {
  id?: string | null;
  title?: string | null;
  headline?: string | null;
  summary?: string | null;
  url?: string | null;
  link?: string | null;
  source?: string | null;
  source_name?: string | null;
  published_at?: string | null;
  published?: string | null;
  timestamp?: string | null;
  category?: string | null;
  impact?: string | null;
  impact_level?: string | null;
  impact_reason?: string | null;
  is_routine?: boolean | null;
  sentiment_hint?: string | { score?: number | null; label?: string | null; heuristic?: boolean | null } | null;
  provider?: string | null;
  source_url?: string | null;
  currencies?: string[] | null;
  metals?: string[] | null;
  affected?: string[] | null;
  affected_currencies?: string[] | null;
  instruments?: string[] | null;
  pairs?: string[] | null;
}

export interface NewsEvent {
  id?: string | null;
  title?: string | null;
  name?: string | null;
  event?: string | null;
  scheduled_at?: string | null;
  time_utc?: string | null;
  time_iso?: string | null;
  currency?: string | null;
  time?: string | null;
  datetime?: string | null;
  impact?: string | null;
  impact_level?: string | null;
  impact_reason?: string | null;
  sentiment_hint?: string | null;
  currencies?: string[] | null;
  metals?: string[] | null;
  affected?: string[] | null;
  affected_currencies?: string[] | null;
  category?: string | null;
  source?: string | null;
  country?: string | null;
  forecast?: string | null;
  previous?: string | null;
  actual?: string | null;
}

export interface NewsResponse {
  items?: NewsItem[] | null;
  news?: NewsItem[] | null;
  articles?: NewsItem[] | null;
  events?: NewsEvent[] | null;
  upcoming_events?: NewsEvent[] | null;
  calendar?: NewsEvent[] | null;
  data_source?: string | null;
  delayed?: boolean | null;
  delay_note?: string | null;
  as_of?: string | null;
  simulated?: boolean | null;
  disclaimer?: string | null;
  sentiment_disclaimer?: string | null;
  providers?: NewsSourceInfo[] | null;
}

export interface NormalizedNewsItem {
  id: string;
  title: string;
  summary: string;
  url: string | null;
  source: string;
  provider: string;
  publishedAt: string | null;
  category: string;
  impact: NewsImpact;
  impactReason: string;
  isRoutine?: boolean;
  sentimentHint: string;
  affected: string[];
}

export interface NormalizedNewsEvent {
  id: string;
  title: string;
  scheduledAt: string | null;
  impact: NewsImpact | "holiday";
  affected: string[];
  source: string;
  category: string;
  forecast: string | null;
  previous: string | null;
  actual: string | null;
  stale: boolean;
}

export interface NewsSourceInfo {
  id?: string | null;
  name?: string | null;
  source?: string | null;
  status?: string | null;
  attribution?: string | null;
  url?: string | null;
  homepage?: string | null;
  provider?: string | null;
  delayed?: boolean | null;
  note?: string | null;
  terms_note?: string | null;
  error?: string | null;
}

export interface NewsSourcesResponse {
  sources?: NewsSourceInfo[] | null;
  providers?: NewsSourceInfo[] | null;
  attribution?: string | null;
  disclaimer?: string | null;
}

export interface NewsProviderStatus {
  provider: string;
  status: string;
  error?: string | null;
  note?: string | null;
}

export interface NormalizedNewsSource {
  provider?: string;
  name: string;
  status: string;
  attribution: string;
  url: string | null;
  note?: string;
}

export interface NewsCalendarResponse {
  range?: "this_week" | "next_week" | "both" | null;
  data_source?: string | null;
  delay_note?: string | null;
  providers?: NewsProviderStatus[] | null;
  note?: string | null;
  notes?: string[] | null;
  holiday_note?: string | null;
  holiday_week_note?: string | null;
  events?: NewsEvent[] | null;
  items?: NewsEvent[] | null;
  upcoming_events?: NewsEvent[] | null;
  calendar?: NewsEvent[] | null;
  stale?: boolean | null;
  disclaimer?: string | null;
}

export interface NewsFeed {
  items: NormalizedNewsItem[];
  events: NormalizedNewsEvent[];
  demo: boolean;
  dataSource: string;
  delayed: boolean;
  delayNote: string | null;
  asOf: string | null;
  sources: NormalizedNewsSource[];
  attribution: string;
  sentimentDisclaimer: string;
  disclaimer: string;
  calendarStale: boolean;
  calendarNotices: string[];
  calendarSource?: string;
}
