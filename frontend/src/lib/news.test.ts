import { describe, expect, it } from "vitest";
import type { NormalizedNewsItem } from "../api/newsTypes";
import {
  filterNewsForPair,
  filterNewsItems,
  formatRelativeTime,
  newsRelevantToPair,
  parseNewsFilters,
} from "./news";

const items: NormalizedNewsItem[] = [
  {
    id: "1",
    title: "Euro policy",
    summary: "",
    url: null,
    source: "Demo",
    provider: "demo",
    impactReason: "",
    sentimentHint: "",
    publishedAt: "2026-12-29T12:00:00Z",
    category: "Central banks",
    impact: "high",
    affected: ["EUR", "USD"],
  },
  {
    id: "2",
    title: "Gold range",
    summary: "",
    url: null,
    source: "Demo",
    provider: "demo",
    impactReason: "",
    sentimentHint: "",
    publishedAt: "2026-12-29T11:00:00Z",
    category: "Commodities",
    impact: "medium",
    affected: ["XAU", "USD"],
  },
  {
    id: "3",
    title: "Sterling data",
    summary: "",
    url: null,
    source: "Demo",
    provider: "demo",
    impactReason: "",
    sentimentHint: "",
    publishedAt: "2026-12-29T10:00:00Z",
    category: "Jobs & growth",
    impact: "low",
    affected: ["GBP"],
  },
];

describe("news helpers", () => {
  it("parses filter state from the URL", () => {
    const filters = parseNewsFilters(new URLSearchParams("instrument=eur,XAU&category=Commodities&impact=HIGH"));
    expect(filters.instruments).toEqual(["EUR", "XAU"]);
    expect(filters.category).toBe("Commodities");
    expect(filters.impact).toBe("high");
  });

  it("filters by instrument, category and impact", () => {
    expect(filterNewsItems(items, { instruments: ["EUR"], category: "", impact: "", source: "", q: "" }).map((i) => i.id)).toEqual(["1"]);
    expect(filterNewsItems(items, { instruments: ["XAU"], category: "Commodities", impact: "medium", source: "", q: "" }).map((i) => i.id)).toEqual(["2"]);
    expect(filterNewsItems(items, { instruments: [], category: "", impact: "low", source: "", q: "" }).map((i) => i.id)).toEqual(["3"]);
    expect(filterNewsItems(items, { instruments: ["EUR", "GBP"], category: "", impact: "", source: "", q: "" }).map((i) => i.id)).toEqual(["1", "3"]);
  });

  it("matches headlines to a pair by its legs", () => {
    expect(newsRelevantToPair(items[0], "EURUSD")).toBe(true);
    expect(newsRelevantToPair(items[2], "EURUSD")).toBe(false);
    expect(filterNewsForPair(items, "XAUUSD").map((i) => i.id)).toEqual(["1", "2"]);
    expect(filterNewsForPair(items, "GBPUSD").map((i) => i.id)).toEqual(["1", "2", "3"]);
  });

  it("formats relative times in both directions", () => {
    const now = Date.parse("2026-12-29T12:12:00Z");
    expect(formatRelativeTime("2026-12-29T12:00:00Z", now)).toBe("12m ago");
    expect(formatRelativeTime("2026-12-29T14:12:00Z", now)).toBe("in 2h");
    expect(formatRelativeTime(null, now)).toBe("Time unknown");
  });
});
