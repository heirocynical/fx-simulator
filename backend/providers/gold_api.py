"""Gold-API keyless spot precious metals provider (XAU, XAG, XPT)."""

from __future__ import annotations

from typing import Any

import httpx

from backend.config import TTL_LATEST_RATES
from backend.providers.base import (
    DiskCache,
    ProviderError,
    fetch_json_with_backoff,
    utc_now_iso,
)

GOLD_API_BASE = "https://api.gold-api.com/price"
SUPPORTED_METALS = ("XAU", "XAG", "XPT")


class GoldAPIProvider:
    name = "gold_api"
    url = f"{GOLD_API_BASE}/XAU"
    delay_note = (
        "Near-real-time spot precious metals quote via api.gold-api.com (few seconds delay)."
    )
    supports = ["latest_metals"]

    def __init__(self, cache: DiskCache | None = None) -> None:
        self.cache = cache or DiskCache()

    async def get_spot(
        self,
        symbol: str,
        client: httpx.AsyncClient | None = None,
    ) -> dict[str, Any]:
        sym = symbol.upper()
        if sym not in SUPPORTED_METALS:
            raise ProviderError(self.name, f"Unsupported metal symbol: {sym}")

        cache_key = f"spot:{sym}"
        cached = self.cache.get(self.name, cache_key)
        if cached is not None:
            return cached

        data, _ = await fetch_json_with_backoff(
            f"{GOLD_API_BASE}/{sym}", provider=self.name, client=client
        )
        price = data.get("price")
        if price is None:
            raise ProviderError(self.name, f"Missing price for {sym}")
        normalized = {
            "symbol": sym,
            "name": data.get("name", sym),
            "price_usd": float(price),
            "as_of": data.get("updatedAt") or utc_now_iso(),
        }
        self.cache.set(self.name, cache_key, normalized, TTL_LATEST_RATES)
        return normalized

    async def ping(self, client: httpx.AsyncClient | None = None) -> tuple[bool, float, str | None]:
        try:
            _, latency = await fetch_json_with_backoff(
                f"{GOLD_API_BASE}/XAU", provider=self.name, max_retries=1, client=client
            )
            return True, latency, None
        except Exception as exc:
            return False, 0.0, str(exc)
