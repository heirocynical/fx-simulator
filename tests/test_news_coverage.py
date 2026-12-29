"""Additional market news feeds, metals tagging, routine filtering, and response labels."""

from __future__ import annotations

import pytest
import respx

from backend.news.classify import classify
from tests.test_news import RSS_FED, mock_all, news  # noqa: F401


@pytest.mark.parametrize(
    ("text", "metals"),
    [
        ("Bullion demand increases", {"XAU"}),
        ("Precious metals steady", {"XAU", "XAG", "XPT"}),
        ("LBMA publishes vault figures", {"XAU", "XAG"}),
        ("COMEX inventories fall", {"XAU", "XAG"}),
        ("Silver prices rise", {"XAG"}),
        ("Platinum supply tightens", {"XPT"}),
        ("Palladium exports drop", {"XPD"}),
        ("Goldman Sachs publishes outlook", set()),
    ],
)
def test_wider_metals_tagging(text: str, metals: set[str]) -> None:
    result = classify(text)
    found = set(result.instruments) & {"XAU", "XAG", "XPT", "XPD"}
    assert found == metals


@respx.mock
def test_gold_filter_returns_gold_items(news) -> None:  # noqa: F811
    client, _ = news
    mock_all(respx.mock)
    res = client.get("/api/news?instrument=XAU")
    assert res.status_code == 200
    items = res.json()["items"]
    assert items and all("XAU" in i["instruments"] for i in items)


@respx.mock
def test_additional_market_feeds_have_attribution(news) -> None:  # noqa: F811
    client, _ = news
    mock_all(respx.mock)
    sources = {s["provider"]: s for s in client.get("/api/news/sources").json()["sources"]}
    for provider in ("cnbc_markets", "cnbc_economy", "silver_institute"):
        assert sources[provider]["enabled"]
        assert sources[provider]["attribution"]
    assert "ambiguous" in sources["cnbc_markets"]["terms_note"].lower()
    for provider in ("yahoo_finance", "marketwatch", "fxstreet", "investinglive"):
        assert not sources[provider]["enabled"]


ROUTINE_TITLES = [
    "Minutes of the Standards Advisory Panel - November 2026",
    "Quarterly Schedule of Outright Purchases of Japanese Government Bonds",
    "Results of BIS International Locational Banking Statistics",
    "Speech by a Bank official on the history of art",
    "Bank of Canada appoints new board member",
]


def rss(titles: list[str]) -> str:
    rows = []
    for n, title in enumerate(titles):
        rows.append(
            f"<item><title>{title}</title><link>https://example.net/item/{n}</link>"
            f"<description/><pubDate>Tue, 29 Dec 2026 1{n % 10}:00:00 GMT</pubDate></item>"
        )
    return "<rss version='2.0'><channel>" + "".join(rows) + "</channel></rss>"


@respx.mock
def test_routine_items_hidden_by_default_and_important_news_first(news) -> None:  # noqa: F811
    from backend.news.providers import RSS_FEEDS

    client, _ = news
    mock_all(respx.mock)
    for feed in RSS_FEEDS:
        respx.get(feed.url).respond(200, text="<rss><channel/></rss>")
    from backend.news.providers import GDELT_URL

    respx.get(GDELT_URL).respond(200, json={"articles": []})
    fed = next(f for f in RSS_FEEDS if f.provider == "fed")
    titles = ["Museum opens regional gallery", "Federal Reserve issues FOMC statement"]
    respx.get(fed.url).respond(200, text=rss(titles + ROUTINE_TITLES))

    default = client.get("/api/news").json()["items"]
    assert [i["title"] for i in default] == [
        "Federal Reserve issues FOMC statement",
        "Museum opens regional gallery",
    ]
    assert all(not i["is_routine"] for i in default)

    everything = client.get("/api/news?include_routine=true").json()["items"]
    routine = [i for i in everything if i["is_routine"]]
    assert {i["title"] for i in routine} == set(ROUTINE_TITLES)
    assert all(i["category"] == "admin" and i["impact"] == "low" for i in routine)

    admin = client.get("/api/news?category=admin").json()["items"]
    assert len(admin) == len(ROUTINE_TITLES)
    explicit = client.get("/api/news?source=fed&include_routine=false").json()["items"]
    assert len(explicit) == 2
    assert RSS_FED


@respx.mock
def test_labels_null_reason_and_limits(news) -> None:  # noqa: F811
    client, service = news
    mock_all(respx.mock)
    data = client.get("/api/news?include_routine=true").json()
    assert data["data_source"] == "7 central-bank feeds + 3 market feeds + GDELT"
    assert len(data["providers"]) > 4
    cal = client.get("/api/news/calendar").json()
    assert cal["data_source"] == "FF calendar"

    result = classify("Museum opens new wing")
    assert result.impact == "low" and result.impact_reason is None

    params = {
        p["name"]: p["schema"]
        for p in client.get("/openapi.json").json()["paths"]["/api/news"]["get"]["parameters"]
    }
    assert params["limit"]["maximum"] == 200
    assert params["limit"]["default"] == 50
    assert client.get("/api/news?limit=200").status_code == 200
    assert client.get("/api/news?limit=201").status_code == 422
