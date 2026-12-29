import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type Logical,
  type Time,
  type SeriesMarker,
  type UTCTimestamp,
} from "lightweight-charts";
import {
  ArrowUpRight,
  GitCommitHorizontal,
  Minus,
  MousePointer2,
  Palette,
  Pencil,
  SlidersHorizontal,
  Square,
  Trash2,
  TrendingUp,
  Undo2,
} from "lucide-react";
import type { ChartCandle } from "../../api/types";
import {
  DRAWING_COLORS,
  FIB_LEVELS,
  hitTestDrawing,
  hitTestHandle,
  loadDrawings,
  popUndo,
  pushUndo,
  saveDrawings,
  strokeDashArray,
  translateDrawing,
  type DrawingAnchor,
  type DrawingItem,
  type DrawingTool,
  type LineStyleType,
  type PixelPoint,
  type UndoState,
} from "../../lib/drawings";
import { useTheme } from "../../lib/themeContext";
import type { PracticeTimeLabels } from "../../lib/practiceTime";
import {
  aggregateNewsMarkers,
  clusterNewsMarkers,
  nearestBarTime,
  type ChartNewsMarker,
  type ChartTradeMarker,
} from "../../lib/chartMarkers";

export interface PriceLevelLine {
  price: number;
  title: string;
  color: string;
  dashed?: boolean;
}

interface CandlestickChartProps {
  candles: ChartCandle[];
  height?: number;
  decimals?: number;
  priceLines?: PriceLevelLine[];
  ariaLabel: string;
  summaryText: string;
  enableDrawing?: boolean;
  enablePredictedPath?: boolean;
  storageKey?: string;
  rightOffsetBars?: number;
  practiceTime?: PracticeTimeLabels;
  onDrawingsChange?: (drawings: DrawingItem[]) => void;
  newsMarkers?: ChartNewsMarker[];
  includeLowNews?: boolean;
  tradeMarkers?: ChartTradeMarker[];
}

export type { ChartNewsMarker, ChartTradeMarker };

const NEWS_COLORS_DARK = { high: "#f59e0b", medium: "#a78bfa", low: "#a1a1aa" };
const NEWS_COLORS_LIGHT = { high: "#b45309", medium: "#6d28d9", low: "#52525b" };

interface DragState {
  mode: "create" | "move" | "handle";
  drawingId: string;
  handleIndex?: number;
  startBar: number;
  startPrice: number;
  original: DrawingItem;
}

export function CandlestickChart({
  candles,
  height = 350,
  decimals = 4,
  priceLines = [],
  ariaLabel,
  summaryText,
  enableDrawing = false,
  enablePredictedPath = false,
  storageKey,
  rightOffsetBars = 6,
  practiceTime,
  onDrawingsChange,
  newsMarkers = [],
  includeLowNews = false,
  tradeMarkers = [],
}: CandlestickChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const { theme } = useTheme();

  // Drawing state
  const [tool, setTool] = useState<DrawingTool>("select");
  const [lineStyle, setLineStyle] = useState<LineStyleType>("solid");
  const [color, setColor] = useState<string>(DRAWING_COLORS[0].value);
  const [undoState, setUndoState] = useState<UndoState<DrawingItem[]>>(() => ({
    past: [],
    present: storageKey ? loadDrawings(storageKey) : [],
  }));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [styleOpen, setStyleOpen] = useState(false);
  const [draft, setDraft] = useState<DrawingItem | null>(null);
  const draftRef = useRef<DrawingItem | null>(null);
  const updateDraft = (next: DrawingItem | null) => { draftRef.current = next; setDraft(next); };
  const dragRef = useRef<DragState | null>(null);
  const [viewportTick, setViewportTick] = useState(0);
  const [svgSize, setSvgSize] = useState({ width: 640, height });

  const drawings = undoState.present;

  // Reload drawings when storageKey changes (e.g. new pair or practice round)
  useEffect(() => {
    if (!storageKey) return;
    const loaded = loadDrawings(storageKey);
    setUndoState({ past: [], present: loaded });
    setSelectedId(null);
    updateDraft(null);
    setConfirmClear(false);
  }, [storageKey]);

  // Persist drawings & notify parent (e.g. for Predicted Path grading)
  useEffect(() => {
    if (storageKey) {
      saveDrawings(storageKey, drawings);
    }
    onDrawingsChange?.(drawings);
  }, [drawings, storageKey, onDrawingsChange]);

  const commitDrawings = useCallback((next: DrawingItem[]) => {
    setUndoState((prev) => pushUndo(prev, next));
    setConfirmClear(false);
  }, []);

  const handleUndo = useCallback(() => {
    setUndoState((prev) => popUndo(prev));
    setSelectedId(null);
  }, []);

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) return;
    commitDrawings(drawings.filter((d) => d.id !== selectedId));
    setSelectedId(null);
  }, [selectedId, drawings, commitDrawings]);

  // Keyboard shortcuts: V/Esc select, T trend, H hline, R ray, Z zone, F fib, P path, Cmd/Ctrl+Z undo, Del delete
  useEffect(() => {
    if (!enableDrawing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && key === "z") {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.key === "Delete" || e.key === "Backspace") && selectedId) {
        e.preventDefault();
        handleDeleteSelected();
      } else if (e.key === "Escape" || key === "v") {
        setTool("select");
        updateDraft(null);
        setSelectedId(null);
        setStyleOpen(false);
      } else if (key === "t") {
        setTool("trendline");
      } else if (key === "h") {
        setTool("hline");
      } else if (key === "r") {
        setTool("ray");
      } else if (key === "z") {
        setTool("zone");
      } else if (key === "f") {
        setTool("fib");
      } else if (key === "p" && enablePredictedPath) {
        setTool("path");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enableDrawing, enablePredictedPath, handleUndo, handleDeleteSelected, selectedId]);

  const practiceTimeRef = useRef(practiceTime);
  useEffect(() => {
    practiceTimeRef.current = practiceTime;
  }, [practiceTime]);

  // Initialize TradingView Lightweight Charts canvas
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const isLight = theme === "light";
    const bg = isLight ? "#ffffff" : "#0c0c0e";
    const textColor = isLight ? "#52525c" : "#9898a6";
    const gridColor = isLight ? "#ece9e1" : "#1b1b20";
    const upColor = isLight ? "#1d4ed8" : "#38bdf8";
    const downColor = isLight ? "#be123c" : "#fb7185";

    const chart = createChart(el, {
      width: el.clientWidth || 640,
      height,
      layout: {
        background: { type: ColorType.Solid, color: bg },
        textColor,
        fontFamily:
          'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: gridColor },
        horzLines: { color: gridColor },
      },
      rightPriceScale: { borderColor: gridColor },
      ...(practiceTimeRef.current
        ? {
            localization: {
              timeFormatter: (time: Time) =>
                typeof time === "number" ? practiceTimeRef.current?.crosshair.get(time) ?? "" : "",
            },
          }
        : {}),
      timeScale: {
        borderColor: gridColor,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: rightOffsetBars,
        ...(practiceTimeRef.current
          ? {
              tickMarkFormatter: (time: Time) =>
                typeof time === "number" ? practiceTimeRef.current?.ticks.get(time) ?? "" : "",
            }
          : {}),
      },
      crosshair: {
        vertLine: { color: isLight ? "#b45309" : "#f59e0b", width: 1, style: LineStyle.Dashed },
        horzLine: { color: isLight ? "#b45309" : "#f59e0b", width: 1, style: LineStyle.Dashed },
      },
    });

    const series = chart.addSeries(CandlestickSeries, {
      upColor,
      downColor,
      borderVisible: false,
      wickUpColor: upColor,
      wickDownColor: downColor,
      priceFormat: {
        type: "price",
        precision: decimals,
        minMove: Number((1 / 10 ** decimals).toFixed(decimals)),
      },
    });

    chartRef.current = chart;
    seriesRef.current = series;
    setSvgSize({ width: el.clientWidth || 640, height });

    let disposed = false;
    let lastWidth = el.clientWidth || 640;
    const onRangeChange = () => {
      if (!disposed) setViewportTick((t) => t + 1);
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(onRangeChange);

    const ro = new ResizeObserver((entries) => {
      if (disposed) return;
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        if (w > 0 && w !== lastWidth) {
          lastWidth = w;
          try {
            chart.applyOptions({ width: w });
          } catch {
            return;
          }
          setSvgSize({ width: w, height });
          setViewportTick((t) => t + 1);
        }
      }
    });
    ro.observe(el);

    return () => {
      disposed = true;
      ro.disconnect();
      try {
        chart.timeScale().unsubscribeVisibleLogicalRangeChange(onRangeChange);
      } catch {
        // ignore if already disposed
      }
      window.requestAnimationFrame(() => {
        try {
          chart.remove();
        } catch {
          // ignore if already disposed
        }
      });
      chartRef.current = null;
      seriesRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, height]);

  const aggregatedNews = useMemo(
    () => {
      const times = candles.map((c) => c.time);
      return clusterNewsMarkers(aggregateNewsMarkers(newsMarkers, times, includeLowNews), times);
    },
    [newsMarkers, candles, includeLowNews]
  );
  const chartNewsColors = theme === "light" ? NEWS_COLORS_LIGHT : NEWS_COLORS_DARK;

  // Populate candle data & price lines
  useEffect(() => {
    const series = seriesRef.current;
    const chart = chartRef.current;
    if (!series || !chart || candles.length === 0) return;

    const formatted = candles.map((c) => ({
      time: c.time as UTCTimestamp,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));

    let created: ReturnType<ISeriesApi<"Candlestick">["createPriceLine"]>[] = [];
    let markerPlugin: ReturnType<typeof createSeriesMarkers<Time>> | null = null;
    try {
      if (practiceTime) {
        chart.applyOptions({
          localization: {
            timeFormatter: (time: Time) =>
              typeof time === "number" ? practiceTime.crosshair.get(time) ?? "" : "",
          },
          timeScale: {
            tickMarkFormatter: (time: Time) =>
              typeof time === "number" ? practiceTime.ticks.get(time) ?? "" : "",
          },
        });
      } else {
        chart.applyOptions({
          localization: {
            timeFormatter: null,
          },
          timeScale: {
            tickMarkFormatter: () => null,
          },
        });
      }
      series.applyOptions({
        priceFormat: {
          type: "price",
          precision: decimals,
          minMove: Number((1 / 10 ** decimals).toFixed(decimals)),
        },
      });
      series.setData(formatted);
      const times = formatted.map((c) => Number(c.time));
      const visibleTradeMarkers = tradeMarkers.flatMap((marker) => {
        const time = nearestBarTime(times, marker.time);
        return time === null ? [] : [{ ...marker, time }];
      });
      // Merge a same-bar or adjacent entry and exit so their labels do not overlap.
      const tradeGroups: typeof visibleTradeMarkers = [];
      const closeBars = Math.max(1, Math.ceil(times.length / 30));
      const used = new Set<number>();
      visibleTradeMarkers.forEach((marker, index) => {
        if (used.has(index)) return;
        const next = visibleTradeMarkers[index + 1];
        if (
          marker.kind === "entry" &&
          next?.kind === "exit" &&
          times.indexOf(next.time) - times.indexOf(marker.time) <= closeBars
        ) {
          used.add(index + 1);
          tradeGroups.push({ ...marker, text: marker.text + " → Exit" });
        } else {
          tradeGroups.push(marker);
        }
      });
      const combined: SeriesMarker<Time>[] = [
        ...aggregatedNews.map((marker): SeriesMarker<Time> => ({
          time: marker.time as UTCTimestamp,
          position: "aboveBar",
          shape: "circle",
          color:
            marker.impact === "high"
              ? chartNewsColors.high
              : marker.impact === "low"
                ? chartNewsColors.low
                : chartNewsColors.medium,
          text: marker.label,
        })),
        ...tradeGroups.map((marker): SeriesMarker<Time> => {
          const opening = marker.kind === "entry";
          const rising = marker.direction === "long";
          return {
            time: marker.time as UTCTimestamp,
            position: marker.direction === "long" ? (opening ? "belowBar" : "aboveBar") : opening ? "aboveBar" : "belowBar",
            shape: opening ? (marker.direction === "long" ? "arrowUp" : "arrowDown") : "square",
            color: theme === "light" ? (rising ? "#1d4ed8" : "#c2410c") : rising ? "#60a5fa" : "#fb923c",
            text: marker.text,
          };
        }),
      ].sort((x, y) => Number(x.time) - Number(y.time));
      if (combined.length > 0) markerPlugin = createSeriesMarkers(series, combined);
      created = priceLines.map((pl) =>
        series.createPriceLine({
          price: pl.price,
          color: pl.color,
          lineWidth: 2,
          lineStyle: pl.dashed ? LineStyle.Dashed : LineStyle.Solid,
          axisLabelVisible: true,
          title: pl.title,
        })
      );
      chart.timeScale().fitContent();
      chart.timeScale().applyOptions({ rightOffset: rightOffsetBars });
      setViewportTick((t) => t + 1);
    } catch {
      // ignore if chart was disposed during route transition
    }

    return () => {
      try {
        markerPlugin?.detach();
      } catch {
        // ignore if chart was disposed
      }
      for (const line of created) {
        try {
          series.removePriceLine(line);
        } catch {
          // ignore
        }
      }
    };
  }, [candles, priceLines, theme, decimals, rightOffsetBars, practiceTime, aggregatedNews, tradeMarkers, chartNewsColors]);

  // Coordinate converters (anchored to logical barIndex + price!)
  const toPixel = useCallback(
    (anchor: DrawingAnchor): PixelPoint | null => {
      void viewportTick;
      const chart = chartRef.current;
      const series = seriesRef.current;
      if (!chart || !series) return null;
      try {
        const x = chart.timeScale().logicalToCoordinate(anchor.barIndex as Logical);
        const y = series.priceToCoordinate(anchor.price);
        if (x === null || y === null) return null;
        return { x, y };
      } catch {
        return null;
      }
    },
    [viewportTick]
  );

  const toAnchor = useCallback((x: number, y: number): DrawingAnchor | null => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!chart || !series) return null;
    try {
      const logical = chart.timeScale().coordinateToLogical(x);
      const price = series.coordinateToPrice(y);
      if (logical === null || price === null || !Number.isFinite(price)) return null;
      return { barIndex: Number(logical), price: Number(price) };
    } catch {
      return null;
    }
  }, []);

  const getLocalPoint = (e: React.PointerEvent<SVGSVGElement>): PixelPoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!enableDrawing) return;
    const pt = getLocalPoint(e);
    const anchor = toAnchor(pt.x, pt.y);
    if (!anchor) return;

    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore synthetic touch */ }

    if (tool === "select") {
      // Check handles of selected drawing first
      if (selectedId) {
        const sel = drawings.find((d) => d.id === selectedId);
        if (sel) {
          const hIdx = hitTestHandle(sel, pt.x, pt.y, toPixel, 16);
          if (hIdx !== null) {
            dragRef.current = {
              mode: "handle",
              drawingId: sel.id,
              handleIndex: hIdx,
              startBar: anchor.barIndex,
              startPrice: anchor.price,
              original: sel,
            };
            return;
          }
        }
      }
      // Check body hit from topmost drawing
      for (let i = drawings.length - 1; i >= 0; i--) {
        if (hitTestDrawing(drawings[i], pt.x, pt.y, toPixel, 14)) {
          const hit = drawings[i];
          setSelectedId(hit.id);
          dragRef.current = {
            mode: "move",
            drawingId: hit.id,
            startBar: anchor.barIndex,
            startPrice: anchor.price,
            original: hit,
          };
          return;
        }
      }
      setSelectedId(null);
      return;
    }

    // Creating a new drawing
    const id = "drw-" + String(Date.now()) + "-" + String(Math.floor(Math.random() * 1000));
    if (tool === "hline") {
      const item: DrawingItem = {
        id,
        type: "hline",
        style: lineStyle,
        color,
        anchors: [anchor],
      };
      commitDrawings([...drawings, item]);
      setSelectedId(id);
      setTool("select");
      return;
    }

    if (tool === "path") {
      // Predicted path: freehand-style or multi-point drag polyline
      const newDraft: DrawingItem = {
        id,
        type: "path",
        style: lineStyle,
        color,
        anchors: [anchor, anchor],
      };
      updateDraft(newDraft);
      dragRef.current = {
        mode: "create",
        drawingId: id,
        startBar: anchor.barIndex,
        startPrice: anchor.price,
        original: newDraft,
      };
      return;
    }

    // 2-point tools: trendline, ray, zone, fib
    const newDraft: DrawingItem = {
      id,
      type: tool,
      style: lineStyle,
      color,
      anchors: [anchor, anchor],
    };
    updateDraft(newDraft);
    dragRef.current = {
      mode: "create",
      drawingId: id,
      startBar: anchor.barIndex,
      startPrice: anchor.price,
      original: newDraft,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const pt = getLocalPoint(e);
    const anchor = toAnchor(pt.x, pt.y);
    if (!anchor) return;

    if (drag.mode === "create") {
      const prev = draftRef.current;
      if (!prev) return;
      if (prev.type === "path") {
        const last = prev.anchors[prev.anchors.length - 1];
        if (Math.abs(anchor.barIndex - last.barIndex) >= 0.35 || prev.anchors.length === 2) {
          const nextAnchors =
            prev.anchors.length === 2 &&
            prev.anchors[0].barIndex === prev.anchors[1].barIndex
              ? [prev.anchors[0], anchor]
              : [...prev.anchors, anchor];
          updateDraft({ ...prev, anchors: nextAnchors });
        }
      } else {
        updateDraft({ ...prev, anchors: [prev.anchors[0], anchor] });
      }
      return;
    }

    if (drag.mode === "move") {
      const dBar = anchor.barIndex - drag.startBar;
      const dPrice = anchor.price - drag.startPrice;
      const moved = translateDrawing(drag.original, dBar, dPrice);
      updateDraft(moved);
      return;
    }

    if (drag.mode === "handle" && drag.handleIndex !== undefined) {
      const nextAnchors = drag.original.anchors.map((a, idx) =>
        idx === drag.handleIndex ? anchor : a
      );
      updateDraft({ ...drag.original, anchors: nextAnchors });
    }
  };

  const handlePointerUp = () => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;

    const currentDraft = draftRef.current;
    if (!currentDraft) return;

    if (drag.mode === "create") {
      const baseList =
        currentDraft.type === "path" ? drawings.filter((d) => d.type !== "path") : drawings;
      commitDrawings([...baseList, currentDraft]);
      setSelectedId(currentDraft.id);
      updateDraft(null);
      setTool("select");
      return;
    }

    const updated = drawings.map((d) => (d.id === currentDraft.id ? currentDraft : d));
    commitDrawings(updated);
    updateDraft(null);
  };

  const renderedItems = draft
    ? [...drawings.filter((d) => d.id !== draft.id), draft]
    : drawings;

  const toolsList: Array<{
    id: DrawingTool;
    label: string;
    shortcut: string;
    icon: typeof MousePointer2;
  }> = [
    { id: "select", label: "Select / Move", shortcut: "V", icon: MousePointer2 },
    { id: "trendline", label: "Trend Line", shortcut: "T", icon: TrendingUp },
    { id: "hline", label: "Horizontal S/R", shortcut: "H", icon: Minus },
    { id: "ray", label: "Ray", shortcut: "R", icon: ArrowUpRight },
    { id: "zone", label: "Zone", shortcut: "Z", icon: Square },
    { id: "fib", label: "Fib Retracement", shortcut: "F", icon: SlidersHorizontal },
    ...(enablePredictedPath
      ? [{ id: "path" as const, label: "Predicted Path", shortcut: "P", icon: Pencil }]
      : []),
  ];

  // Pointer overlay intercepts events when drawing OR when an item is selected / user clicks on overlay
  const overlayInteractive = enableDrawing && (tool !== "select" || drawings.length > 0);

  return (
    <div className="flex w-full flex-col gap-1.5">
      {/* Unified Hairline Chart Frame: TradingView-style vertical dock (desktop) / scroll strip (mobile) + Canvas */}
      <div
        className="relative flex w-full flex-col overflow-visible rounded-[var(--radius-md)] border sm:flex-row"
        style={{ borderColor: "var(--line)", background: "var(--chart-bg)" }}
      >
        {enableDrawing && (
          <div
            role="toolbar"
            aria-label="Chart drawing tools"
            className="relative z-20 flex shrink-0 flex-row items-center gap-1 overflow-x-auto border-b px-1.5 py-1.5 sm:w-11 sm:flex-col sm:overflow-visible sm:border-r sm:border-b-0 sm:px-1 sm:py-2"
            style={{ borderColor: "var(--line)", background: "var(--panel)" }}
          >
            {toolsList.map(({ id, label, shortcut, icon: Icon }) => {
              const active = tool === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-label={label}
                  aria-pressed={active}
                  title={label + " (" + shortcut + ")"}
                  onClick={() => {
                    setTool(id);
                    setStyleOpen(false);
                  }}
                  className="relative flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] border transition-colors"
                  style={{
                    background: active ? "var(--accent-soft)" : "transparent",
                    borderColor: active ? "var(--accent)" : "transparent",
                    color: active ? "var(--accent)" : "var(--text-soft)",
                  }}
                >
                  <Icon size={15} aria-hidden="true" />
                  <span
                    aria-hidden="true"
                    className="font-mono-num pointer-events-none absolute right-0.5 bottom-0 text-[8px] leading-none opacity-65"
                  >
                    {shortcut}
                  </span>
                </button>
              );
            })}

            <span
              className="mx-0.5 h-5 w-px shrink-0 sm:mx-0 sm:my-1 sm:h-px sm:w-6"
              style={{ background: "var(--line)" }}
            />

            {/* Compact Style & Color Popover Trigger */}
            <div className="relative shrink-0">
              <button
                type="button"
                aria-label="Line style and color"
                aria-expanded={styleOpen}
                title="Line style & color"
                onClick={() => setStyleOpen((v) => !v)}
                className="relative flex h-8 w-8 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] border transition-colors"
                style={{
                  background: styleOpen ? "var(--card-elevated)" : "transparent",
                  borderColor: styleOpen ? "var(--line-strong)" : "transparent",
                  color: "var(--text-soft)",
                }}
              >
                <Palette size={14} aria-hidden="true" />
                <span
                  aria-hidden="true"
                  className="absolute right-1 bottom-1 h-2 w-2 rounded-full border"
                  style={{ background: color, borderColor: "var(--panel)" }}
                />
              </button>

              {styleOpen && (
                <div
                  role="region"
                  aria-label="Drawing style and color options"
                  className="fixed left-3 z-30 mt-1 flex w-52 flex-col gap-2.5 rounded-[var(--radius-md)] border p-2.5 sm:absolute sm:top-0 sm:left-11 sm:mt-0"
                  style={{
                    background: "var(--panel)",
                    borderColor: "var(--line-strong)",
                    boxShadow: "var(--shadow-float)",
                  }}
                >
                  <div>
                    <div className="fx-eyebrow mb-1.5">Line Style</div>
                    <div className="grid grid-cols-3 gap-1" role="group" aria-label="Line style">
                      {(["solid", "dashed", "dotted"] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          aria-pressed={lineStyle === st}
                          onClick={() => {
                            setLineStyle(st);
                            if (selectedId) {
                              commitDrawings(
                                drawings.map((d) => (d.id === selectedId ? { ...d, style: st } : d))
                              );
                            }
                          }}
                          className="fx-btn px-1.5 py-1 text-[11px] capitalize"
                          style={{
                            background: lineStyle === st ? "var(--accent-soft)" : "var(--bg-subtle)",
                            borderColor: lineStyle === st ? "var(--accent)" : "var(--line)",
                            color: lineStyle === st ? "var(--accent)" : "var(--text-soft)",
                          }}
                        >
                          <GitCommitHorizontal size={10} aria-hidden="true" />
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="fx-eyebrow mb-1.5">Stroke Color</div>
                    <div className="flex items-center gap-1.5" role="group" aria-label="Drawing color">
                      {DRAWING_COLORS.map((c) => (
                        <button
                          key={c.value}
                          type="button"
                          aria-label={"Color " + c.name}
                          aria-pressed={color === c.value}
                          onClick={() => {
                            setColor(c.value);
                            if (selectedId) {
                              commitDrawings(
                                drawings.map((d) => (d.id === selectedId ? { ...d, color: c.value } : d))
                              );
                            }
                          }}
                          className="h-5 w-5 cursor-pointer rounded-full border-2"
                          style={{
                            background: c.value,
                            borderColor: color === c.value ? "var(--text)" : "transparent",
                          }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <span
              className="mx-0.5 h-5 w-px shrink-0 sm:mx-0 sm:my-1 sm:h-px sm:w-6"
              style={{ background: "var(--line)" }}
            />

            {/* Undo / Delete / Clear */}
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoState.past.length === 0}
              aria-label="Undo"
              title="Undo (Ctrl/Cmd+Z)"
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] border border-transparent transition-colors disabled:cursor-not-allowed disabled:opacity-35"
              style={{ color: "var(--text-soft)" }}
            >
              <Undo2 size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleDeleteSelected}
              disabled={!selectedId}
              aria-label="Delete"
              title="Delete selected (Del/Backspace)"
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] border border-transparent transition-colors disabled:cursor-not-allowed disabled:opacity-35"
              style={{ color: selectedId ? "var(--bad)" : "var(--text-soft)" }}
            >
              <Trash2 size={14} aria-hidden="true" />
            </button>
            {drawings.length > 0 &&
              (!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  aria-label="Clear All"
                  title="Clear all drawings"
                  className="font-mono-num flex h-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-xs)] border px-1.5 text-[10px] font-semibold sm:w-8 sm:px-0"
                  style={{ borderColor: "var(--line)", color: "var(--muted)" }}
                >
                  CLR
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    commitDrawings([]);
                    setSelectedId(null);
                    setConfirmClear(false);
                  }}
                  aria-label="Confirm Clear"
                  title={"Confirm clear " + String(drawings.length) + " drawings"}
                  className="font-mono-num flex h-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-xs)] border px-1.5 text-[10px] font-bold sm:w-8 sm:px-0"
                  style={{
                    borderColor: "var(--bad)",
                    background: "var(--bad-bg)",
                    color: "var(--bad)",
                  }}
                >
                  OK?
                </button>
              ))}
          </div>
        )}

        {/* Chart + Time/Price Anchored SVG Drawing Overlay */}
        <div
          className="relative min-w-0 flex-1 overflow-hidden"
          style={{ height, background: "var(--chart-bg)" }}
        >
          <div
            ref={containerRef}
            role="img"
            aria-label={ariaLabel}
            className="h-full w-full"
          />

        {enableDrawing && (
          <svg
            data-testid="drawing-overlay"
            width={svgSize.width}
            height={svgSize.height}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="absolute inset-0 z-10 h-full w-full touch-none"
            style={{
              pointerEvents: overlayInteractive ? "auto" : "none",
              cursor: tool === "select" ? "default" : "crosshair",
            }}
          >
            <rect
              x={0}
              y={0}
              width={svgSize.width}
              height={svgSize.height}
              fill="transparent"
              pointerEvents={overlayInteractive ? "all" : "none"}
            />
            {renderedItems.map((item) => {
              const pts = item.anchors.map(toPixel);
              if (pts.some((p) => p === null)) return null;
              const valid = pts as PixelPoint[];
              const dash = strokeDashArray(item.style);
              const isSelected = item.id === selectedId;

              return (
                <g key={item.id} data-drawing-id={item.id} data-drawing-type={item.type}>
                  {item.type === "hline" && valid.length >= 1 && (
                    <>
                      <line
                        x1={0}
                        y1={valid[0].y}
                        x2={svgSize.width}
                        y2={valid[0].y}
                        stroke={item.color}
                        strokeWidth={isSelected ? 2.6 : 1.9}
                        strokeDasharray={dash}
                      />
                      <text
                        x={8}
                        y={Math.max(12, valid[0].y - 5)}
                        fill={item.color}
                        fontSize={10}
                        fontFamily="ui-monospace, monospace"
                      >
                        S/R {item.anchors[0].price.toFixed(decimals)}
                      </text>
                    </>
                  )}

                  {item.type === "trendline" && valid.length >= 2 && (
                    <line
                      x1={valid[0].x}
                      y1={valid[0].y}
                      x2={valid[1].x}
                      y2={valid[1].y}
                      stroke={item.color}
                      strokeWidth={isSelected ? 2.8 : 2}
                      strokeDasharray={dash}
                    />
                  )}

                  {item.type === "ray" && valid.length >= 2 && (() => {
                    const dx = valid[1].x - valid[0].x;
                    const dy = valid[1].y - valid[0].y;
                    const scale = dx === 0 && dy === 0 ? 1 : 2400 / Math.max(1, Math.hypot(dx, dy));
                    return (
                      <line
                        x1={valid[0].x}
                        y1={valid[0].y}
                        x2={valid[0].x + dx * scale}
                        y2={valid[0].y + dy * scale}
                        stroke={item.color}
                        strokeWidth={isSelected ? 2.8 : 2}
                        strokeDasharray={dash}
                      />
                    );
                  })()}

                  {item.type === "zone" && valid.length >= 2 && (
                    <rect
                      x={Math.min(valid[0].x, valid[1].x)}
                      y={Math.min(valid[0].y, valid[1].y)}
                      width={Math.max(2, Math.abs(valid[1].x - valid[0].x))}
                      height={Math.max(2, Math.abs(valid[1].y - valid[0].y))}
                      fill={item.color}
                      fillOpacity={0.16}
                      stroke={item.color}
                      strokeWidth={isSelected ? 2.4 : 1.5}
                      strokeDasharray={dash}
                    />
                  )}

                  {item.type === "fib" && valid.length >= 2 && (() => {
                    const minX = Math.min(valid[0].x, valid[1].x);
                    const maxX = Math.max(valid[0].x, valid[1].x);
                    const p0 = item.anchors[0].price;
                    const p1 = item.anchors[1].price;
                    return (
                      <>
                        {FIB_LEVELS.map((lvl) => {
                          const lvlPrice = p0 + (p1 - p0) * lvl;
                          const lvlPt = toPixel({ barIndex: item.anchors[0].barIndex, price: lvlPrice });
                          if (!lvlPt) return null;
                          return (
                            <g key={lvl}>
                              <line
                                x1={minX}
                                y1={lvlPt.y}
                                x2={maxX}
                                y2={lvlPt.y}
                                stroke={item.color}
                                strokeWidth={lvl === 0.5 || lvl === 0.618 ? 1.8 : 1.1}
                                strokeDasharray={lvl === 0 || lvl === 1 ? undefined : "4 3"}
                                opacity={0.85}
                              />
                              <text
                                x={minX + 4}
                                y={lvlPt.y - 3}
                                fill={item.color}
                                fontSize={10}
                                fontFamily="ui-monospace, monospace"
                              >
                                {(lvl * 100).toFixed(1)}% ({lvlPrice.toFixed(decimals)})
                              </text>
                            </g>
                          );
                        })}
                      </>
                    );
                  })()}

                  {item.type === "path" && valid.length >= 2 && (
                    <>
                      <polyline
                        fill="none"
                        stroke={item.color}
                        strokeWidth={isSelected ? 3 : 2.4}
                        strokeDasharray={dash ?? "6 3"}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={valid.map((p) => p.x.toFixed(1) + "," + p.y.toFixed(1)).join(" ")}
                      />
                      <text
                        x={valid[valid.length - 1].x + 6}
                        y={valid[valid.length - 1].y - 6}
                        fill={item.color}
                        fontSize={10}
                        fontWeight="700"
                        fontFamily="ui-monospace, monospace"
                      >
                        PATH {item.anchors[item.anchors.length - 1].price.toFixed(decimals)}
                      </text>
                    </>
                  )}

                  {/* Touch-friendly endpoint handles */}
                  {(isSelected || item.type === "trendline" || item.type === "ray" || item.type === "path") &&
                    [valid[0], valid[valid.length - 1]].map((hp, hi) => (
                      <circle
                        key={hi}
                        cx={hp.x}
                        cy={hp.y}
                        r={isSelected ? 6.5 : 4}
                        fill="var(--card)"
                        stroke={item.color}
                        strokeWidth={2}
                      />
                    ))}
                </g>
              );
            })}
          </svg>
        )}
        </div>
      </div>

      {practiceTime && (
        <p className="m-0 text-[11px]" style={{ color: "var(--dim)" }}>
          Horizontal axis: bars relative to the cutoff (0). Negative bars are before the cutoff; positive bars are after it.
        </p>
      )}

      {/* Screen-reader chart summary & accessible list of drawings */}
      <p className="sr-only">{summaryText}</p>
      {aggregatedNews.length > 0 && (
        <ul className="sr-only" aria-label="News markers on chart timeline" data-testid="chart-news-list">
          {aggregatedNews.map((marker) => (
            <li key={marker.time}>
              {new Date(marker.time * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC —{" "}
              {marker.count} news {marker.count === 1 ? "item" : "items"}, highest impact {marker.impact}:{" "}
              {marker.headlines.join("; ")}
            </li>
          ))}
        </ul>
      )}
      {tradeMarkers.length > 0 && (
        <ul className="sr-only" aria-label="Trade markers on chart timeline" data-testid="chart-trade-list">
          {tradeMarkers.map((marker, index) => (
            <li key={marker.time + "-" + String(index)}>
              {new Date(marker.time * 1000).toISOString().slice(0, 10)} — {marker.text}
            </li>
          ))}
        </ul>
      )}
      {enableDrawing && drawings.length > 0 && (
        <ul className="sr-only" aria-label="Chart drawings list">
          {drawings.map((d) => (
            <li key={d.id}>
              {d.type} ({d.style}) at{" "}
              {d.anchors.map((a) => a.price.toFixed(decimals)).join(" to ")}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]" style={{ color: "var(--dim)" }}>
        <span>
          {enableDrawing
            ? "Time/price anchored drawings (" + String(drawings.length) + ") · Select tool to pan/zoom or drag handles"
            : "Interactive OHLC canvas · Drag to pan, scroll to zoom"}
        </span>
        <a
          href="https://www.tradingview.com/"
          target="_blank"
          rel="noreferrer"
          className="underline decoration-dotted hover:opacity-80"
        >
          Chart by TradingView Lightweight Charts (Apache-2.0)
        </a>
      </div>
    </div>
  );
}
