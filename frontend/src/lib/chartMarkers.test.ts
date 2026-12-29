import { describe, expect, it } from "vitest";
import { aggregateNewsMarkers, clusterNewsMarkers } from "./chartMarkers";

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
  it("merges nearby groups on a dense chart without losing headlines", () => {
    const dense = Array.from({ length: 120 }, (_, i) => start + i * day);
    const groups = aggregateNewsMarkers(
      [
        { time: dense[10], text: "A", impact: "medium" },
        { time: dense[11], text: "B", impact: "high" },
        { time: dense[12], text: "C", impact: "medium" },
        { time: dense[60], text: "D", impact: "medium" },
      ],
      dense
    );
    expect(clusterNewsMarkers(groups, dense)).toEqual([
      { time: dense[11], impact: "high", count: 3, label: "H 3", headlines: ["A", "B", "C"] },
      { time: dense[60], impact: "medium", count: 1, label: "M", headlines: ["D"] },
    ]);
  });
  it("keeps displayed markers separated across cluster boundaries", () => {
    const dense = Array.from({ length: 120 }, (_, i) => start + i * day);
    const groups = aggregateNewsMarkers(
      [
        { time: dense[10], text: "A", impact: "medium" },
        { time: dense[14], text: "B", impact: "high" },
        { time: dense[15], text: "C", impact: "medium" },
        { time: dense[16], text: "D", impact: "medium" },
        { time: dense[22], text: "E", impact: "medium" },
      ],
      dense
    );
    const result = clusterNewsMarkers(groups, dense);
    expect(result.map((marker) => marker.label)).toEqual(["H 4", "M"]);
    expect(result.flatMap((marker) => marker.headlines)).toEqual(["A", "B", "C", "D", "E"]);
    for (let i = 1; i < result.length; i++) {
      expect((result[i].time - result[i - 1].time) / day).toBeGreaterThanOrEqual(5);
    }
  });
});
