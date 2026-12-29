"""GDELT background refresh, throttling, retry, and fallback behavior."""

from __future__ import annotations

import asyncio
import io
import json
import time
import zipfile
from pathlib import Path

import httpx
import pytest
import respx

from backend.news import service as svc_mod
from backend.news.providers import GDELT_URL, parse_gdelt_bulk
from backend.news.service import NewsService
from backend.providers.base import DiskCache
from tests.test_news import GDELT, mock_all


@pytest.fixture
def service(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> NewsService:
    for var in ("FINNHUB_API_KEY", "ALPHAVANTAGE_API_KEY", "NEWSAPI_KEY"):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setattr(svc_mod, "GDELT_MIN_INTERVAL", 0.0)
    monkeypatch.setattr(svc_mod, "GDELT_BACKOFF_BASE", 0.0)
    monkeypatch.setattr(svc_mod, "GDELT_GRACE", 0.05)
    return NewsService(DiskCache(tmp_path / "cache"))


def bulk_zip() -> bytes:
    row = [""] * 27
    row[0] = "20261229174500-0"
    row[1] = "20261229174500"
    row[3] = "example.com"
    row[4] = "https://example.com/bullion"
    row[26] = "<PAGE_TITLE>Gold and bullion prices rise as dollar weakens</PAGE_TITLE>"
    other = list(row)
    other[4] = "https://example.com/music"
    other[26] = "<PAGE_TITLE>Local orchestra announces winter concerts</PAGE_TITLE>"
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("data.gkg.csv", "\t".join(row) + "\n" + "\t".join(other) + "\n")
    return buf.getvalue()


def test_parse_gdelt_bulk_keeps_relevant_headlines() -> None:
    items = parse_gdelt_bulk(bulk_zip())
    assert len(items) == 1
    assert items[0].published_at == "2026-12-29T17:45:00Z"
    assert "XAU" in items[0].instruments
    assert items[0].provider == "gdelt"


@respx.mock
def test_slow_gdelt_does_not_block_and_finishes_in_background(service: NewsService) -> None:
    async def run() -> None:
        release = asyncio.Event()

        async def slow(request: httpx.Request) -> httpx.Response:
            await release.wait()
            return httpx.Response(200, json=GDELT)

        mock_all(respx.mock)
        route = respx.get(GDELT_URL).mock(side_effect=slow)
        first = await asyncio.wait_for(service.get_news(limit=200), timeout=3)
        assert first.items
        assert {p.provider: p.status for p in first.providers}["gdelt"] == "refreshing"
        second = await service.get_news(limit=200)
        assert second.items
        started = [c for c in respx.calls if c.request.url.host == "api.gdeltproject.org"]
        assert len(started) <= 1
        await asyncio.sleep(0)
        assert not service._gdelt_task.done()
        release.set()
        await service.wait_for_gdelt()
        assert route.call_count == 1
        await service.wait_for_gdelt()
        third = await service.get_news(source="gdelt")
        assert {p.provider: p.status for p in third.providers}["gdelt"] == "ok"
        assert len(third.items) == 2

    asyncio.run(run())


@respx.mock
def test_single_combined_query_and_spacing(
    service: NewsService, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(svc_mod, "GDELT_MIN_INTERVAL", 6.0)
    starts: list[float] = []

    async def sleep(delay: float) -> None:
        starts.append(delay)

    async def run() -> None:
        mock_all(respx.mock)
        route = respx.get(GDELT_URL).respond(200, json=GDELT)
        await service.get_news()
        await service.wait_for_gdelt()
        assert route.call_count == 1
        query = route.calls[0].request.url.params["query"]
        assert "central bank" in query and "gold" in query and "platinum" in query
        monkeypatch.setattr(svc_mod.asyncio, "sleep", sleep)
        await service.get_news(refresh=True)
        await service.wait_for_gdelt()
        # A forced refresh must not bypass GDELT throttling or its longer cache.
        assert route.call_count == 1
        service.expire_for_test("gdelt")
        await service.get_news()
        await service.wait_for_gdelt()
        assert route.call_count == 2
        assert any(5.0 <= d <= 6.0 for d in starts)

    asyncio.run(run())


@respx.mock
def test_gdelt_retries_with_jittered_backoff(service: NewsService, monkeypatch) -> None:
    monkeypatch.setattr(svc_mod, "GDELT_BACKOFF_BASE", 6.0)
    monkeypatch.setattr(svc_mod.random, "uniform", lambda a, b: b)
    delays: list[float] = []

    async def sleep(delay: float) -> None:
        delays.append(delay)

    async def run() -> None:
        mock_all(respx.mock)
        route = respx.get(GDELT_URL).mock(
            side_effect=[httpx.Response(429), httpx.Response(200, json=GDELT)]
        )
        monkeypatch.setattr(svc_mod.asyncio, "sleep", sleep)
        await service.get_news()
        await service.wait_for_gdelt()
        assert route.call_count == 2
        assert delays and delays[0] > 6.0
        assert service.cache.get("news", "gdelt:fresh")["data"]

    asyncio.run(run())


@respx.mock
def test_gdelt_failure_uses_bulk_fallback(service: NewsService) -> None:
    async def run() -> None:
        mock_all(respx.mock, failing={"gdelt"})
        respx.get(svc_mod.GDELT_LASTUPDATE).respond(
            200,
            text="100 md5 http://data.gdeltproject.org/gdeltv2/20261229174500.gkg.csv.zip\n",
        )
        respx.get("https://data.gdeltproject.org/gdeltv2/20261229174500.gkg.csv.zip").respond(
            200, content=bulk_zip()
        )
        await service.get_news()
        await service.wait_for_gdelt()
        out = await service.get_news(source="gdelt")
        assert [i.title for i in out.items] == ["Gold and bullion prices rise as dollar weakens"]

    asyncio.run(run())


@respx.mock
def test_gdelt_cache_lasts_longer_and_expired_data_is_served(service: NewsService) -> None:
    async def run() -> None:
        mock_all(respx.mock)
        await service.get_news()
        await service.wait_for_gdelt()
        fresh = json.loads(service.cache._path_for("news", "gdelt:fresh").read_text())
        stale = json.loads(service.cache._path_for("news", "gdelt:stale").read_text())
        assert fresh["expires_at"] - time.time() > svc_mod.NEWS_TTL
        assert stale["expires_at"] - time.time() > 7 * 86400

        service.expire_for_test("gdelt")
        route = respx.get(GDELT_URL).respond(429)
        respx.get(svc_mod.GDELT_LASTUPDATE).respond(404)
        out = await service.get_news(source="gdelt")
        assert len(out.items) == 2
        await service.wait_for_gdelt()
        out = await service.get_news(source="gdelt")
        assert len(out.items) == 2
        assert {p.provider: p.status for p in out.providers}["gdelt"] == "stale"
        calls = route.call_count
        await service.get_news(refresh=True)
        await service.wait_for_gdelt()
        assert route.call_count == calls

    asyncio.run(run())
