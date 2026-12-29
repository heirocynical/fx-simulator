"""Calendar values and week ranges."""

from __future__ import annotations

import pytest
import respx

from backend.news.providers import CALENDAR_NEXT_URL, parse_calendar
from tests.test_news import mock_all, news  # noqa: F401

NEXT = [
    {
        "title": "Non-Farm Employment Change",
        "country": "USD",
        "date": "2027-01-08T08:30:00-05:00",
        "impact": "High",
        "forecast": "150K",
        "previous": "64K",
    }
]


@pytest.mark.parametrize(
    ("forecast", "previous", "actual", "expected"),
    [
        ("0.3%", "-0.1%", "0.2%", ("0.3%", "-0.1%", "0.2%")),
        ("-0.1%", "0.0%", "", ("-0.1%", "0.0%", None)),
        ("", "", "", (None, None, None)),
        (0, -0.1, None, ("0", "-0.1", None)),
    ],
)
def test_calendar_forecast_and_previous(forecast, previous, actual, expected) -> None:
    row = {
        "title": "CPI m/m",
        "country": "USD",
        "date": "2026-12-30T08:30:00-05:00",
        "impact": "High",
        "forecast": forecast,
        "previous": previous,
        "actual": actual,
    }
    event = parse_calendar([row])[0]
    assert (event.forecast, event.previous, event.actual) == expected


@respx.mock
@pytest.mark.parametrize(
    ("range_", "expected"),
    [("this_week", 3), ("next_week", 1), ("both", 4)],
)
def test_calendar_ranges(news, range_: str, expected: int) -> None:  # noqa: F811
    client, _ = news
    mock_all(respx.mock)
    route = respx.get(CALENDAR_NEXT_URL).respond(200, json=NEXT)
    data = client.get("/api/news/calendar", params={"range": range_}).json()
    assert data["range"] == range_
    assert data["count"] == expected
    times = [e["time_utc"] for e in data["events"]]
    assert times == sorted(times)
    assert route.called == (range_ != "this_week")
    high_med = client.get(
        "/api/news/calendar", params={"range": "both", "impact": "high,med"}
    ).json()
    assert {e["impact"] for e in high_med["events"]} == {"high", "med"}


@respx.mock
def test_missing_next_week_keeps_current_week(news) -> None:  # noqa: F811
    client, _ = news
    mock_all(respx.mock)
    route = respx.get(CALENDAR_NEXT_URL).respond(404, text="Not Found")
    res = client.get("/api/news/calendar")
    assert res.status_code == 200
    data = res.json()
    assert data["count"] == 3
    status = {p["provider"]: p for p in data["providers"]}
    assert status["forexfactory_nextweek"]["status"] == "error"
    assert "404" in status["forexfactory_nextweek"]["error"]
    assert client.get("/api/news/calendar?range=next_week").status_code == 502
    assert route.call_count == 1
    assert client.get("/api/news/calendar?range=invalid").status_code == 422
