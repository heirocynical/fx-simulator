"""Precious-metal tags require market context."""

from __future__ import annotations

import pytest

from backend.news.classify import classify
from backend.news.providers import make_item, reclassify

METALS = {"XAU", "XAG", "XPT", "XPD"}


def tags(text: str) -> set[str]:
    return set(classify(text).instruments) & METALS


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Gold price hits record", {"XAU"}),
        ("Silver prices climb", {"XAG"}),
        ("Platinum price rebounds", {"XPT"}),
        ("Palladium prices slide", {"XPD"}),
        ("Bullion demand rises", {"XAU"}),
        ("Investors pay more for an ounce of gold", {"XAU"}),
        ("Platinum trades at $1,400/oz", {"XPT"}),
        ("XAU and XAG open higher", {"XAU", "XAG"}),
        ("XPT watch", {"XPT"}),
        ("XPD rallies", {"XPD"}),
        ("Comex silver inventories fall", {"XAU", "XAG"}),
        ("LBMA announces vault data", {"XAU", "XAG"}),
        ("Precious metals mixed", {"XAU", "XAG", "XPT"}),
        ("Spot gold steadies", {"XAU"}),
        ("Gold futures close higher", {"XAU"}),
        ("Gold and silver recover as investors return", {"XAU", "XAG"}),
        ("Gold falls as dollar strengthens", {"XAU"}),
        ("Economists debate returning the currency to the gold standard", {"XAU"}),
        ("Gold Rush casino opens; spot gold also rises", {"XAU"}),
    ],
)
def test_metals_in_market_context(text: str, expected: set[str]) -> None:
    assert tags(text) == expected


@pytest.mark.parametrize(
    "text",
    [
        "Wayne County Man, 63, Wins $500,000 Gold Rush Tripler Top Prize",
        "Golden opportunity for local students",
        "Swimmer wins gold medal at championship",
        "Goldman Sachs opens new office",
        "This restaurant is the gold standard for pizza",
        "Residents find a silver lining after the storm",
        "Classic films return to the silver screen",
        "New platinum card offers airport lounges",
        "Singer celebrates platinum record",
        "Artist wins platinum album award",
        "Olympians celebrate silver and gold",
        "Museum displays a platinum ring",
    ],
)
def test_metals_without_market_context(text: str) -> None:
    result = classify(text)
    assert not (set(result.instruments) & METALS)
    assert not (set(result.currencies) & METALS)
    assert result.category != "commodities"
    assert result.impact == "low"


@pytest.mark.parametrize("text", ["Attend conference in December", "Silver News December 2026"])
def test_silver_institute_items_are_tagged_as_silver(text: str) -> None:
    item = make_item(
        title=text,
        url="https://silverinstitute.org/example/",
        published_at="2026-12-29T12:00:00Z",
        source="The Silver Institute",
        source_url="https://silverinstitute.org/",
        provider="silver_institute",
    )
    assert "XAG" in item.instruments and "XAG" in item.currencies
    assert "XAG" in reclassify(item).instruments


def test_cached_false_positive_is_retagged() -> None:
    item = make_item(
        title="Wayne County Man, 63, Wins $500,000 Gold Rush Tripler Top Prize",
        url="https://example.com/casino",
        published_at="2026-12-29T12:00:00Z",
        source="example.com",
        source_url="https://example.com/",
        provider="gdelt",
    )
    cached = item.model_copy(
        update={"instruments": ["XAU", "XAUUSD"], "currencies": ["XAU"], "impact": "med"}
    )
    fixed = reclassify(cached)
    assert fixed.instruments == [] and fixed.currencies == []
    assert fixed.impact == "low"


def test_silver_institute_bullion_dealer_does_not_imply_gold() -> None:
    result = classify(
        "Specialist at ABC Bullion discusses the silver market", provider="silver_institute"
    )
    assert set(result.instruments) & METALS == {"XAG"}
