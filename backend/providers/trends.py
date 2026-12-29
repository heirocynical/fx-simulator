"""Batched, cached daily closes used for optional rate changes and sparklines."""

from __future__ import annotations

import asyncio
import math
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import yfinance as yf

from backend.config import TTL_DAILY_HISTORY
from backend.providers.base import DiskCache, fetch_json_with_backoff
from backend.schemas import LatestRatesResponse

FRANKFURTER_V2 = "https://api.frankfurter.dev/v2/rates"
FRANKFURTER_V1 = "https://api.frankfurter.dev/v1"
SPARKLINE_POINTS = 30
FAILURE_TTL = 120
OVERALL_TIMEOUT = 12.0
METAL_TICKERS = {"XAU": "GC=F", "XAG": "SI=F", "XPT": "PL=F"}


def _valid(value: Any) -> float | None:
    try:
        f = float(value)
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) and f > 0 else None


def _download_metals(start: str, end: str) -> dict[str, list[list[Any]]]:
    df = yf.download(
        list(METAL_TICKERS.values()),
        start=start,
        end=(datetime.strptime(end, "%Y-%m-%d") + timedelta(days=1)).strftime("%Y-%m-%d"),
        interval="1d",
        progress=False,
        auto_adjust=False,
        threads=False,
        timeout=6,
    )
    if df is None or df.empty:
        raise RuntimeError("No daily metals data")
    closes = df["Close"]
    out: dict[str, list[list[Any]]] = {}
    for metal, ticker in METAL_TICKERS.items():
        if ticker not in closes:
            continue
        series = []
        for idx, raw in closes[ticker].items():
            value = _valid(raw)
            if value is not None:
                series.append([idx.strftime("%Y-%m-%d"), value])
        if series:
            out[metal] = series[-SPARKLINE_POINTS:]
    return out


def _sig(value: float) -> float:
    return float(f"{value:.8g}")


class TrendService:
    """One cached daily batch per data family serves any number of quotes."""

    def __init__(self, cache: DiskCache) -> None:
        self.cache = cache

    async def _frankfurter(self, client: httpx.AsyncClient | None) -> dict[str, Any]:
        cached = self.cache.get("trends", "frankfurter:USD")
        if cached is not None:
            return cached
        now = datetime.now(UTC)
        start = (now - timedelta(days=60)).strftime("%Y-%m-%d")
        end = now.strftime("%Y-%m-%d")
        series: dict[str, dict[str, float]] = {}

        def add(day: str, quote: str, raw: Any) -> None:
            value = _valid(raw)
            if value is not None:
                series.setdefault(quote, {})[day] = value

        try:
            data, _ = await fetch_json_with_backoff(
                FRANKFURTER_V2,
                provider="frankfurter",
                params={"base": "USD", "from": start, "to": end},
                timeout=6,
                max_retries=1,
                client=client,
            )
            if not isinstance(data, list):
                raise ValueError("Unexpected Frankfurter v2 response")
            for row in data:
                add(str(row["date"]), str(row["quote"]).upper(), row.get("rate"))
        except Exception:
            series.clear()

        if not series:
            try:
                data, _ = await fetch_json_with_backoff(
                    f"{FRANKFURTER_V1}/{start}..{end}",
                    provider="frankfurter",
                    params={"base": "USD"},
                    timeout=6,
                    max_retries=1,
                    client=client,
                )
                for day, rates in data.get("rates", {}).items():
                    for quote, raw in rates.items():
                        add(str(day), str(quote).upper(), raw)
            except Exception:
                series.clear()

        result = {
            q: [[d, values[d]] for d in sorted(values)[-SPARKLINE_POINTS:]]
            for q, values in series.items()
        }
        self.cache.set(
            "trends", "frankfurter:USD", result, TTL_DAILY_HISTORY if result else FAILURE_TTL
        )
        return result

    async def _metals(self) -> dict[str, Any]:
        cached = self.cache.get("trends", "yfinance:metals")
        if cached is not None:
            return cached
        now = datetime.now(UTC)
        start = (now - timedelta(days=60)).strftime("%Y-%m-%d")
        end = now.strftime("%Y-%m-%d")
        try:
            result: dict[str, Any] = await asyncio.wait_for(
                asyncio.to_thread(_download_metals, start, end), timeout=8
            )
        except Exception:
            result = {}
        self.cache.set(
            "trends", "yfinance:metals", result, TTL_DAILY_HISTORY if result else FAILURE_TTL
        )
        return result

    async def enrich(
        self,
        response: LatestRatesResponse,
        include: set[str],
        client: httpx.AsyncClient | None = None,
    ) -> LatestRatesResponse:
        need_metals = any(q.asset_class == "metal" for q in response.quotes)
        need_ff = any(q.asset_class == "fx" for q in response.quotes)

        async def none() -> dict[str, Any]:
            return {}

        ff_task = asyncio.create_task(self._frankfurter(client) if need_ff else none())
        metal_task = asyncio.create_task(self._metals() if need_metals else none())
        tasks = [ff_task, metal_task]
        try:
            await asyncio.wait(tasks, timeout=OVERALL_TIMEOUT)
        finally:
            for t in tasks:
                if not t.done():
                    t.cancel()

        def result(t: asyncio.Task) -> dict[str, Any]:
            if t.cancelled() or not t.done() or t.exception() is not None:
                return {}
            return t.result()

        ff = result(ff_task)
        metals = result(metal_task)
        if need_metals and not need_ff:
            missing = [q.base for q in response.quotes if q.asset_class == "metal"]
            if any(len(metals.get(m, [])) < 2 for m in missing):
                try:
                    ff = await asyncio.wait_for(self._frankfurter(client), timeout=6)
                except Exception:
                    ff = {}

        for q in response.quotes:
            values: list[float] = []
            source: str | None = None
            proxy = False
            if q.asset_class == "metal":
                fut = metals.get(q.base, [])
                if len(fut) >= 2:
                    values = [float(v) for _, v in fut]
                    source, proxy = "yfinance", True
                else:
                    spot = ff.get(q.base, [])
                    if len(spot) >= 2:
                        values = [1.0 / float(v) for _, v in spot]
                        source = "frankfurter"
            else:
                target = dict(ff.get(q.quote, [])) if q.quote != "USD" else None
                origin = dict(ff.get(q.base, [])) if q.base != "USD" else None
                if q.base == "USD":
                    values = [v for _, v in sorted((target or {}).items())]
                elif q.quote == "USD":
                    values = [1.0 / v for _, v in sorted((origin or {}).items())]
                elif target and origin:
                    values = [target[d] / origin[d] for d in sorted(target.keys() & origin.keys())]
                source = "frankfurter"
            values = values[-SPARKLINE_POINTS:]
            if len(values) < 2:
                continue
            prev, last = values[-2], values[-1]
            if "change" in include:
                q.change_24h = float(f"{last - prev:.8g}")
                q.change_pct_24h = round((last / prev - 1.0) * 100.0, 4)
            if "sparkline" in include:
                q.sparkline = [_sig(v) for v in values]
            q.sparkline_interval = "1d"
            q.sparkline_source = source
            q.sparkline_is_proxy = proxy
        return response
