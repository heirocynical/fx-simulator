"""Unit tests for market data providers, disk caching, and fallbacks (network mocked)."""

from __future__ import annotations

import asyncio
from pathlib import Path

import httpx
import pytest
import respx

from backend.providers.base import DiskCache, ProviderError
from backend.providers.frankfurter import FRANKFURTER_BASE, FrankfurterProvider
from backend.providers.gold_api import GOLD_API_BASE
from backend.providers.open_er import OPEN_ER_BASE
from backend.providers.registry import MarketDataService
from backend.providers.yfinance_provider import resolve_yf_symbol


def test_resolve_yf_symbol_metals_proxies() -> None:
    ticker, is_proxy, note = resolve_yf_symbol("XAUUSD")
    assert ticker == "GC=F"
    assert is_proxy is True
    assert note is not None and "Futures" in note

    ticker_fx, is_proxy_fx, note_fx = resolve_yf_symbol("EURUSD")
    assert ticker_fx == "EURUSD=X"
    assert is_proxy_fx is False
    assert note_fx is None


@respx.mock
def test_frankfurter_and_disk_cache(tmp_path: Path) -> None:
    route = respx.get(f"{FRANKFURTER_BASE}/latest").mock(
        return_value=httpx.Response(
            200,
            json={"amount": 1.0, "base": "USD", "date": "2026-12-29", "rates": {"EUR": 0.9379}},
        )
    )
    cache = DiskCache(tmp_path / "cache")
    provider = FrankfurterProvider(cache)

    r1 = asyncio.run(provider.get_latest("USD", ["EUR"]))
    r2 = asyncio.run(provider.get_latest("USD", ["EUR"]))
    assert r1["rates"]["EUR"] == pytest.approx(0.9379)
    assert r2 == r1
    # Second call served from disk cache -> only 1 HTTP request
    assert route.call_count == 1


@respx.mock
def test_open_er_and_gold_api_providers(tmp_path: Path) -> None:
    respx.get(f"{OPEN_ER_BASE}/USD").mock(
        return_value=httpx.Response(
            200,
            json={
                "result": "success",
                "base_code": "USD",
                "time_last_update_unix": 1798502551,
                "rates": {"EUR": 0.9379, "JPY": 162.79},
            },
        )
    )
    respx.get(f"{GOLD_API_BASE}/XAU").mock(
        return_value=httpx.Response(
            200,
            json={
                "symbol": "XAU",
                "name": "Gold",
                "price": 3561.62,
                "updatedAt": "2026-12-29T16:00:00Z",
            },
        )
    )

    cache = DiskCache(tmp_path / "cache")
    svc = MarketDataService(cache)
    res = asyncio.run(svc.get_latest_rates("USD", ["EUR", "JPY", "XAU"]))

    by_pair = {q.pair: q for q in res.quotes}
    assert by_pair["USDEUR"].rate == pytest.approx(0.9379)
    assert by_pair["USDEUR"].data_source == "open_er_api"
    assert by_pair["USDJPY"].rate == pytest.approx(162.79)
    assert by_pair["XAUUSD"].rate == pytest.approx(3561.62)
    assert by_pair["XAUUSD"].data_source == "gold_api"
    assert res.delayed is True
    assert res.simulated is False


@respx.mock
def test_latest_rates_fallback_to_frankfurter(tmp_path: Path) -> None:
    # open.er-api returns 503 -> must fall back to Frankfurter
    respx.get(f"{OPEN_ER_BASE}/USD").mock(return_value=httpx.Response(503, text="down"))
    respx.get(f"{FRANKFURTER_BASE}/latest").mock(
        return_value=httpx.Response(
            200,
            json={"amount": 1.0, "base": "USD", "date": "2026-12-29", "rates": {"EUR": 0.938}},
        )
    )
    svc = MarketDataService(DiskCache(tmp_path / "cache"))
    res = asyncio.run(svc.get_latest_rates("USD", ["EUR"]))
    assert len(res.quotes) == 1
    assert res.quotes[0].data_source == "frankfurter"
    assert res.quotes[0].rate == pytest.approx(0.938)


@respx.mock
def test_daily_history_fallback_when_yfinance_fails(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    svc = MarketDataService(DiskCache(tmp_path / "cache"))

    async def fail_yf(*args, **kwargs):
        raise ProviderError("yfinance", "simulated outage")

    monkeypatch.setattr(svc.yfinance, "get_history", fail_yf)
    respx.get(f"{FRANKFURTER_BASE}/2026-12-01..2026-12-05").mock(
        return_value=httpx.Response(
            200,
            json={
                "base": "EUR",
                "rates": {
                    "2026-12-01": {"USD": 1.061},
                    "2026-12-02": {"USD": 1.064},
                    "2026-12-03": {"USD": 1.062},
                },
            },
        )
    )

    hist = asyncio.run(
        svc.get_history("EURUSD", interval="1d", start="2026-12-01", end="2026-12-05")
    )
    assert hist.data_source == "frankfurter"
    assert len(hist.bars) == 3
    assert hist.bars[0]["close"] == pytest.approx(1.061)
