import { describe, expect, it } from "vitest";
import {
  gradePredictedPath,
  hitTestDrawing,
  hitTestHandle,
  loadDrawings,
  popUndo,
  pushUndo,
  saveDrawings,
  translateDrawing,
  type DrawingItem,
  type UndoState,
} from "./drawings";

const identityPixel = (a: { barIndex: number; price: number }) => ({
  x: a.barIndex * 10,
  y: a.price * 100,
});

describe("drawing geometry & hit-testing", () => {
  const line: DrawingItem = {
    id: "d1",
    type: "trendline",
    style: "solid",
    color: "#2dd4bf",
    anchors: [
      { barIndex: 10, price: 1.0 },
      { barIndex: 20, price: 2.0 },
    ],
  };

  it("detects hits on trendlines, rays, hlines, zones, and handles", () => {
    expect(hitTestDrawing(line, 150, 150, identityPixel, 10)).toBe(true);
    expect(hitTestDrawing(line, 150, 220, identityPixel, 10)).toBe(false);
    expect(hitTestHandle(line, 102, 103, identityPixel, 12)).toBe(0);
    expect(hitTestHandle(line, 200, 200, identityPixel, 12)).toBe(1);

    const hline: DrawingItem = {
      id: "h1",
      type: "hline",
      style: "dashed",
      color: "#fbbf24",
      anchors: [{ barIndex: 5, price: 1.5 }],
    };
    expect(hitTestDrawing(hline, 300, 152, identityPixel, 10)).toBe(true);
    expect(hitTestDrawing(hline, 300, 190, identityPixel, 10)).toBe(false);

    const ray: DrawingItem = {
      id: "r1",
      type: "ray",
      style: "solid",
      color: "#38bdf8",
      anchors: [
        { barIndex: 10, price: 1.0 },
        { barIndex: 20, price: 1.0 },
      ],
    };
    // Beyond anchor 2 along the ray
    expect(hitTestDrawing(ray, 350, 100, identityPixel, 10)).toBe(true);
    // Behind anchor 1
    expect(hitTestDrawing(ray, 20, 100, identityPixel, 10)).toBe(false);
  });

  it("translates all anchors cleanly when moved", () => {
    const moved = translateDrawing(line, 3, 0.25);
    expect(moved.anchors[0]).toEqual({ barIndex: 13, price: 1.25 });
    expect(moved.anchors[1]).toEqual({ barIndex: 23, price: 2.25 });
  });
});

describe("undo stack & persistence", () => {
  it("pushes and pops drawing history states", () => {
    let state: UndoState<DrawingItem[]> = { past: [], present: [] };
    const item: DrawingItem = {
      id: "d1",
      type: "hline",
      style: "solid",
      color: "#2dd4bf",
      anchors: [{ barIndex: 10, price: 1.1 }],
    };
    state = pushUndo(state, [item]);
    expect(state.present).toHaveLength(1);
    expect(state.past).toHaveLength(1);

    state = popUndo(state);
    expect(state.present).toHaveLength(0);
    expect(state.past).toHaveLength(0);
  });

  it("saves and reloads drawings via localStorage when available", () => {
    const store = new Map<string, string>();
    const prev = globalThis.localStorage;
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
      },
    });
    try {
      const items: DrawingItem[] = [
        {
          id: "p1",
          type: "zone",
          style: "dotted",
          color: "#fb7185",
          anchors: [
            { barIndex: 10, price: 1.08 },
            { barIndex: 20, price: 1.09 },
          ],
        },
      ];
      saveDrawings("fx-draw-test", items);
      expect(loadDrawings("fx-draw-test")).toEqual(items);
    } finally {
      Object.defineProperty(globalThis, "localStorage", { configurable: true, value: prev });
    }
  });
});

describe("gradePredictedPath", () => {
  const revealed = [
    { timestamp: "2026-12-20T00:00:00Z", open: 1.08, high: 1.083, low: 1.079, close: 1.082 },
    { timestamp: "2026-12-21T00:00:00Z", open: 1.082, high: 1.086, low: 1.081, close: 1.085 },
    { timestamp: "2026-12-22T00:00:00Z", open: 1.085, high: 1.09, low: 1.084, close: 1.088 },
  ];

  it("rewards accurate direction and tight path with high score", () => {
    const grade = gradePredictedPath(
      [
        { barIndex: 59, price: 1.08 },
        { barIndex: 62, price: 1.0875 },
      ],
      59,
      1.08,
      revealed,
      0.0001
    );
    expect(grade).not.toBeNull();
    expect(grade!.directionMatch).toBe(true);
    expect(grade!.endPriceErrorPips).toBeCloseTo(5, 1);
    expect(grade!.pathScore).toBeGreaterThanOrEqual(85);
  });

  it("penalizes wrong direction", () => {
    const grade = gradePredictedPath(
      [
        { barIndex: 59, price: 1.08 },
        { barIndex: 62, price: 1.07 },
      ],
      59,
      1.08,
      revealed,
      0.0001
    );
    expect(grade).not.toBeNull();
    expect(grade!.directionMatch).toBe(false);
    expect(grade!.pathScore).toBeLessThan(55);
  });
});
