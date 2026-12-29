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
  const indexOf = (group: AggregatedNewsMarker) => indices.get(group.time) ?? 0;

  // Place the most important markers first and absorb every nearby group into them.
  const priority = groups
    .map((_, i) => i)
    .sort(
      (a, b) =>
        RANK[groups[b].impact] - RANK[groups[a].impact] ||
        groups[b].count - groups[a].count ||
        a - b
    );
  const assigned = new Map<number, number>();
  for (const i of priority) {
    if (assigned.has(i)) continue;
    for (let j = 0; j < groups.length; j++) {
      if (!assigned.has(j) && Math.abs(indexOf(groups[j]) - indexOf(groups[i])) < minGap) {
        assigned.set(j, i);
      }
    }
  }

  return groups.flatMap((anchor, i) => {
    if (assigned.get(i) !== i) return [];
    const headlines = groups.flatMap((group, j) => (assigned.get(j) === i ? group.headlines : []));
    return [{
      time: anchor.time,
      impact: anchor.impact,
      count: headlines.length,
      label: headlines.length > 1 ? LETTER[anchor.impact] + " " + String(headlines.length) : LETTER[anchor.impact],
      headlines,
    }];
  });
}
