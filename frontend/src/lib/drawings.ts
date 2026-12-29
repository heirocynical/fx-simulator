import type { OHLCBar } from "../api/types";

export type DrawingTool =
  | "select"
  | "trendline"
  | "hline"
  | "ray"
  | "zone"
  | "fib"
  | "path";

export type LineStyleType = "solid" | "dashed" | "dotted";

export interface DrawingAnchor {
  barIndex: number; // Logical bar coordinate on lightweight-charts timeScale
  price: number;
}

export interface DrawingItem {
  id: string;
  type: Exclude<DrawingTool, "select">;
  style: LineStyleType;
  color: string;
  anchors: DrawingAnchor[];
}

export interface PixelPoint {
  x: number;
  y: number;
}

export type AnchorToPixel = (anchor: DrawingAnchor) => PixelPoint | null;

export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] as const;

export const DRAWING_COLORS = [
  { name: "Amber", value: "#f59e0b" },
  { name: "Sky", value: "#38bdf8" },
  { name: "Rose", value: "#fb7185" },
  { name: "Violet", value: "#a78bfa" },
  { name: "Emerald", value: "#34d399" },
  { name: "Silver", value: "#d4d4d8" },
] as const;

export function strokeDashArray(style: LineStyleType): string | undefined {
  if (style === "dashed") return "7 5";
  if (style === "dotted") return "2 4";
  return undefined;
}

export function pointToSegmentDistance(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function pointToRayDistance(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, ((px - x1) * dx + (py - y1) * dy) / lenSq);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/**
 * Returns the anchor index if (px, py) hits an endpoint handle of the drawing.
 */
export function hitTestHandle(
  drawing: DrawingItem,
  px: number,
  py: number,
  toPixel: AnchorToPixel,
  tolerance = 14
): number | null {
  for (let i = 0; i < drawing.anchors.length; i++) {
    const pt = toPixel(drawing.anchors[i]);
    if (!pt) continue;
    if (Math.hypot(px - pt.x, py - pt.y) <= tolerance) {
      return i;
    }
  }
  return null;
}

/**
 * Hit-test any drawing shape in pixel space (projected from time/price anchors).
 */
export function hitTestDrawing(
  drawing: DrawingItem,
  px: number,
  py: number,
  toPixel: AnchorToPixel,
  tolerance = 12
): boolean {
  const pts = drawing.anchors.map(toPixel);
  if (pts.some((p) => p === null)) return false;
  const valid = pts as PixelPoint[];

  if (drawing.type === "hline" && valid.length >= 1) {
    return Math.abs(py - valid[0].y) <= tolerance;
  }

  if (drawing.type === "trendline" && valid.length >= 2) {
    return pointToSegmentDistance(px, py, valid[0].x, valid[0].y, valid[1].x, valid[1].y) <= tolerance;
  }

  if (drawing.type === "ray" && valid.length >= 2) {
    return pointToRayDistance(px, py, valid[0].x, valid[0].y, valid[1].x, valid[1].y) <= tolerance;
  }

  if ((drawing.type === "zone" || drawing.type === "fib") && valid.length >= 2) {
    const minX = Math.min(valid[0].x, valid[1].x) - tolerance / 2;
    const maxX = Math.max(valid[0].x, valid[1].x) + tolerance / 2;
    const minY = Math.min(valid[0].y, valid[1].y) - tolerance / 2;
    const maxY = Math.max(valid[0].y, valid[1].y) + tolerance / 2;
    return px >= minX && px <= maxX && py >= minY && py <= maxY;
  }

  if (drawing.type === "path" && valid.length >= 2) {
    for (let i = 0; i < valid.length - 1; i++) {
      if (
        pointToSegmentDistance(px, py, valid[i].x, valid[i].y, valid[i + 1].x, valid[i + 1].y) <=
        tolerance
      ) {
        return true;
      }
    }
  }

  return false;
}

export function translateDrawing(
  drawing: DrawingItem,
  deltaBar: number,
  deltaPrice: number
): DrawingItem {
  return {
    ...drawing,
    anchors: drawing.anchors.map((a) => ({
      barIndex: a.barIndex + deltaBar,
      price: Math.max(0.00001, a.price + deltaPrice),
    })),
  };
}

export interface UndoState<T> {
  past: T[];
  present: T;
}

export function pushUndo<T>(state: UndoState<T>, next: T, maxDepth = 40): UndoState<T> {
  const past = [...state.past, state.present].slice(-maxDepth);
  return { past, present: next };
}

export function popUndo<T>(state: UndoState<T>): UndoState<T> {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  return { past: state.past.slice(0, -1), present: previous };
}

export function loadDrawings(storageKey: string): DrawingItem[] {
  try {
    if (typeof globalThis.localStorage === "undefined") return [];
    const raw = globalThis.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DrawingItem[]) : [];
  } catch {
    return [];
  }
}

export function saveDrawings(storageKey: string, items: DrawingItem[]): void {
  try {
    if (typeof globalThis.localStorage === "undefined") return;
    globalThis.localStorage.setItem(storageKey, JSON.stringify(items));
  } catch {
    // ignore storage errors
  }
}

export interface PredictedPathGrade {
  directionMatch: boolean;
  predictedDirection: "up" | "down";
  actualDirection: "up" | "down";
  predictedEndPrice: number;
  actualEndPrice: number;
  endPriceErrorPct: number;
  endPriceErrorPips: number;
  pathScore: number; // 0..100
  summary: string;
}

/**
 * Grade a user-drawn predicted path (polyline) against the revealed future bars.
 */
export function gradePredictedPath(
  pathAnchors: DrawingAnchor[],
  cutoffBarIndex: number,
  cutoffClose: number,
  revealedBars: OHLCBar[],
  pipSize = 0.0001
): PredictedPathGrade | null {
  if (pathAnchors.length < 2 || revealedBars.length === 0 || cutoffClose <= 0) {
    return null;
  }

  const sorted = [...pathAnchors].sort((a, b) => a.barIndex - b.barIndex);
  const predictedEndPrice = sorted[sorted.length - 1].price;
  const actualEndPrice = revealedBars[revealedBars.length - 1].close;

  const predictedDirection: "up" | "down" = predictedEndPrice >= cutoffClose ? "up" : "down";
  const actualDirection: "up" | "down" = actualEndPrice >= cutoffClose ? "up" : "down";
  const directionMatch = predictedDirection === actualDirection;

  const absErr = Math.abs(predictedEndPrice - actualEndPrice);
  const endPriceErrorPct = Number(((absErr / actualEndPrice) * 100).toFixed(2));
  const endPriceErrorPips = Number((absErr / Math.max(1e-6, pipSize)).toFixed(1));

  // Interpolate predicted price at each revealed bar index to compute normalized MAE
  const interpolateAt = (barIdx: number): number => {
    if (barIdx <= sorted[0].barIndex) return sorted[0].price;
    const last = sorted[sorted.length - 1];
    if (barIdx >= last.barIndex) return last.price;
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i];
      const b = sorted[i + 1];
      if (barIdx >= a.barIndex && barIdx <= b.barIndex) {
        const span = b.barIndex - a.barIndex || 1;
        const t = (barIdx - a.barIndex) / span;
        return a.price + t * (b.price - a.price);
      }
    }
    return last.price;
  };

  let sumPctErr = 0;
  for (let i = 0; i < revealedBars.length; i++) {
    const barIdx = cutoffBarIndex + 1 + i;
    const pred = interpolateAt(barIdx);
    const actual = revealedBars[i].close;
    sumPctErr += Math.abs(pred - actual) / Math.max(1e-6, actual);
  }
  const maePct = (sumPctErr / revealedBars.length) * 100;

  // Score: 45 pts for direction + up to 55 pts for tight path accuracy (decays smoothly with MAE%)
  const accuracyPoints = Math.max(0, 55 * Math.exp(-maePct * 0.65));
  const pathScore = Math.round(Math.min(100, (directionMatch ? 45 : 0) + accuracyPoints));

  const summary = directionMatch
    ? "Path matched the " +
      actualDirection.toUpperCase() +
      " direction with " +
      String(endPriceErrorPct) +
      "% (" +
      String(endPriceErrorPips) +
      " pips) end-price error."
    : "Path called " +
      predictedDirection.toUpperCase() +
      " while price moved " +
      actualDirection.toUpperCase() +
      " (" +
      String(endPriceErrorPct) +
      "% end-price error).";

  return {
    directionMatch,
    predictedDirection,
    actualDirection,
    predictedEndPrice: Number(predictedEndPrice.toFixed(5)),
    actualEndPrice: Number(actualEndPrice.toFixed(5)),
    endPriceErrorPct,
    endPriceErrorPips,
    pathScore,
    summary,
  };
}
