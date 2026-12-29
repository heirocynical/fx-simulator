export interface ChartNewsMarker {
  time: number;
  text: string;
  impact?: "high" | "medium" | "low";
}

export interface AggregatedNewsMarker {
  time: number;
  impact: "high" | "medium" | "low";
  count: number;
  label: string;
  headlines: string[];
}

export interface ChartTradeMarker {
  time: number;
  kind: "entry" | "exit";
  direction: "long" | "short";
  text: string;
}

const RANK = { low: 0, medium: 1, high: 2 } as const;
const LETTER = { low: "L", medium: "M", high: "H" } as const;

export function nearestBarTime(times: number[], time: number): number | null {
  if (times.length === 0 || !Number.isFinite(time)) return null;
  if (time < times[0] || time > times[times.length - 1] + 86400) return null;
  let nearest = times[0];
  let best = Math.abs(nearest - time);
  for (const t of times) {
    const d = Math.abs(t - time);
    if (d < best) {
      best = d;
      nearest = t;
    }
  }
  return nearest;
}

/** One marker per bar, labeled with the highest impact and the number of headlines. */
export function aggregateNewsMarkers(
  markers: ChartNewsMarker[],
  times: number[],
  includeLow = false
): AggregatedNewsMarker[] {
  const groups = new Map<number, { impact: AggregatedNewsMarker["impact"]; headlines: string[] }>();
  for (const marker of markers) {
    const impact = marker.impact ?? "medium";
    if (impact === "low" && !includeLow) continue;
    const time = nearestBarTime(times, marker.time);
    if (time === null) continue;
    const group = groups.get(time);
    if (!group) {
      groups.set(time, { impact, headlines: [marker.text] });
    } else {
      group.headlines.push(marker.text);
      if (RANK[impact] > RANK[group.impact]) group.impact = impact;
    }
  }
  return [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([time, group]) => ({
      time,
      impact: group.impact,
      count: group.headlines.length,
      label:
        group.headlines.length > 1
          ? LETTER[group.impact] + " " + String(group.headlines.length)
          : LETTER[group.impact],
      headlines: group.headlines,
    }));
}

/** Merge nearby bar groups when the full chart is too dense for separate labels. */
export function clusterNewsMarkers(
  groups: AggregatedNewsMarker[],
  times: number[]
): AggregatedNewsMarker[] {
  const minGap = Math.max(1, Math.ceil(times.length / 24));
  if (minGap <= 1) return groups;
  const indices = new Map(times.map((time, index) => [time, index]));
  const clusters: { start: number; items: AggregatedNewsMarker[] }[] = [];
  for (const group of groups) {
    const index = indices.get(group.time) ?? 0;
    const last = clusters[clusters.length - 1];
    if (last && index - last.start < minGap) last.items.push(group);
    else clusters.push({ start: index, items: [group] });
  }
  return clusters.map(({ items }) => {
    const anchor = items.reduce((best, item) => (RANK[item.impact] > RANK[best.impact] ? item : best));
    const headlines = items.flatMap((item) => item.headlines);
    return {
      time: anchor.time,
      impact: anchor.impact,
      count: headlines.length,
      label:
        headlines.length > 1
          ? LETTER[anchor.impact] + " " + String(headlines.length)
          : LETTER[anchor.impact],
      headlines,
    };
  });
}
