import { describe, expect, it } from "vitest";
import { aggregateNewsMarkers } from "./chartMarkers";

const day = 86400;
const start = Date.parse("2026-12-01T00:00:00Z") / 1000;
const bars = [start, start + day, start + 2 * day];

describe("aggregateNewsMarkers", () => {
  it("combines news on the same bar using the highest impact and a count", () => {
    const result = aggregateNewsMarkers(
      [
        { time: start + 2 * day + 10, text: "Later", impact: "medium" },
        { time: start + 10, text: "Medium one", impact: "medium" },
        { time: start + 20, text: "High", impact: "high" },
        { time: start + 30, text: "Medium two", impact: "medium" },
        { time: start + 40, text: "Low", impact: "low" },
        { time: start + day, text: "Only low", impact: "low" },
        { time: start - 1, text: "Before range", impact: "high" },
        { time: start + 5 * day, text: "After range", impact: "high" },
      ],
      bars
    );
    expect(result).toEqual([
      { time: start, impact: "high", count: 3, label: "H 3", headlines: ["Medium one", "High", "Medium two"] },
      { time: start + 2 * day, impact: "medium", count: 1, label: "M", headlines: ["Later"] },
    ]);
  });

  it("includes low-impact news only when requested and handles an empty chart", () => {
    const news = [
      { time: start, text: "A", impact: "low" as const },
      { time: start + 1, text: "B", impact: "low" as const },
    ];
    expect(aggregateNewsMarkers(news, bars)).toEqual([]);
    expect(aggregateNewsMarkers(news, bars, true)[0]).toMatchObject({ count: 2, label: "L 2" });
    expect(aggregateNewsMarkers(news, [])).toEqual([]);
  });
});
