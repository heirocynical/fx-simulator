"""Market news API: provider parsing, tagging, dedupe, filters, and fallbacks."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path

import pytest
import respx
from fastapi.testclient import TestClient

from backend.main import app
from backend.news import service as news_service
from backend.news.classify import classify, sentiment_hint
from backend.news.providers import (
    CALENDAR_NEXT_URL,
    CALENDAR_URL,
    GDELT_LASTUPDATE,
    GDELT_URL,
    RSS_FEEDS,
    parse_calendar,
    parse_feed,
    parse_gdelt,
    parse_keyed,
)
from backend.news.service import NewsService, dedupe
from backend.providers.base import DiskCache

KEY_VARS = ("FINNHUB_API_KEY", "ALPHAVANTAGE_API_KEY", "NEWSAPI_KEY")
FEED = {f.provider: f for f in RSS_FEEDS}

RSS_FED = """<?xml version="1.0" encoding="utf-8" ?>
<rss version="2.0"><channel><title>FRB</title>
<item><title>Federal Reserve issues FOMC statement</title>
<link>https://www.federalreserve.gov/newsevents/pressreleases/monetary20261209a.htm</link>
<description>The Committee decided to lower the target range.</description>
<pubDate>Wed, 9 Dec 2026 19:00:00 GMT</pubDate></item>
<item><title>Minutes of the Board discount rate meetings</title>
<link>https://www.federalreserve.gov/newsevents/pressreleases/monetary20261201a.htm</link>
<description><![CDATA[<p>Minutes &amp; details.</p>]]></description>
<pubDate>Tue, 1 Dec 2026 19:00:00 GMT</pubDate></item>
</channel></rss>"""

RSS_ECB = """<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0"><channel><title>ECB</title>
<item><title>Monetary policy decisions</title>
<link>https://www.ecb.europa.eu/press/pr/date/2026/html/x.en.html</link>
<pubDate>Thu, 17 Dec 2026 14:15:00 +0100</pubDate></item>
</channel></rss>"""

RSS_SNB = """<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:dc="http://purl.org/dc/elements/1.1/" version="2.0"><channel>
<item><title>2026-12-10 - Monetary policy assessment of 10 December 2026</title>
<link>https://www.snb.ch/en/publications/communication/press-releases/2026/pre_20261210</link>
<dc:date>2026-12-10T08:30:00Z</dc:date></item>
</channel></rss>"""

RDF_BOC = """<?xml version="1.0"?>
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
 xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">
<channel rdf:about="https://www.bankofcanada.ca/"><title>Press</title></channel>
<item rdf:about="https://www.bankofcanada.ca/2026/12/fad/">
<title>Bank of Canada raises the policy rate by 25 basis points</title>
<link>https://www.bankofcanada.ca/2026/12/fad/</link>
<description>The Bank of Canada today increased its target for the overnight rate.</description>
<dc:date>2026-12-09T09:47:11+00:00</dc:date></item>
</rdf:RDF>"""

GDELT = {
    "articles": [
        {
            "url": "https://example.com/gold-falls?utm_source=x",
            "title": "Gold falls as dollar strengthens",
            "seendate": "20261229T110000Z",
            "domain": "example.com",
            "language": "English",
        },
        {
            "url": "https://example.org/oil",
            "title": "Oil prices jump after OPEC+ output cut",
            "seendate": "20261229T100000Z",
            "domain": "example.org",
            "language": "English",
        },
    ]
}

CALENDAR = [
    {
        "title": "CPI m/m",
        "country": "USD",
        "date": "2026-12-30T08:30:00-05:00",
        "impact": "High",
        "forecast": "0.3%",
        "previous": "0.2%",
    },
    {
        "title": "Bank Holiday",
        "country": "JPY",
        "date": "2026-12-31T19:00:00-05:00",
        "impact": "Holiday",
        "forecast": "",
        "previous": "",
    },
    {
        "title": "Flash GDP q/q",
        "country": "EUR",
        "date": "2026-12-29T05:00:00-05:00",
        "impact": "Medium",
        "forecast": "0.2%",
        "previous": "0.1%",
        "actual": "0.3%",
    },
]


def _rss_for(provider: str) -> str:
    return {
        "fed": RSS_FED,
        "ecb": RSS_ECB,
        "snb": RSS_SNB,
        "boc": RDF_BOC,
    }.get(
        provider,
        RSS_FED.replace("federalreserve.gov", provider + ".example")
        .replace("<title>Federal", f"<title>{provider.upper()} weekly bulletin: Federal")
        .replace("<title>Minutes", f"<title>{provider.upper()} research digest: Minutes")
        .replace("<title>Federal", f"<title>{provider.upper()} Federal")
        .replace("<title>Minutes", f"<title>{provider.upper()} Minutes"),
    )


@pytest.fixture
def news(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    for var in KEY_VARS:
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setattr(news_service, "GDELT_MIN_INTERVAL", 0.0)
    monkeypatch.setattr(news_service, "GDELT_BACKOFF_BASE", 0.0)
    monkeypatch.setattr(news_service, "GDELT_GRACE", 5.0)
    service = NewsService(DiskCache(tmp_path / "cache"))
    monkeypatch.setattr(app.state, "news", service, raising=False)
    return TestClient(app), service


def mock_all(router: respx.MockRouter, failing: set[str] | None = None) -> None:
    failing = failing or set()
    for feed in RSS_FEEDS:
        route = router.get(feed.url)
        if feed.provider in failing:
            route.respond(503)
        else:
            route.respond(200, text=_rss_for(feed.provider))
    gdelt = router.get(GDELT_URL)
    router.get(GDELT_LASTUPDATE).respond(404)
    if "gdelt" in failing:
        gdelt.respond(429, text="Please limit requests")
    else:
        gdelt.respond(200, json=GDELT)
    router.get(CALENDAR_NEXT_URL).respond(404, text="Not Found")
    cal = router.get(CALENDAR_URL)
    if "forexfactory" in failing:
        cal.respond(429, text="Too many requests")
    else:
        cal.respond(200, json=CALENDAR)


# --- parsing -----------------------------------------------------------------


def test_parse_rss_fed_normalizes_items() -> None:
    items = parse_feed(RSS_FED, FEED["fed"])
    assert len(items) == 2
    first = items[0]
    assert first.title == "Federal Reserve issues FOMC statement"
    assert first.published_at == "2026-12-09T19:00:00Z"
    assert first.source == FEED["fed"].name
    assert first.summary == "The Committee decided to lower the target range."
    assert items[1].summary == "Minutes & details."


def test_parse_rss_converts_offsets_and_dc_dates() -> None:
    assert parse_feed(RSS_ECB, FEED["ecb"])[0].published_at == "2026-12-17T13:15:00Z"
    snb = parse_feed(RSS_SNB, FEED["snb"])[0]
    assert snb.published_at == "2026-12-10T08:30:00Z"
    assert snb.currencies == ["CHF"]


def test_parse_rdf_feed() -> None:
    items = parse_feed(RDF_BOC, FEED["boc"])
    assert len(items) == 1
    assert items[0].published_at == "2026-12-09T09:47:11Z"
    assert "CAD" in items[0].currencies


def test_parse_gdelt_artlist() -> None:
    items = parse_gdelt(GDELT)
    assert [i.published_at for i in items] == ["2026-12-29T11:00:00Z", "2026-12-29T10:00:00Z"]
    assert items[0].source == "example.com"
    assert items[0].summary is None
    assert "XAU" in items[0].instruments


def test_parse_calendar_converts_to_utc_and_maps_impact() -> None:
    events = parse_calendar(CALENDAR)
    cpi = next(e for e in events if e.title == "CPI m/m")
    assert cpi.time_utc == "2026-12-30T13:30:00Z"
    assert cpi.time_iso == "2026-12-30T08:30:00-05:00"
    assert cpi.currency == "USD"
    assert cpi.impact == "high"
    assert cpi.actual is None
    holiday = next(e for e in events if e.title == "Bank Holiday")
    assert holiday.impact == "holiday"
    gdp = next(e for e in events if e.title == "Flash GDP q/q")
    assert (gdp.impact, gdp.actual) == ("med", "0.3%")


@pytest.mark.parametrize(
    ("provider", "payload", "title", "published"),
    [
        (
            "finnhub",
            [
                {
                    "headline": "Dollar gains after payrolls",
                    "summary": "The dollar rose.",
                    "source": "Reuters",
                    "url": "https://finnhub.example/a",
                    "datetime": 1798542000,
                }
            ],
            "Dollar gains after payrolls",
            "2026-12-29T11:00:00Z",
        ),
        (
            "alphavantage",
            {
                "feed": [
                    {
                        "title": "Yen slides",
                        "summary": "The yen weakened.",
                        "source": "Example",
                        "url": "https://av.example/a",
                        "time_published": "20261229T110000",
                    }
                ]
            },
            "Yen slides",
            "2026-12-29T11:00:00Z",
        ),
        (
            "newsapi",
            {
                "status": "ok",
                "articles": [
                    {
                        "title": "ECB holds rates",
                        "description": "No change.",
                        "source": {"name": "Example"},
                        "url": "https://news.example/a",
                        "publishedAt": "2026-12-29T11:00:00Z",
                    }
                ],
            },
            "ECB holds rates",
            "2026-12-29T11:00:00Z",
        ),
    ],
)
def test_parse_keyed_providers(provider, payload, title, published) -> None:
    items = parse_keyed(provider, payload)
    assert items[0].title == title
    assert items[0].published_at == published
    assert items[0].provider == provider


def test_summary_is_truncated_to_about_300_chars() -> None:
    long = RSS_FED.replace("The Committee decided to lower the target range.", "word " * 200)
    summary = parse_feed(long, FEED["fed"])[0].summary
    assert summary is not None and len(summary) <= 301 and summary.endswith("…")


# --- tagging, impact, sentiment ---------------------------------------------


@pytest.mark.parametrize(
    ("text", "currency"),
    [
        ("Powell signals patience", "USD"),
        ("FOMC minutes released", "USD"),
        ("Lagarde speaks in Frankfurt", "EUR"),
        ("ECB holds rates", "EUR"),
        ("BoJ Governor Ueda hints at hike", "JPY"),
        ("Bank of England holds Bank Rate", "GBP"),
        ("SNB cuts rates", "CHF"),
        ("RBA keeps cash rate steady", "AUD"),
        ("Bank of Canada raises policy rate", "CAD"),
    ],
)
def test_central_bank_keywords_map_to_currencies(text: str, currency: str) -> None:
    assert currency in classify(text).currencies


def test_commodity_keywords_map_to_instruments() -> None:
    gold = classify("Bullion demand rises")
    assert "XAU" in gold.instruments and gold.category == "commodities"
    oil = classify("Crude oil prices surge")
    assert {"CAD", "NOK"} <= set(oil.currencies)
    iron = classify("Iron ore exports climb")
    assert "AUD" in iron.currencies
    pair = classify("EUR/USD steadies before data")
    assert "EURUSD" in pair.instruments and {"EUR", "USD"} <= set(pair.currencies)


@pytest.mark.parametrize(
    ("text", "category"),
    [
        ("US CPI inflation cools", "inflation"),
        ("Nonfarm payrolls beat forecasts", "jobs"),
        ("Euro zone GDP growth stalls", "growth"),
        ("New tariffs announced on imports", "trade"),
        ("Sanctions imposed after invasion", "geopolitics"),
        ("Stocks tumble in risk-off session", "risk_sentiment"),
        ("Fed announces rate decision", "central_bank"),
        ("Museum opens new wing", "other"),
    ],
)
def test_category_rules(text: str, category: str) -> None:
    assert classify(text).category == category


@pytest.mark.parametrize(
    ("text", "impact"),
    [
        ("Federal Reserve issues FOMC statement", "high"),
        ("US CPI rises more than expected", "high"),
        ("Nonfarm payrolls jump", "high"),
        ("War escalates in region", "high"),
        ("US imposes new sanctions", "high"),
        ("ECB's Lagarde speech on outlook", "med"),
        ("Retail sales edge up", "med"),
        ("Museum opens new wing", "low"),
    ],
)
def test_impact_rules(text: str, impact: str) -> None:
    result = classify(text)
    assert result.impact == impact
    if impact == "low":
        assert result.impact_reason is None
    else:
        assert result.impact_reason


def test_sentiment_hint_is_labeled_heuristic() -> None:
    up = sentiment_hint("Dollar rallies and gains strongly")
    down = sentiment_hint("Euro slumps and weakens on fears")
    assert up.score > 0 and down.score < 0
    assert up.heuristic is True


# --- dedupe ------------------------------------------------------------------


def test_dedupe_by_normalized_url_and_near_duplicate_titles() -> None:
    base = parse_gdelt(GDELT)
    dup_url = base[0].model_copy(update={"url": "https://EXAMPLE.com/gold-falls/?utm_medium=y"})
    dup_title = base[0].model_copy(
        update={"url": "https://other.example/x", "title": "Gold falls as the dollar strengthens!"}
    )
    out = dedupe([*base, dup_url, dup_title])
    assert len(out) == 2


# --- endpoints ---------------------------------------------------------------


@respx.mock
def test_news_endpoint_aggregates_sorts_and_reports_providers(news) -> None:
    client, _ = news
    mock_all(respx.mock)
    res = client.get("/api/news?limit=100")
    assert res.status_code == 200
    data = res.json()
    assert data["count"] == len(data["items"]) > 0
    ranks = {"high": 0, "med": 1, "low": 2}
    order = [(ranks[i["impact"]], i["published_at"]) for i in data["items"]]
    assert [r for r, _ in order] == sorted(r for r, _ in order)
    for rank in (0, 1, 2):
        times = [t for r, t in order if r == rank]
        assert times == sorted(times, reverse=True)
    filtered = client.get("/api/news?since=2020-01-01&limit=100").json()["items"]
    times = [i["published_at"] for i in filtered]
    assert times == sorted(times, reverse=True)
    item = data["items"][0]
    for field in (
        "id",
        "title",
        "source",
        "source_url",
        "url",
        "published_at",
        "summary",
        "instruments",
        "currencies",
        "category",
        "impact",
        "impact_reason",
        "sentiment_hint",
        "provider",
    ):
        assert field in item
    assert item["sentiment_hint"]["heuristic"] is True
    assert data["data_source"] and data["as_of"] and "delayed" in data
    assert {p["provider"] for p in data["providers"]} >= {"gdelt", "fed", "ecb", "boe"}
    assert all(p["status"] != "skipped" for p in data["providers"] if p["provider"] == "fed")
    ids = [i["id"] for i in data["items"]]
    assert len(ids) == len(set(ids))


@respx.mock
def test_news_filters(news) -> None:
    client, _ = news
    mock_all(respx.mock)
    jpy = client.get("/api/news?instrument=JPY&limit=100").json()["items"]
    assert jpy and all("JPY" in i["currencies"] for i in jpy)
    eur = client.get("/api/news?instrument=EURUSD&limit=100").json()["items"]
    assert eur and all({"EUR", "USD"} & set(i["currencies"]) for i in eur)
    xau = client.get("/api/news?instrument=XAUUSD&limit=100").json()["items"]
    assert xau and all("XAU" in i["instruments"] or "USD" in i["currencies"] for i in xau)
    fed = client.get("/api/news?source=fed&limit=100").json()["items"]
    assert fed and all(i["provider"] == "fed" for i in fed)
    high = client.get("/api/news?impact=high&limit=100").json()["items"]
    assert high and all(i["impact"] == "high" for i in high)
    cb = client.get("/api/news?category=central_bank&limit=100").json()["items"]
    assert cb and all(i["category"] == "central_bank" for i in cb)
    q = client.get("/api/news?q=gold&limit=100").json()["items"]
    assert q and all("gold" in (i["title"] + (i["summary"] or "")).lower() for i in q)
    since = client.get("/api/news?since=2026-12-20T00:00:00Z&limit=100").json()["items"]
    assert since and all(i["published_at"] >= "2026-12-20T00:00:00Z" for i in since)
    assert len(client.get("/api/news?limit=2").json()["items"]) == 2
    assert client.get("/api/news?impact=huge").status_code == 422
    assert client.get("/api/news?category=weather").status_code == 422


@respx.mock
def test_failed_provider_returns_partial_results(news) -> None:
    client, _ = news
    mock_all(respx.mock, failing={"gdelt", "boe"})
    res = client.get("/api/news?limit=100")
    assert res.status_code == 200
    data = res.json()
    assert data["items"]
    status = {p["provider"]: p for p in data["providers"]}
    assert status["gdelt"]["status"] == "error" and status["gdelt"]["error"]
    assert status["boe"]["status"] == "error"
    assert status["fed"]["status"] == "ok"


@respx.mock
def test_all_providers_failing_returns_502(news) -> None:
    client, _ = news
    mock_all(respx.mock, failing={f.provider for f in RSS_FEEDS} | {"gdelt"})
    assert client.get("/api/news").status_code == 502


@respx.mock
def test_keyed_providers_skipped_without_env(news, monkeypatch) -> None:
    client, _ = news
    mock_all(respx.mock)
    finn = respx.mock.get("https://finnhub.io/api/v1/news").respond(200, json=[])
    av = respx.mock.get("https://www.alphavantage.co/query").respond(200, json={"feed": []})
    napi = respx.mock.get("https://newsapi.org/v2/everything").respond(
        200, json={"status": "ok", "articles": []}
    )
    data = client.get("/api/news").json()
    status = {p["provider"]: p["status"] for p in data["providers"]}
    assert status["finnhub"] == status["alphavantage"] == status["newsapi"] == "disabled"
    assert not finn.called and not av.called and not napi.called

    sources = client.get("/api/news/sources").json()
    keyed = {s["provider"]: s for s in sources["sources"] if s["requires_key"]}
    assert set(keyed) == {"finnhub", "alphavantage", "newsapi"}
    assert all(s["enabled"] is False for s in keyed.values())

    monkeypatch.setenv("FINNHUB_API_KEY", "test-placeholder")
    client.get("/api/news?refresh=true")
    assert finn.called


@respx.mock
def test_results_are_cached_between_requests(news) -> None:
    client, _ = news
    mock_all(respx.mock)
    client.get("/api/news")
    calls = respx.mock.calls.call_count
    client.get("/api/news")
    assert respx.mock.calls.call_count == calls


@respx.mock
def test_calendar_endpoint_filters(news) -> None:
    client, _ = news
    mock_all(respx.mock)
    res = client.get("/api/news/calendar")
    assert res.status_code == 200
    data = res.json()
    assert data["count"] == 3
    times = [e["time_utc"] for e in data["events"]]
    assert times == sorted(times)
    usd = client.get("/api/news/calendar?currency=usd").json()["events"]
    assert [e["currency"] for e in usd] == ["USD"]
    high = client.get("/api/news/calendar?impact=high").json()["events"]
    assert [e["title"] for e in high] == ["CPI m/m"]
    assert client.get("/api/news/calendar?impact=huge").status_code == 422


@respx.mock
def test_calendar_serves_stale_cache_when_rate_limited(news) -> None:
    client, service = news
    mock_all(respx.mock)
    assert client.get("/api/news/calendar").status_code == 200
    service.expire_for_test("forexfactory")
    respx.mock.get(CALENDAR_URL).respond(429, text="Too many requests")
    res = client.get("/api/news/calendar")
    assert res.status_code == 200
    assert res.json()["count"] == 3
    assert res.json()["stale"] is True


@respx.mock
def test_sources_lists_attribution(news) -> None:
    client, _ = news
    mock_all(respx.mock)
    data = client.get("/api/news/sources").json()
    names = {s["provider"] for s in data["sources"]}
    assert {"gdelt", "fed", "ecb", "boe", "boj", "snb", "rba", "boc", "forexfactory"} <= names
    assert all(s["attribution"] and s["homepage"] for s in data["sources"])
    assert data["disclaimer"]


def test_stable_ids() -> None:
    a = parse_gdelt(GDELT)[0]
    b = parse_gdelt(GDELT)[0]
    assert a.id == b.id and len(a.id) >= 12
    assert datetime.fromisoformat(a.published_at.replace("Z", "+00:00")).tzinfo == UTC


def test_news_fixtures_match_schema() -> None:
    from backend import schemas
    from backend.config import FIXTURES_DIR

    for name, model in (
        ("news.json", schemas.NewsResponse),
        ("news_calendar.json", schemas.CalendarResponse),
        ("news_sources.json", schemas.NewsSourcesResponse),
    ):
        schemas_data = json.loads((FIXTURES_DIR / name).read_text(encoding="utf-8"))
        model.model_validate(schemas_data)
