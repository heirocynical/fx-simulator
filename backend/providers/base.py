"""Base types, disk cache with TTL, and HTTP retry/backoff helpers for market data providers."""

from __future__ import annotations

import asyncio
import hashlib
import json
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx

from backend.config import (
    BACKOFF_BASE_SECONDS,
    CACHE_DIR,
    HTTP_TIMEOUT_SECONDS,
    MAX_RETRIES,
)


class ProviderError(RuntimeError):
    """Raised when a market data provider fails to return valid data."""

    def __init__(self, provider: str, message: str, status_code: int | None = None) -> None:
        super().__init__(f"[{provider}] {message}")
        self.provider = provider
        self.status_code = status_code


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


class DiskCache:
    """Simple JSON on-disk cache with per-entry TTL."""

    def __init__(self, cache_dir: Path | None = None) -> None:
        self.cache_dir = cache_dir or CACHE_DIR
        self.cache_dir.mkdir(parents=True, exist_ok=True)

    def _path_for(self, namespace: str, key: str) -> Path:
        digest = hashlib.sha256(f"{namespace}:{key}".encode()).hexdigest()[:32]
        ns_dir = self.cache_dir / namespace
        ns_dir.mkdir(parents=True, exist_ok=True)
        return ns_dir / f"{digest}.json"

    def get(self, namespace: str, key: str) -> Any | None:
        path = self._path_for(namespace, key)
        if not path.exists():
            return None
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return None
        expires_at = payload.get("expires_at", 0)
        if time.time() > expires_at:
            return None
        return payload.get("value")

    def set(self, namespace: str, key: str, value: Any, ttl_seconds: int) -> None:
        path = self._path_for(namespace, key)
        payload = {
            "cached_at": time.time(),
            "expires_at": time.time() + ttl_seconds,
            "value": value,
        }
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(payload), encoding="utf-8")
        tmp.replace(path)


async def fetch_json_with_backoff(
    url: str,
    provider: str,
    params: dict[str, Any] | None = None,
    timeout: float = HTTP_TIMEOUT_SECONDS,
    max_retries: int = MAX_RETRIES,
    client: httpx.AsyncClient | None = None,
) -> tuple[Any, float]:
    """Perform an HTTP GET for JSON with timeout, rate-limit handling, and exponential backoff.

    Returns (parsed_json, latency_ms).
    """
    owns_client = client is None
    http = client or httpx.AsyncClient(timeout=timeout, follow_redirects=True)
    last_exc: Exception | None = None
    try:
        for attempt in range(max_retries):
            t0 = time.perf_counter()
            try:
                resp = await http.get(url, params=params, headers={"Accept": "application/json"})
                latency_ms = (time.perf_counter() - t0) * 1000.0
                if resp.status_code == 200:
                    return resp.json(), round(latency_ms, 2)
                if resp.status_code in (429, 500, 502, 503, 504):
                    retry_after = resp.headers.get("Retry-After")
                    delay = (
                        float(retry_after)
                        if retry_after and retry_after.isdigit()
                        else BACKOFF_BASE_SECONDS * (2**attempt)
                    )
                    last_exc = ProviderError(
                        provider, f"HTTP {resp.status_code} from {url}", resp.status_code
                    )
                    if attempt < max_retries - 1:
                        await asyncio.sleep(min(delay, 5.0))
                        continue
                    raise last_exc
                raise ProviderError(
                    provider,
                    f"HTTP {resp.status_code} from {url}: {resp.text[:160]}",
                    resp.status_code,
                )
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                last_exc = ProviderError(provider, f"Network error calling {url}: {exc}")
                if attempt < max_retries - 1:
                    await asyncio.sleep(BACKOFF_BASE_SECONDS * (2**attempt))
                    continue
                raise last_exc from exc
            except ValueError as exc:
                raise ProviderError(provider, f"Invalid JSON from {url}: {exc}") from exc
        raise last_exc or ProviderError(provider, f"Failed calling {url}")
    finally:
        if owns_client:
            await http.aclose()


@dataclass
class HistoryResult:
    bars: list[dict[str, Any]]
    data_source: str
    delayed: bool
    delay_note: str
    as_of: str
    is_proxy: bool = False
    proxy_note: str | None = None
