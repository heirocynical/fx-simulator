import { describe, expect, it } from "vitest";
import { buildPracticeTimeLabels, redactPracticeDates } from "./practiceTime";

describe("practice chart time labels", () => {
  it("keeps the cutoff at zero before and after adding revealed bars", () => {
    const candles = [0, 1, 2, 3, 4].map((i) => ({
      time: 1700000000 + i * 86400,
      open: 1,
      high: 1,
      low: 1,
      close: 1,
    }));
    const before = buildPracticeTimeLabels(candles.slice(0, 3), 3);
    expect([...before.ticks.values()]).toEqual(["", "-1", "0"]);
    expect([...before.crosshair.values()]).toEqual(["Bar -2", "Bar -1", "Bar 0 (cutoff)"]);
    const after = buildPracticeTimeLabels(candles, 3);
    expect([...after.ticks.values()]).toEqual(["", "-1", "0", "+1", "+2"]);
  });

  it("redacts dates from pre-reveal provenance notes", () => {
    expect(redactPracticeDates("Updated Dec 28, 2026")).not.toMatch(/Dec|2026/);
    expect(redactPracticeDates("Window 2024-01-02T00:00:00Z")).toBe("Window [date hidden]");
    expect(redactPracticeDates("Delayed ~15 min via Yahoo Finance.")).toBe(
      "Delayed ~15 min via Yahoo Finance."
    );
  });
});
