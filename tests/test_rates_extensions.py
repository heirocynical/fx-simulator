"""Tests for all-instrument quotes and optional daily change and sparkline data."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pandas as pd
import pytest
import respx
from fastapi.testclient import TestClient

from backend.main import app
from backend.providers.base import DiskCache
from backend.providers.registry import FALLBACK_CURRENCY_NAMES, MarketDataService

V2 = "https://api.frankfurter.dev/v2/rates"


@pytest.fixture
def api(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    svc = MarketDataService(DiskCache(tmp_path / "cache"))
    monkeypatch.setattr(app.state, "market", svc, raising=False)
    return TestClient(app), svc


@pytest.fixture
def feeds(monkeypatch: pytest.MonkeyPatch):
    calls: dict = {"metals": [], "fail_metals": False}

    def download(tickers, **kwargs):
        calls["metals"].append(list(tickers))
        if calls["fail_metals"]:
            raise RuntimeError("yahoo down")
        dates = pd.date_range("2026-11-10", periods=35, freq="D")
        data = {}
        for t in tickers:
            data[("Close", t)] = [100.0 + i for i in range(35)]
        df = pd.DataFrame(data, index=dates)
        df.columns = pd.MultiIndex.from_tuples(df.columns)
        return df

    monkeypatch.setattr("backend.providers.trends.yf.download", download)
    with respx.mock(assert_all_called=False) as mock:
        mock.get("https://open.er-api.com/v6/latest/USD").respond(
            200,
            json={
                "result": "success",
                "base_code": "USD",
                "time_last_update_unix": 1798502551,
                "rates": {
                    **{code: 2.0 for code in FALLBACK_CURRENCY_NAMES},
                    "USD": 1,
                    "ALL": 90.0,
                    "AED": 3.67,
                    "AUD": 1.5,
                    "CAD": 1.4,
                    "CHF": 0.8,
                    "EUR": 0.9,
                    "GBP": 0.8,
                    "JPY": 150.0,
                    "MXN": 18.0,
                    "NZD": 1.7,
                    "SEK": 9.5,
                    "ZWL": 10.0,
                },
            },
        )
        mock.get("https://api.frankfurter.dev/v1/currencies").respond(
            200, json={"EUR": "Euro", "JPY": "Japanese Yen", "SEK": "Swedish Krona"}
        )
        for m, p in (("XAU", 3500.0), ("XAG", 40.0), ("XPT", 1400.0)):
            mock.get(f"https://api.gold-api.com/price/{m}").respond(
                200, json={"price": p, "updatedAt": "2026-12-29T16:00:00Z"}
            )
        today = datetime.now(UTC).date()
        rows = []
        for i in range(35):
            day = (today - timedelta(days=34 - i)).isoformat()
            for q, base_rate in (("EUR", 1.0), ("JPY", 150.0), ("ALL", 90.0)):
                rows.append(
                    {"date": day, "base": "USD", "quote": q, "rate": base_rate * (1 + i / 1000)}
                )
            rows.append({"date": day, "base": "USD", "quote": "XAU", "rate": 0.0003})
        calls["v2"] = mock.get(V2).respond(200, json=rows)
        calls["mock"] = mock
        yield calls


@pytest.mark.parametrize("value", ["ALL", "all", "All", " all "])
def test_all_symbols_returns_every_instrument(api, feeds, value: str) -> None:
    client, _ = api
    instruments = client.get("/api/instruments").json()["instruments"]
    res = client.get("/api/rates/latest", params={"symbols": value})
    assert res.status_code == 200
    quotes = res.json()["quotes"]
    codes = [q["base"] if q["asset_class"] == "metal" else q["quote"] for q in quotes]
    expected = [i["base"] if i["base"] != "USD" else i["quote"] for i in instruments]
    assert codes == expected
    assert {"ALL", "AED", "XAU", "XAG", "XPT"} <= set(codes)
    assert len(codes) == len(set(codes))
    assert not feeds["v2"].called
    assert feeds["metals"] == []


def test_default_and_explicit_symbols_unchanged(api, feeds) -> None:
    client, _ = api
    default = client.get("/api/rates/latest").json()["quotes"]
    assert [q["pair"] for q in default] == [
        "USDEUR",
        "USDGBP",
        "USDJPY",
        "USDCHF",
        "USDCAD",
        "USDAUD",
        "USDNZD",
        "USDMXN",
        "XAUUSD",
        "XAGUSD",
        "XPTUSD",
    ]
    for q in default:
        assert q["change_24h"] is None
        assert q["change_pct_24h"] is None
        assert q["sparkline"] is None
        assert q["sparkline_interval"] is None
    explicit = client.get("/api/rates/latest?symbols=USDALL,EUR").json()["quotes"]
    assert [q["pair"] for q in explicit] == ["USDALL", "USDEUR"]
    assert not feeds["v2"].called


def test_include_change_and_sparkline_is_batched_and_cached(api, feeds) -> None:
    client, _ = api
    res = client.get("/api/rates/latest?symbols=ALL&include=change,sparkline")
    assert res.status_code == 200
    q = {x["pair"]: x for x in res.json()["quotes"]}
    eur = q["USDEUR"]
    prev, last = 1 + 33 / 1000, 1 + 34 / 1000
    assert eur["change_24h"] == pytest.approx(last - prev, abs=1e-6)
    assert eur["change_pct_24h"] == pytest.approx((last / prev - 1) * 100, abs=1e-3)
    assert len(eur["sparkline"]) == 30
    assert eur["sparkline"][-1] == pytest.approx(last)
    assert eur["sparkline_interval"] == "1d"
    assert eur["sparkline_source"] == "frankfurter"
    assert eur["sparkline_is_proxy"] is False

    gold = q["XAUUSD"]
    assert gold["change_24h"] == pytest.approx(1.0)
    assert gold["change_pct_24h"] == pytest.approx(100 / 133, abs=1e-3)
    assert gold["sparkline_source"] == "yfinance"
    assert gold["sparkline_is_proxy"] is True

    for field in ("change_24h", "change_pct_24h", "sparkline", "sparkline_interval"):
        assert q["USDZWL"][field] is None

    client.get("/api/rates/latest?symbols=EUR,XAU&include=change,sparkline")
    assert feeds["v2"].call_count == 1
    assert len(feeds["metals"]) == 1
    assert set(feeds["metals"][0]) == {"GC=F", "SI=F", "PL=F"}
    json.dumps(res.json(), allow_nan=False)


def test_include_can_request_each_part_separately(api, feeds) -> None:
    client, _ = api
    change = client.get("/api/rates/latest?symbols=EUR&include=change").json()["quotes"][0]
    assert change["change_24h"] is not None and change["sparkline"] is None
    spark = client.get("/api/rates/latest?symbols=EUR&include=sparkline").json()["quotes"][0]
    assert spark["sparkline"] and spark["change_24h"] is None
    assert spark["sparkline_interval"] == "1d"
    assert feeds["metals"] == []
    bad = client.get("/api/rates/latest?symbols=EUR&include=unknown")
    assert bad.status_code == 422


def test_trend_fallbacks_and_failures_keep_quotes(api, feeds) -> None:
    client, _ = api
    mock = feeds["mock"]
    feeds["v2"].respond(503)
    feeds["fail_metals"] = True
    today = datetime.now(UTC).date()
    d1, d2 = (today - timedelta(days=1)).isoformat(), today.isoformat()
    fallback = mock.get(url__regex=r"https://api\.frankfurter\.dev/v1/\d{4}-.*").respond(
        200, json={"base": "USD", "rates": {d1: {"EUR": 0.8}, d2: {"EUR": 0.72}}}
    )
    res = client.get("/api/rates/latest?symbols=EUR,XAU&include=change,sparkline")
    assert res.status_code == 200
    q = {x["pair"]: x for x in res.json()["quotes"]}
    assert fallback.called
    assert q["USDEUR"]["change_24h"] == pytest.approx(-0.08)
    assert q["USDEUR"]["change_pct_24h"] == pytest.approx(-10.0)
    assert q["XAUUSD"]["rate"] == 3500.0
    assert q["XAUUSD"]["sparkline"] is None

    # Failures are cached briefly instead of repeating slow upstream calls.
    count = feeds["v2"].call_count
    client.get("/api/rates/latest?symbols=EUR,XAU&include=change,sparkline")
    assert feeds["v2"].call_count == count


def test_non_usd_base_and_metal_trend_fallback(api, feeds) -> None:
    client, svc = api
    mock = feeds["mock"]
    mock.get("https://open.er-api.com/v6/latest/EUR").respond(
        200,
        json={
            "result": "success",
            "base_code": "EUR",
            "time_last_update_unix": 1798502551,
            "rates": {"USD": 1.1, "JPY": 165.0, "EUR": 1},
        },
    )
    feeds["fail_metals"] = True
    res = client.get("/api/rates/latest?base=EUR&symbols=all&include=change,sparkline")
    assert res.status_code == 200
    q = {x["pair"]: x for x in res.json()["quotes"]}
    assert "EURUSD" in q and "EURJPY" in q and "XAUUSD" in q
    assert "EUREUR" not in q
    assert q["EURUSD"]["sparkline"][0] == pytest.approx(1 / 1.005)
    assert q["EURJPY"]["sparkline"][-1] == pytest.approx(150.0)
    assert q["XAUUSD"]["sparkline_source"] == "frankfurter"
    assert q["XAUUSD"]["sparkline"][-1] == pytest.approx(1 / 0.0003, rel=1e-4)
    assert q["XAUUSD"]["sparkline_is_proxy"] is False


def test_all_falls_back_to_supported_frankfurter_currencies(api, feeds) -> None:
    client, _ = api
    mock = feeds["mock"]
    mock.get("https://open.er-api.com/v6/latest/USD").respond(404)

    def latest(request: httpx.Request) -> httpx.Response:
        raw = request.url.params.get("symbols")
        symbols = raw.split(",") if raw else ["EUR", "JPY"]
        if any(s not in ("EUR", "JPY") for s in symbols):
            return httpx.Response(404, json={"message": "not found"})
        return httpx.Response(
            200, json={"base": "USD", "date": "2026-12-29", "rates": {s: 2.0 for s in symbols}}
        )

    mock.get("https://api.frankfurter.dev/v1/latest").mock(side_effect=latest)
    res = client.get("/api/rates/latest?symbols=ALL")
    assert res.status_code == 200
    pairs = [q["pair"] for q in res.json()["quotes"]]
    assert pairs == ["USDEUR", "USDJPY", "XAUUSD", "XAGUSD", "XPTUSD"]
