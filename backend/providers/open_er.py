"""Open ExchangeRate-API keyless provider for USD vs all world currencies."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import httpx

from backend.config import TTL_LATEST_RATES
from backend.providers.base import (
    DiskCache,
    ProviderError,
    fetch_json_with_backoff,
    utc_now_iso,
)

OPEN_ER_BASE = "https://open.er-api.com/v6/latest"


class OpenERProvider:
    name = "open_er_api"
    url = f"{OPEN_ER_BASE}/USD"
    delay_note = "Updated once daily on the free keyless tier (open.er-api.com)."
    supports = ["latest_fx_all_world"]

    def __init__(self, cache: DiskCache | None = None) -> None:
        self.cache = cache or DiskCache()

    async def get_latest(
        self,
        base: str = "USD",
        client: httpx.AsyncClient | None = None,
    ) -> dict[str, Any]:
        base = base.upper()
        cache_key = f"latest:{base}"
        cached = self.cache.get(self.name, cache_key)
        if cached is not None:
            return cached

        data, _ = await fetch_json_with_backoff(
            f"{OPEN_ER_BASE}/{base}", provider=self.name, client=client
        )
        if data.get("result") != "success" or "rates" not in data:
            raise ProviderError(
                self.name, f"Unexpected response for base={base}: {data.get('error-type', 'error')}"
            )

        ts_unix = data.get("time_last_update_unix")
        if isinstance(ts_unix, (int, float)):
            as_of = (
                datetime.fromtimestamp(ts_unix, tz=timezone.utc)
                .replace(microsecond=0)
                .isoformat()
                .replace("+00:00", "Z")
            )
        else:
            as_of = utc_now_iso()

        normalized = {
            "base": data.get("base_code", base),
            "as_of": as_of,
            "rates": {k.upper(): float(v) for k, v in data["rates"].items()},
        }
        self.cache.set(self.name, cache_key, normalized, TTL_LATEST_RATES)
        return normalized

    async def ping(self, client: httpx.AsyncClient | None = None) -> tuple[bool, float, str | None]:
        try:
            _, latency = await fetch_json_with_backoff(
                f"{OPEN_ER_BASE}/USD", provider=self.name, max_retries=1, client=client
            )
            return True, latency, None
        except Exception as exc:
            return False, 0.0, str(exc)
