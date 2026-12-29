import type { BacktestRequest } from "../api/types";

// Metals are priced per troy ounce, so one unit is worth far more than one unit of most currencies.
const METAL_UNITS: Record<string, number> = {
  XAUUSD: 10,
  XAGUSD: 500,
  XPTUSD: 10,
};

export function isMetalPair(pair: string | undefined): boolean {
  return Boolean(pair && pair in METAL_UNITS);
}

export function defaultPositionSize(pair: string | undefined): number {
  return (pair && METAL_UNITS[pair]) || 10000;
}

export function estimatedMargin(req: BacktestRequest, price: number | undefined): number | null {
  if (!price || !Number.isFinite(price)) return null;
  const pair = req.pair ?? "EURUSD";
  const units = req.position_size ?? 10000;
  const leverage = req.leverage ?? 1;
  const notional = pair.startsWith("USD") ? units : price * units;
  return notional / leverage;
}
