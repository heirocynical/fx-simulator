import type { ChartCandle } from "../api/types";

export interface PracticeTimeLabels {
  ticks: ReadonlyMap<number, string>;
  crosshair: ReadonlyMap<number, string>;
}

/** Label every practice bar relative to the final pre-reveal bar (cutoff = 0). */
export function buildPracticeTimeLabels(candles: ChartCandle[], visibleCount: number): PracticeTimeLabels {
  const cutoff = visibleCount - 1;
  const ticks = new Map<number, string>();
  const crosshair = new Map<number, string>();
  candles.forEach((candle, index) => {
    const offset = index - cutoff;
    const label = offset > 0 ? "+" + String(offset) : String(offset);
    ticks.set(candle.time, index === 0 ? "" : label); // First tick would be clipped at the left edge.
    crosshair.set(candle.time, "Bar " + label + (offset === 0 ? " (cutoff)" : ""));
  });
  return { ticks, crosshair };
}

const DATE_TEXT =
  /\b\d{4}-\d{2}-\d{2}(?:[T ][\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?\b|(?<![\d.])\d{4}(?!\d|\.\d)|\b(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)\b(?:\s+\d{1,2}(?:st|nd|rd|th)?)?/gi;

export function redactPracticeDates(text: string): string {
  return text.replace(DATE_TEXT, "[date hidden]");
}
