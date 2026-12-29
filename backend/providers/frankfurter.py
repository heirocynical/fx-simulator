"""Frankfurter (ECB-based) daily fiat exchange rate provider."""

from __future__ import annotations

from typing import Any

import httpx

from backend.config import TTL_CURRENCIES, TTL_DAILY_HISTORY, TTL_LATEST_RATES
from backend.providers.base import (
    DiskCache,
    HistoryResult,
    ProviderError,
    fetch_json_with_backoff,
    utc_now_iso,
)

FRANKFURTER_BASE = "https://api.frankfurter.dev/v1"


class FrankfurterProvider:
    name = "frankfurter"
    url = FRANKFURTER_BASE
    delay_note = "Daily ECB reference rates published ~16:00 CET on European business days."
    supports = ["daily_history", "latest_fx", "currencies"]

    def __init__(self, cache: DiskCache | None = None) -> None:
        self.cache = cache or DiskCache()

    async def get_currencies(self, client: httpx.AsyncClient | None = None) -> dict[str, str]:
        cached = self.cache.get(self.name, "currencies")
        if cached is not None:
            return cached
        data, _ = await fetch_json_with_backoff(
            f"{FRANKFURTER_BASE}/currencies", provider=self.name, client=client
        )
        if not isinstance(data, dict) or not data:
            raise ProviderError(self.name, "Empty currencies payload")
        self.cache.set(self.name, "currencies", data, TTL_CURRENCIES)
        return data

    async def get_latest(
        self,
        base: str = "USD",
        symbols: list[str] | None = None,
        client: httpx.AsyncClient | None = None,
    ) -> dict[str, Any]:
        base = base.upper()
        sym_key = ",".join(sorted(s.upper() for s in symbols)) if symbols else "ALL"
        cache_key = f"latest:{base}:{sym_key}"
        cached = self.cache.get(self.name, cache_key)
        if cached is not None:
            return cached

        params: dict[str, Any] = {"base": base}
        if symbols:
            filtered = [s.upper() for s in symbols if s.upper() != base]
            if not filtered:
                return {"base": base, "date": utc_now_iso()[:10], "rates": {}}
            params["symbols"] = ",".join(filtered)

        data, _ = await fetch_json_with_backoff(
            f"{FRANKFURTER_BASE}/latest", provider=self.name, params=params, client=client
        )
        if "rates" not in data:
            raise ProviderError(self.name, "Missing 'rates' in Frankfurter latest response")
        self.cache.set(self.name, cache_key, data, TTL_LATEST_RATES)
        return data

    async def get_daily_history(
        self,
        base: str,
        quote: str,
        start: str,
        end: str,
        client: httpx.AsyncClient | None = None,
    ) -> HistoryResult:
        base, quote = base.upper(), quote.upper()
        cache_key = f"hist:{base}:{quote}:{start}:{end}"
        cached = self.cache.get(self.name, cache_key)
        if cached is None:
            url = f"{FRANKFURTER_BASE}/{start}..{end}"
            data, _ = await fetch_json_with_backoff(
                url,
                provider=self.name,
                params={"base": base, "symbols": quote},
                client=client,
            )
            rates_by_date = data.get("rates", {})
            if not rates_by_date:
                raise ProviderError(self.name, f"No historical rates for {base}{quote}")
            self.cache.set(self.name, cache_key, data, TTL_DAILY_HISTORY)
        else:
            data = cached
            rates_by_date = data.get("rates", {})

        bars: list[dict[str, Any]] = []
        for date_str in sorted(rates_by_date.keys()):
            val = rates_by_date[date_str].get(quote)
            if val is None:
                continue
            price = float(val)
            bars.append(
                {
                    "timestamp": f"{date_str}T00:00:00Z",
                    "open": price,
                    "high": price,
                    "low": price,
                    "close": price,
                    "volume": None,
                }
            )
        if not bars:
            raise ProviderError(self.name, f"No valid bars for {base}{quote}")
        as_of = bars[-1]["timestamp"]
        return HistoryResult(
            bars=bars,
            data_source=self.name,
            delayed=True,
            delay_note=(
                "Daily ECB reference close rates via Frankfurter (O=H=L=C snapshot; "
                "no intraday range)."
            ),
            as_of=as_of,
            is_proxy=False,
        )

    async def ping(self, client: httpx.AsyncClient | None = None) -> tuple[bool, float, str | None]:
        try:
            _, latency = await fetch_json_with_backoff(
                f"{FRANKFURTER_BASE}/latest",
                provider=self.name,
                params={"base": "USD", "symbols": "EUR"},
                max_retries=1,
                client=client,
            )
            return True, latency, None
        except Exception as exc:
            return False, 0.0, str(exc)
