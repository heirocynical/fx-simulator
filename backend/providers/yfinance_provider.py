"""Yahoo Finance (yfinance) provider for intraday/daily FX and metals futures proxies."""

from __future__ import annotations

import asyncio
import time
from datetime import datetime, timedelta, timezone
from typing import Any

import pandas as pd
import yfinance as yf

from backend.config import TTL_DAILY_HISTORY, TTL_INTRADAY_HISTORY
from backend.providers.base import DiskCache, HistoryResult, ProviderError, utc_now_iso

METAL_PROXIES: dict[str, tuple[str, str]] = {
    "XAUUSD": ("GC=F", "COMEX Gold Futures (GC=F) proxy via Yahoo Finance — not spot XAU."),
    "XAGUSD": ("SI=F", "COMEX Silver Futures (SI=F) proxy via Yahoo Finance — not spot XAG."),
    "XPTUSD": ("PL=F", "NYMEX Platinum Futures (PL=F) proxy via Yahoo Finance — not spot XPT."),
}

# Yahoo Finance intraday lookback caps
INTRADAY_MAX_DAYS: dict[str, int] = {
    "5m": 58,
    "15m": 58,
    "1h": 720,
}


def resolve_yf_symbol(pair: str) -> tuple[str, bool, str | None]:
    """Map canonical 6-char pair (e.g. EURUSD, XAUUSD) to Yahoo Finance ticker."""
    clean = pair.upper().replace("/", "")
    if clean in METAL_PROXIES:
        ticker, note = METAL_PROXIES[clean]
        return ticker, True, note
    return f"{clean}=X", False, None


def _flatten_columns(df: pd.DataFrame) -> pd.DataFrame:
    if isinstance(df.columns, pd.MultiIndex):
        df = df.copy()
        df.columns = [str(col[0]) for col in df.columns]
    return df


def _download_sync(ticker: str, start: str, end: str, interval: str) -> pd.DataFrame:
    # yfinance end date is exclusive for daily data; add 1 day when daily
    end_dt = datetime.strptime(end, "%Y-%m-%d").replace(tzinfo=timezone.utc)
    if interval == "1d":
        end_param = (end_dt + timedelta(days=1)).strftime("%Y-%m-%d")
    else:
        end_param = (end_dt + timedelta(days=1)).strftime("%Y-%m-%d")

    df = yf.download(
        ticker,
        start=start,
        end=end_param,
        interval=interval,
        progress=False,
        auto_adjust=False,
        threads=False,
    )
    return df


class YFinanceProvider:
    name = "yfinance"
    url = "https://finance.yahoo.com"
    delay_note = (
        "Delayed ~15 min via Yahoo Finance; metals OHLC uses futures proxies (GC=F, SI=F, PL=F)."
    )
    supports = ["intraday_history", "daily_history", "metals_history"]

    def __init__(self, cache: DiskCache | None = None) -> None:
        self.cache = cache or DiskCache()

    async def get_history(
        self,
        pair: str,
        interval: str = "1d",
        start: str | None = None,
        end: str | None = None,
    ) -> HistoryResult:
        clean = pair.upper().replace("/", "")
        ticker, is_proxy, proxy_note = resolve_yf_symbol(clean)

        now_utc = datetime.now(timezone.utc)
        end_str = end or now_utc.strftime("%Y-%m-%d")
        if start is None:
            default_days = 365 if interval == "1d" else min(30, INTRADAY_MAX_DAYS.get(interval, 30))
            start_str = (now_utc - timedelta(days=default_days)).strftime("%Y-%m-%d")
        else:
            start_str = start

        # Enforce Yahoo Finance intraday lookback caps gracefully
        if interval in INTRADAY_MAX_DAYS:
            max_days = INTRADAY_MAX_DAYS[interval]
            min_start = (now_utc - timedelta(days=max_days)).strftime("%Y-%m-%d")
            if start_str < min_start:
                start_str = min_start

        cache_key = f"hist:{ticker}:{interval}:{start_str}:{end_str}"
        cached = self.cache.get(self.name, cache_key)
        if cached is not None:
            return HistoryResult(**cached)

        try:
            df = await asyncio.to_thread(_download_sync, ticker, start_str, end_str, interval)
        except Exception as exc:
            raise ProviderError(self.name, f"yfinance download failed for {ticker}: {exc}") from exc

        if df is None or df.empty:
            raise ProviderError(
                self.name, f"No OHLC data returned for {ticker} ({interval}, {start_str}..{end_str})"
            )

        df = _flatten_columns(df).dropna(subset=["Open", "High", "Low", "Close"])
        if df.empty:
            raise ProviderError(self.name, f"All OHLC rows were NaN for {ticker}")

        bars: list[dict[str, Any]] = []
        for idx, row in df.iterrows():
            ts = pd.Timestamp(idx)
            if ts.tzinfo is None:
                ts = ts.tz_localize("UTC")
            else:
                ts = ts.tz_convert("UTC")
            vol_val = row.get("Volume")
            volume = None if vol_val is None or pd.isna(vol_val) else float(vol_val)
            bars.append(
                {
                    "timestamp": ts.strftime("%Y-%m-%dT%H:%M:%SZ"),
                    "open": round(float(row["Open"]), 6),
                    "high": round(float(row["High"]), 6),
                    "low": round(float(row["Low"]), 6),
                    "close": round(float(row["Close"]), 6),
                    "volume": volume,
                }
            )

        as_of = bars[-1]["timestamp"] if bars else utc_now_iso()
        delay_note = (
            f"Delayed ~15 min via Yahoo Finance. {proxy_note}"
            if is_proxy and proxy_note
            else "Delayed ~15 min via Yahoo Finance."
        )
        result = HistoryResult(
            bars=bars,
            data_source=self.name,
            delayed=True,
            delay_note=delay_note,
            as_of=as_of,
            is_proxy=is_proxy,
            proxy_note=proxy_note,
        )
        ttl = TTL_DAILY_HISTORY if interval == "1d" else TTL_INTRADAY_HISTORY
        self.cache.set(self.name, cache_key, result.__dict__, ttl)
        return result

    async def ping(self) -> tuple[bool, float, str | None]:
        t0 = time.perf_counter()
        try:
            now = datetime.now(timezone.utc)
            start = (now - timedelta(days=5)).strftime("%Y-%m-%d")
            end = now.strftime("%Y-%m-%d")
            df = await asyncio.to_thread(_download_sync, "EURUSD=X", start, end, "1d")
            latency = round((time.perf_counter() - t0) * 1000.0, 2)
            if df is None or df.empty:
                return False, latency, "Empty dataframe for EURUSD=X"
            return True, latency, None
        except Exception as exc:
            return False, round((time.perf_counter() - t0) * 1000.0, 2), str(exc)
