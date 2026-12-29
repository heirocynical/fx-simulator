"""News provider definitions and parsers for RSS/RDF feeds, GDELT, calendars, and keyed APIs."""

from __future__ import annotations

import hashlib
import html
import io
import re
import zipfile
from dataclasses import dataclass
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from xml.etree import ElementTree

from backend.news.classify import classify, is_routine_central_bank, sentiment_hint
from backend.schemas import CalendarEvent, NewsItem

USER_AGENT = "fx-simulator/0.1 (educational forex simulator; headlines and links only)"
SUMMARY_LIMIT = 300
GDELT_URL = "https://api.gdeltproject.org/api/v2/doc/doc"
GDELT_QUERY = (
    '("central bank" OR "interest rates" OR "exchange rate" OR forex OR "Federal Reserve" '
    'OR gold OR bullion OR silver OR platinum OR palladium OR "precious metals") '
    "sourcelang:english"
)
GDELT_LASTUPDATE = "https://data.gdeltproject.org/gdeltv2/lastupdate.txt"
CALENDAR_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json"
CALENDAR_NEXT_URL = "https://nfs.faireconomy.media/ff_calendar_nextweek.json"

TRACKING_PARAMS = re.compile(r"^(utm_|fbclid$|gclid$|mc_|ref$|cmpid$)")


@dataclass(frozen=True)
class FeedSpec:
    provider: str
    name: str
    url: str
    homepage: str
    attribution: str
    terms_note: str
    currencies: tuple[str, ...] = ()
    kind: str = "rss"
    ttl_seconds: int = 900


_CB_NOTE = "Public central-bank feed; headlines, short descriptions, and links only."

RSS_FEEDS: list[FeedSpec] = [
    FeedSpec(
        "fed",
        "Federal Reserve Board press releases",
        "https://www.federalreserve.gov/feeds/press_all.xml",
        "https://www.federalreserve.gov/",
        "Source: Board of Governors of the Federal Reserve System",
        "Board materials are generally public domain unless marked otherwise; cite the Board.",
        ("USD",),
    ),
    FeedSpec(
        "ecb",
        "European Central Bank press",
        "https://www.ecb.europa.eu/rss/press.html",
        "https://www.ecb.europa.eu/",
        "Source: European Central Bank",
        "Free reuse with accurate reproduction and citation of the ECB. " + _CB_NOTE,
        ("EUR",),
    ),
    FeedSpec(
        "boe",
        "Bank of England news",
        "https://www.bankofengland.co.uk/rss/news",
        "https://www.bankofengland.co.uk/",
        "Source: Bank of England",
        _CB_NOTE,
        ("GBP",),
    ),
    FeedSpec(
        "boj",
        "Bank of Japan what's new",
        "https://www.boj.or.jp/en/rss/whatsnew.xml",
        "https://www.boj.or.jp/en/",
        "Source: Bank of Japan",
        _CB_NOTE,
        ("JPY",),
    ),
    FeedSpec(
        "snb",
        "Swiss National Bank press releases",
        "https://www.snb.ch/public/en/rss/pressrel",
        "https://www.snb.ch/",
        "Source: Swiss National Bank",
        _CB_NOTE,
        ("CHF",),
    ),
    FeedSpec(
        "rba",
        "Reserve Bank of Australia media releases",
        "https://www.rba.gov.au/rss/rss-cb-media-releases.xml",
        "https://www.rba.gov.au/",
        "Source: Reserve Bank of Australia",
        "Most RBA website material is CC BY 4.0; attribute the RBA. " + _CB_NOTE,
        ("AUD",),
    ),
    FeedSpec(
        "boc",
        "Bank of Canada press releases",
        "https://www.bankofcanada.ca/content_type/press-releases/feed/",
        "https://www.bankofcanada.ca/",
        "Source: Bank of Canada",
        _CB_NOTE,
        ("CAD",),
    ),
]


CENTRAL_BANK_PROVIDERS = frozenset(f.provider for f in RSS_FEEDS)

RSS_FEEDS.extend(
    [
        FeedSpec(
            "cnbc_markets",
            "CNBC Markets",
            "https://www.cnbc.com/id/15839069/device/rss/rss.html",
            "https://www.cnbc.com/",
            "Source: CNBC",
            "Public RSS feed published for syndication. Terms are ambiguous about aggregation; "
            "only headlines, short feed descriptions, and links are shown.",
        ),
        FeedSpec(
            "cnbc_economy",
            "CNBC Economy",
            "https://www.cnbc.com/id/20910258/device/rss/rss.html",
            "https://www.cnbc.com/",
            "Source: CNBC",
            "Public RSS feed published for syndication. Terms are ambiguous about aggregation; "
            "only headlines, short feed descriptions, and links are shown.",
        ),
        FeedSpec(
            "silver_institute",
            "The Silver Institute",
            "https://silverinstitute.org/feed/",
            "https://silverinstitute.org/",
            "Source: The Silver Institute",
            "Public RSS feed. Terms are ambiguous about aggregation; "
            "only headlines, short feed descriptions, and links are shown.",
            ttl_seconds=3600,
        ),
    ]
)

# Considered but not fetched. Listed by /api/news/sources so users can see why.
EXCLUDED_FEEDS = [
    (
        "yahoo_finance",
        "Yahoo Finance headline RSS",
        "https://finance.yahoo.com/",
        "https://feeds.finance.yahoo.com/rss/2.0/headline",
        "Excluded: feeds.finance.yahoo.com/robots.txt disallows all paths.",
    ),
    (
        "marketwatch",
        "MarketWatch RSS",
        "https://www.marketwatch.com/",
        "https://www.marketwatch.com/rss",
        "Excluded: robots.txt prohibits automated collection without permission.",
    ),
    (
        "mining_com",
        "Mining.com RSS",
        "https://www.mining.com/",
        "https://www.mining.com/feed/",
        "Excluded: the site returned HTTP 403 for robots.txt, its terms, and its feed.",
    ),
    (
        "kitco",
        "Kitco News RSS",
        "https://www.kitco.com/",
        "https://news.kitco.com/rss/kitconewsfeed.xml",
        "Excluded: Kitco's terms prohibit copying or distributing content without authorization.",
    ),
    (
        "investing_com",
        "Investing.com RSS",
        "https://www.investing.com/",
        "https://www.investing.com/rss/news_1.rss",
        "Excluded: Investing.com terms require written permission to reproduce data.",
    ),
    (
        "fxstreet",
        "FXStreet RSS",
        "https://www.fxstreet.com/",
        "https://www.fxstreet.com/rss/news",
        "Excluded: no RSS-specific allowance; redistribution requires prior authorization.",
    ),
    (
        "investinglive",
        "ForexLive / investingLive RSS",
        "https://investinglive.com/",
        "https://investinglive.com/feed/",
        "Excluded: its RSS page grants no specific rights to aggregate headlines.",
    ),
    (
        "world_gold_council",
        "World Gold Council RSS",
        "https://www.gold.org/",
        "https://www.gold.org/rss.xml",
        "Excluded: the RSS feed returned old, unrelated pages and reuse requires authorization.",
    ),
    (
        "lbma",
        "LBMA",
        "https://www.lbma.org.uk/",
        "https://www.lbma.org.uk/newsroom",
        "Excluded: no public RSS feed was found.",
    ),
]


def normalize_url(url: str) -> str:
    parts = urlsplit(url.strip())
    host = parts.netloc.lower()
    path = re.sub(r"/{2,}", "/", parts.path).rstrip("/") or "/"
    query = urlencode(
        sorted(
            (k, v)
            for k, v in parse_qsl(parts.query, keep_blank_values=True)
            if not TRACKING_PARAMS.match(k.lower())
        )
    )
    return urlunsplit(("https", host, path, query, ""))


def stable_id(url: str, title: str = "") -> str:
    key = normalize_url(url) if url else f"title:{title.strip().lower()}"
    return hashlib.sha256(key.encode()).hexdigest()[:16]


def clean_text(raw: str | None) -> str:
    if not raw:
        return ""
    text = re.sub(r"(?is)<(script|style).*?</\1>", " ", raw)
    text = re.sub(r"<[^>]+>", " ", text)
    text = html.unescape(text)
    return re.sub(r"\s+", " ", text).strip()


def truncate(text: str, limit: int = SUMMARY_LIMIT) -> str | None:
    if not text:
        return None
    if len(text) <= limit:
        return text
    cut = text[: limit - 1].rsplit(" ", 1)[0].rstrip(" ,;:")
    return cut + "…"


def to_utc_iso(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def parse_datetime(raw: str | None) -> str | None:
    if not raw or not raw.strip():
        return None
    value = raw.strip()
    try:
        return to_utc_iso(parsedate_to_datetime(value))
    except (TypeError, ValueError, IndexError):
        pass
    try:
        return to_utc_iso(datetime.fromisoformat(value.replace("Z", "+00:00")))
    except ValueError:
        return None


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _child_text(el: ElementTree.Element, name: str) -> str | None:
    for child in el:
        if _local(child.tag) == name and child.text:
            return child.text
    return None


def make_item(
    *,
    title: str,
    url: str,
    published_at: str,
    source: str,
    source_url: str,
    provider: str,
    summary: str | None = None,
    default_currencies: list[str] | None = None,
) -> NewsItem:
    title = clean_text(title)
    summary = truncate(clean_text(summary))
    if summary and summary.lower() == title.lower():
        summary = None
    tags = classify(f"{title}. {summary or ''}", default_currencies, provider=provider)
    routine = provider in CENTRAL_BANK_PROVIDERS and is_routine_central_bank(title, summary)
    if routine:
        tags.category = "admin"
        tags.impact = "low"
        tags.impact_reason = "routine central-bank release"
    return NewsItem(
        id=stable_id(url, title),
        title=title,
        source=source,
        source_url=source_url,
        url=url,
        published_at=published_at,
        summary=summary,
        instruments=tags.instruments,
        currencies=tags.currencies,
        category=tags.category,  # type: ignore[arg-type]
        impact=tags.impact,  # type: ignore[arg-type]
        impact_reason=tags.impact_reason,
        sentiment_hint=sentiment_hint(f"{title}. {summary or ''}"),
        provider=provider,
        is_routine=routine,
    )


def reclassify(item: NewsItem) -> NewsItem:
    """Apply current tagging rules to cached items without changing their identity."""
    defaults: list[str] = []
    for spec in RSS_FEEDS:
        if spec.provider == item.provider:
            defaults = list(spec.currencies)
            break
    tags = classify(f"{item.title}. {item.summary or ''}", defaults, provider=item.provider)
    routine = item.provider in CENTRAL_BANK_PROVIDERS and is_routine_central_bank(
        item.title, item.summary
    )
    update = {
        "instruments": tags.instruments,
        "currencies": tags.currencies,
        "category": "admin" if routine else tags.category,
        "impact": "low" if routine else tags.impact,
        "impact_reason": "routine central-bank release" if routine else tags.impact_reason,
        "is_routine": routine,
    }
    return NewsItem.model_validate({**item.model_dump(), **update})


def parse_feed(xml_text: str, spec: FeedSpec) -> list[NewsItem]:
    """Parse RSS 2.0 or RSS 1.0/RDF feeds, including dc:date."""
    root = ElementTree.fromstring(xml_text.lstrip("\ufeff").encode("utf-8"))
    items: list[NewsItem] = []
    for el in root.iter():
        if _local(el.tag) != "item":
            continue
        title = _child_text(el, "title") or ""
        link = (_child_text(el, "link") or "").strip()
        if not title.strip() or not link:
            continue
        published = parse_datetime(_child_text(el, "pubDate")) or parse_datetime(
            _child_text(el, "date")
        )
        if not published:
            continue
        items.append(
            make_item(
                title=title,
                url=link,
                published_at=published,
                source=spec.name,
                source_url=spec.homepage,
                provider=spec.provider,
                summary=_child_text(el, "description"),
                default_currencies=list(spec.currencies),
            )
        )
    return items


def parse_gdelt(data: Any) -> list[NewsItem]:
    if not isinstance(data, dict) or not isinstance(data.get("articles"), list):
        raise ValueError("Unexpected GDELT response")
    items: list[NewsItem] = []
    for art in data["articles"]:
        url = str(art.get("url") or "").strip()
        title = str(art.get("title") or "").strip()
        seen = str(art.get("seendate") or "")
        if not url or not title:
            continue
        try:
            published = to_utc_iso(datetime.strptime(seen, "%Y%m%dT%H%M%SZ").replace(tzinfo=UTC))
        except ValueError:
            continue
        domain = str(art.get("domain") or urlsplit(url).netloc)
        items.append(
            make_item(
                title=title,
                url=url,
                published_at=published,
                source=domain,
                source_url=f"https://{domain}/",
                provider="gdelt",
            )
        )
    return items


def parse_gdelt_bulk(content: bytes) -> list[NewsItem]:
    """Extract relevant headlines from GDELT's 15-minute Global Knowledge Graph file."""
    relevant = re.compile(
        r"\b(forex|foreign exchange|exchange rates?|central banks?|federal reserve|"
        r"european central bank|bank of (?:japan|england|canada)|fomc|ecb|"
        r"interest rates?|inflation|currenc(?:y|ies)|u\.?s\.? dollar|"
        r"gold|bullion|silver|platinum|palladium|precious metals|lbma|comex|"
        r"yen|euro|sterling|oil prices|tariffs)\b",
        re.IGNORECASE,
    )
    articles = []
    with zipfile.ZipFile(io.BytesIO(content)) as z:
        info = z.infolist()[0]
        if info.file_size > 80_000_000:
            raise ValueError("GDELT bulk file is too large")
        text = z.read(info).decode("utf-8", errors="replace")
    for line in text.splitlines():
        row = line.split("\t")
        if len(row) < 27:
            continue
        m = re.search(r"<PAGE_TITLE>(.*?)</PAGE_TITLE>", row[26])
        if not m:
            continue
        title = html.unescape(m.group(1))
        if not relevant.search(title) or not row[4].startswith(("http://", "https://")):
            continue
        articles.append(
            {
                "url": row[4],
                "title": title,
                "seendate": row[1][:8] + "T" + row[1][8:] + "Z",
                "domain": row[3],
            }
        )
    return parse_gdelt({"articles": articles})[:150]


def _epoch(value: Any) -> str | None:
    try:
        return to_utc_iso(datetime.fromtimestamp(float(value), tz=UTC))
    except (TypeError, ValueError, OSError):
        return None


def parse_keyed(provider: str, data: Any) -> list[NewsItem]:
    items: list[NewsItem] = []
    if provider == "finnhub":
        rows = data if isinstance(data, list) else []
        for row in rows:
            published = _epoch(row.get("datetime"))
            if published and row.get("headline") and row.get("url"):
                items.append(
                    make_item(
                        title=row["headline"],
                        url=row["url"],
                        published_at=published,
                        source=str(row.get("source") or "Finnhub"),
                        source_url="https://finnhub.io/",
                        provider=provider,
                        summary=row.get("summary"),
                    )
                )
    elif provider == "alphavantage":
        if isinstance(data, dict) and ("Note" in data or "Information" in data):
            raise ValueError(str(data.get("Note") or data.get("Information"))[:160])
        for row in (data or {}).get("feed", []):
            try:
                published = to_utc_iso(
                    datetime.strptime(row["time_published"], "%Y%m%dT%H%M%S").replace(tzinfo=UTC)
                )
            except (KeyError, ValueError):
                continue
            if row.get("title") and row.get("url"):
                items.append(
                    make_item(
                        title=row["title"],
                        url=row["url"],
                        published_at=published,
                        source=str(row.get("source") or "Alpha Vantage"),
                        source_url="https://www.alphavantage.co/",
                        provider=provider,
                        summary=row.get("summary"),
                    )
                )
    elif provider == "newsapi":
        if isinstance(data, dict) and data.get("status") != "ok":
            raise ValueError(str(data.get("message") or "NewsAPI error")[:160])
        for row in (data or {}).get("articles", []):
            published = parse_datetime(row.get("publishedAt"))
            title = row.get("title") or ""
            if published and title and row.get("url") and title != "[Removed]":
                items.append(
                    make_item(
                        title=title,
                        url=row["url"],
                        published_at=published,
                        source=str((row.get("source") or {}).get("name") or "NewsAPI"),
                        source_url="https://newsapi.org/",
                        provider=provider,
                        summary=row.get("description"),
                    )
                )
    return items


IMPACT_MAP = {"high": "high", "medium": "med", "low": "low", "holiday": "holiday"}


def _calendar_value(value: Any) -> str | None:
    if value is None:
        return None
    text = clean_text(str(value))
    return text or None


def parse_calendar(data: Any) -> list[CalendarEvent]:
    if not isinstance(data, list):
        raise ValueError("Unexpected calendar response")
    events: list[CalendarEvent] = []
    for row in data:
        raw = str(row.get("date") or "")
        try:
            dt = datetime.fromisoformat(raw)
        except ValueError:
            continue
        if dt.tzinfo is None:
            continue
        currency = str(row.get("country") or "").upper()
        title = clean_text(str(row.get("title") or ""))
        impact = IMPACT_MAP.get(str(row.get("impact") or "").lower(), "low")
        events.append(
            CalendarEvent(
                id=hashlib.sha256(f"{raw}|{currency}|{title}".encode()).hexdigest()[:16],
                time_utc=to_utc_iso(dt),
                time_iso=raw,
                country=currency,
                currency=currency,
                title=title,
                impact=impact,  # type: ignore[arg-type]
                forecast=_calendar_value(row.get("forecast")),
                previous=_calendar_value(row.get("previous")),
                actual=_calendar_value(row.get("actual")),
            )
        )
    events.sort(key=lambda e: e.time_utc)
    return events
