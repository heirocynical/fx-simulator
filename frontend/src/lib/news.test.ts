import { describe, expect, it } from "vitest";
import type { NormalizedNewsItem } from "../api/newsTypes";
import {
  calendarNotices,
  filterNewsForPair,
  filterNewsItems,
  formatRelativeTime,
  newsRelevantToPair,
  normalizeNewsItem,
  normalizeNewsResponse,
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
  it("hides routine posts unless the URL includes them", () => {
    const normal = normalizeNewsItem({ id: "n", title: "Policy decision", impact: "high", is_routine: false }, 0)!;
    const routine = normalizeNewsItem({ id: "r", title: "Central bank auction schedule", category: "admin", impact: "low", is_routine: true }, 1)!;
    const hidden = parseNewsFilters(new URLSearchParams());
    const shown = parseNewsFilters(new URLSearchParams("include_routine=true"));
    expect(routine.isRoutine).toBe(true);
    expect(hidden.includeRoutine).toBe(false);
    expect(shown.includeRoutine).toBe(true);
    expect(filterNewsItems([normal, routine], hidden).map((i) => i.id)).toEqual(["n"]);
    expect(filterNewsItems([normal, routine], shown).map((i) => i.id)).toEqual(["n", "r"]);
    expect(filterNewsItems([normal, routine], parseNewsFilters(new URLSearchParams("category=admin"))).length).toBe(0);
  });

  it("accepts a null impact reason and preserves the server order and source label", () => {
    const feed = normalizeNewsResponse({
      data_source: "7 central-bank feeds + 3 market feeds + GDELT",
      items: [
        { id: "a", title: "Medium item", impact: "med", impact_reason: "central bank communication" },
        { id: "b", title: "High item", impact: "high", impact_reason: "central bank rate decision" },
        { id: "c", title: "Low item", impact: "low", impact_reason: null },
      ],
    });
    expect(feed.dataSource).toBe("7 central-bank feeds + 3 market feeds + GDELT");
    expect(feed.items.map((i) => i.id)).toEqual(["a", "b", "c"]);
    expect(feed.items[2].impactReason).toBe("");
  });

  it("describes missing next-week calendar data and shows supplied notes", () => {
    const notices = calendarNotices({
      providers: [
        { provider: "forexfactory", status: "ok", note: "Holiday week: fewer releases expected." },
        { provider: "forexfactory_nextweek", status: "error", error: "[forexfactory_nextweek] HTTP 404" },
      ],
    });
    expect(notices).toHaveLength(2);
    expect(notices[0]).toBe("Holiday week: fewer releases expected.");
    expect(notices[1]).toContain("Next week's calendar is not available yet");
    expect(calendarNotices({ providers: [{ provider: "forexfactory", status: "ok" }] })).toEqual([]);
  });
});
