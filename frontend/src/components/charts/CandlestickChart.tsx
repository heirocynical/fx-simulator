import { useEffect, useRef } from "react";
import {
  CandlestickSeries,
  ColorType,
  LineStyle,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import type { OhlcCandle } from "../../api/types";
import { useTheme } from "../../lib/themeContext";

export interface PriceLevelLine {
  price: number;
  title: string;
  color: string;
  dashed?: boolean;
}

interface CandlestickChartProps {
  candles: OhlcCandle[];
  height?: number;
  decimals?: number;
  priceLines?: PriceLevelLine[];
  ariaLabel: string;
  summaryText: string;
}

export function CandlestickChart({
  candles,
  height = 340,
  decimals = 4,
  priceLines = [],
  ariaLabel,
  summaryText,
}: CandlestickChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const { theme } = useTheme();

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const isLight = theme === "light";
    const bg = isLight ? "#ffffff" : "#0c1322";
    const textColor = isLight ? "#475569" : "#9eb0c9";
    const gridColor = isLight ? "#e2e8f0" : "#1b2840";
    const upColor = isLight ? "#047857" : "#34d399";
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
      rightPriceScale: {
        borderColor: gridColor,
      },
      timeScale: {
        borderColor: gridColor,
        timeVisible: true,
        secondsVisible: false,
      },
      crosshair: {
        vertLine: { color: isLight ? "#0f766e" : "#2dd4bf", width: 1, style: LineStyle.Dashed },
        horzLine: { color: isLight ? "#0f766e" : "#2dd4bf", width: 1, style: LineStyle.Dashed },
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

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          chart.applyOptions({ width: Math.floor(entry.contentRect.width) });
        }
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, [theme, height, decimals]);

  useEffect(() => {
    const series = seriesRef.current;
    const chart = chartRef.current;
    if (!series || !chart) return;

    const formatted = candles.map((c) => ({
      time: c.time as UTCTimestamp,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));

    series.setData(formatted);

    // Attach price lines (entry, exit, SL, TP, cutoff)
    const created = priceLines.map((pl) =>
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

    return () => {
      for (const line of created) {
        try {
          series.removePriceLine(line);
        } catch {
          // chart may already be disposed
        }
      }
    };
  }, [candles, priceLines, theme]);

  return (
    <div className="w-full">
      <div
        ref={containerRef}
        role="img"
        aria-label={ariaLabel}
        className="w-full overflow-hidden rounded-lg border"
        style={{ height, borderColor: "var(--line)", background: "var(--chart-bg)" }}
      />
      <p className="sr-only">{summaryText}</p>
      <div className="mt-1.5 flex items-center justify-between text-[11px]" style={{ color: "var(--dim)" }}>
        <span>Interactive OHLC canvas · Drag to pan, scroll to zoom</span>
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
