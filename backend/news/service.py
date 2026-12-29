"""Concurrent, cached aggregation of market news and the economic calendar."""

from __future__ import annotations

import asyncio
import json
import os
import random
import re
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx

from backend.config import DISCLAIMER
from backend.news.classify import KNOWN_CURRENCIES, SENTIMENT_DISCLAIMER
from backend.news.providers import (
    CALENDAR_NEXT_URL,
    CALENDAR_URL,
    CENTRAL_BANK_PROVIDERS,
    EXCLUDED_FEEDS,
    GDELT_LASTUPDATE,
    GDELT_QUERY,
    GDELT_URL,
    RSS_FEEDS,
    USER_AGENT,
    FeedSpec,
    normalize_url,
    parse_calendar,
    parse_feed,
    parse_gdelt,
    parse_gdelt_bulk,
    parse_keyed,
    reclassify,
)
from backend.providers.base import DiskCache, ProviderError, utc_now_iso
from backend.schemas import (
    CalendarResponse,
    NewsItem,
    NewsProviderStatus,
    NewsResponse,
    NewsSourceInfo,
    NewsSourcesResponse,
)

NEWS_TTL = 900
GDELT_TTL = 3600
GDELT_STALE_TTL = 14 * 24 * 3600
GDELT_MIN_INTERVAL = 6.0
GDELT_BACKOFF_BASE = 6.0
GDELT_GRACE = 0.0
GDELT_REQUEST_TIMEOUT = 20.0
CALENDAR_TTL = 6 * 3600
KEYED_TTL = 1800
FAILURE_TTL = 300
STALE_TTL = 7 * 24 * 3600
REQUEST_TIMEOUT = 6.0
OVERALL_BUDGET = 15.0
MAX_ATTEMPTS = 2
BACKOFF_BASE = 0.6
NEAR_DUP_THRESHOLD = 0.8

DELAY_NOTE = (
    "Headlines aggregated from public feeds and APIs; publication times come from each source "
    "and feeds may lag the original publication."
)


@dataclass
class KeyedSpec:
    provider: str
    name: str
    env_var: str
    url: str
    homepage: str
    params: dict[str, str] = field(default_factory=dict)
    header: str | None = None


KEYED: list[KeyedSpec] = [
    KeyedSpec(
        "finnhub",
        "Finnhub market news (forex)",
        "FINNHUB_API_KEY",
        "https://finnhub.io/api/v1/news",
        "https://finnhub.io/",
        {"category": "forex"},
        "X-Finnhub-Token",
    ),
    KeyedSpec(
        "alphavantage",
        "Alpha Vantage news sentiment",
        "ALPHAVANTAGE_API_KEY",
        "https://www.alphavantage.co/query",
        "https://www.alphavantage.co/",
        {
            "function": "NEWS_SENTIMENT",
            "topics": "economy_monetary,economy_macro,financial_markets",
            "sort": "LATEST",
            "limit": "50",
        },
    ),
    KeyedSpec(
        "newsapi",
        "NewsAPI everything",
        "NEWSAPI_KEY",
        "https://newsapi.org/v2/everything",
        "https://newsapi.org/",
        {
            "q": '"central bank" OR forex OR "Federal Reserve" OR ECB OR "gold price"',
            "language": "en",
            "sortBy": "publishedAt",
            "pageSize": "50",
        },
        "X-Api-Key",
    ),
]

KEYED_TERMS = {
    "finnhub": "Personal use; Finnhub terms prohibit redistribution without written approval.",
    "alphavantage": "Subject to Alpha Vantage terms of service for the key holder.",
    "newsapi": "Developer plan is for development use; do not republish copyrighted material.",
}


def _tokens(title: str) -> set[str]:
    stop = {"the", "a", "an", "of", "to", "in", "on", "as", "and", "for", "at", "by"}
    return {t for t in re.findall(r"[a-z0-9]+", title.lower()) if t not in stop}


def dedupe(items: list[NewsItem]) -> list[NewsItem]:
    """Drop items with the same normalized URL or a near-identical title."""
    kept: list[NewsItem] = []
    seen_urls: set[str] = set()
    seen_tokens: list[set[str]] = []
    for item in items:
        key = normalize_url(item.url)
        if key in seen_urls:
            continue
        toks = _tokens(item.title)
        duplicate = False
        for other in seen_tokens:
            union = toks | other
            if union and len(toks & other) / len(union) >= NEAR_DUP_THRESHOLD:
                duplicate = True
                break
        if duplicate:
            continue
        seen_urls.add(key)
        seen_tokens.append(toks)
        kept.append(item)
    return kept


def _redact(message: str) -> str:
    return re.sub(r"(?i)(token|apikey|api_key)=[^&\s]+", r"\1=***", message)


def source_label(providers: list[str]) -> str:
    """Short readable label for the providers that supplied data."""
    used = set(providers)
    banks = len(used & CENTRAL_BANK_PROVIDERS)
    markets = used & {f.provider for f in RSS_FEEDS} - CENTRAL_BANK_PROVIDERS
    parts: list[str] = []
    if banks:
        parts.append(f"{banks} central-bank feed{'s' if banks != 1 else ''}")
    if markets:
        parts.append(f"{len(markets)} market feed{'s' if len(markets) != 1 else ''}")
    names = {
        "gdelt": "GDELT",
        "forexfactory": "FF calendar",
        "forexfactory_nextweek": "FF calendar",
        "finnhub": "Finnhub",
        "alphavantage": "Alpha Vantage",
        "newsapi": "NewsAPI",
    }
    for provider, name in names.items():
        if provider in used and name not in parts:
            parts.append(name)
    return " + ".join(parts) or "No news sources"


class NewsService:
    def __init__(self, cache: DiskCache | None = None) -> None:
        self.cache = cache or DiskCache()
        self._locks: dict[str, asyncio.Lock] = {}
        self._status: dict[str, dict[str, Any]] = {}
        self._gdelt_task: asyncio.Task | None = None

    # --- fetching -----------------------------------------------------------

    async def _get(
        self,
        client: httpx.AsyncClient,
        provider: str,
        url: str,
        params: dict[str, str] | None = None,
        headers: dict[str, str] | None = None,
    ) -> httpx.Response:
        last = "request failed"
        for attempt in range(MAX_ATTEMPTS):
            try:
                resp = await client.get(url, params=params, headers=headers)
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                last = f"network error: {type(exc).__name__}"
            else:
                if resp.status_code == 200:
                    return resp
                last = f"HTTP {resp.status_code}"
                if resp.status_code not in (429, 500, 502, 503, 504):
                    break
                if resp.status_code == 429:
                    # Rate limited: don't hammer the provider; the failure is cached briefly.
                    break
            if attempt < MAX_ATTEMPTS - 1:
                await asyncio.sleep(BACKOFF_BASE * (2**attempt))
        raise ProviderError(provider, _redact(last))

    async def _load(
        self,
        client: httpx.AsyncClient,
        provider: str,
        ttl: int,
        fetch: Any,
        refresh: bool,
    ) -> tuple[Any, NewsProviderStatus]:
        lock = self._locks.setdefault(provider, asyncio.Lock())
        async with lock:
            if not refresh:
                fresh = self.cache.get("news", f"{provider}:fresh")
                if fresh is not None:
                    status = "error" if fresh.get("error") else "ok"
                    return fresh.get("data"), NewsProviderStatus(
                        provider=provider,
                        status=status,
                        items=len(fresh.get("data") or []),
                        cached=True,
                        error=fresh.get("error"),
                        fetched_at=fresh.get("fetched_at"),
                    )
            try:
                data = await fetch(client)
            except Exception as exc:  # provider failure: fall back to stale data
                error = _redact(str(exc))[:200]
                failure_ttl = 3600 if provider == "forexfactory_nextweek" else FAILURE_TTL
                self.cache.set(
                    "news", f"{provider}:fresh", {"error": error, "data": None}, failure_ttl
                )
                stale = self.cache.get("news", f"{provider}:stale")
                if stale is not None:
                    return stale["data"], NewsProviderStatus(
                        provider=provider,
                        status="stale",
                        items=len(stale["data"]),
                        cached=True,
                        error=error,
                        fetched_at=stale.get("fetched_at"),
                    )
                return None, NewsProviderStatus(provider=provider, status="error", error=error)
            now = utc_now_iso()
            entry = {"data": data, "fetched_at": now}
            self.cache.set("news", f"{provider}:fresh", entry, ttl)
            self.cache.set("news", f"{provider}:stale", entry, STALE_TTL)
            return data, NewsProviderStatus(
                provider=provider, status="ok", items=len(data), fetched_at=now
            )

    def expire_for_test(self, provider: str) -> None:
        path = self.cache._path_for("news", f"{provider}:fresh")
        path.unlink(missing_ok=True)

    # --- provider fetchers --------------------------------------------------

    def _feed_fetch(self, spec: FeedSpec) -> Any:
        async def fetch(client: httpx.AsyncClient) -> list[dict[str, Any]]:
            resp = await self._get(client, spec.provider, spec.url)
            return [i.model_dump() for i in parse_feed(resp.text, spec)]

        return fetch

    async def _gdelt_api(self, client: httpx.AsyncClient) -> list[dict[str, Any]]:
        """One combined FX and metals query; retries are spaced and jittered."""
        last = "request failed"
        for attempt in range(2):
            now = time.time()
            previous = self.cache.get("news", "gdelt:last_request") or 0.0
            delay = GDELT_MIN_INTERVAL - (now - float(previous))
            if delay > 0:
                await asyncio.sleep(delay)
            self.cache.set("news", "gdelt:last_request", time.time(), 3600)
            retry_after = 0.0
            try:
                resp = await client.get(
                    GDELT_URL,
                    params={
                        "query": GDELT_QUERY,
                        "mode": "artlist",
                        "format": "json",
                        "maxrecords": "250",
                        "timespan": "48h",
                        "sort": "datedesc",
                    },
                    timeout=GDELT_REQUEST_TIMEOUT,
                )
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                last = f"GDELT network error: {type(exc).__name__}"
            else:
                if resp.status_code == 200:
                    try:
                        data = {} if not resp.content.strip() else resp.json()
                        if data == {}:
                            data = {"articles": []}
                        return [i.model_dump() for i in parse_gdelt(data)]
                    except ValueError as exc:
                        # GDELT sometimes returns a rate-limit notice with HTTP 200.
                        last = "GDELT returned a non-JSON or unexpected response"
                        if "limit requests" not in resp.text.lower():
                            raise ProviderError("gdelt", last) from exc
                else:
                    last = f"HTTP {resp.status_code}"
                    if resp.status_code not in (429, 500, 502, 503, 504):
                        break
                    header = resp.headers.get("Retry-After", "")
                    if header.isdigit():
                        retry_after = float(header)
            if attempt == 0:
                if retry_after > 60:
                    break
                backoff = GDELT_BACKOFF_BASE * (2**attempt)
                await asyncio.sleep(max(retry_after, backoff + random.uniform(0, backoff / 2)))
        raise ProviderError("gdelt", last)

    async def _gdelt_bulk(self, client: httpx.AsyncClient) -> list[dict[str, Any]]:
        resp = await client.get(GDELT_LASTUPDATE, timeout=GDELT_REQUEST_TIMEOUT)
        resp.raise_for_status()
        match = re.search(
            r"https?://data\.gdeltproject\.org/gdeltv2/((\d{14})\.gkg\.csv\.zip)", resp.text
        )
        if not match:
            raise ProviderError("gdelt", "GDELT bulk index has no knowledge graph file")
        latest = datetime.strptime(match.group(2), "%Y%m%d%H%M%S").replace(tzinfo=UTC)
        have_old = self.cache.get("news", "gdelt:stale") is not None
        count = 1 if have_old else 2
        items: list[NewsItem] = []
        errors: list[Exception] = []
        for n in range(count):
            stamp = (latest - timedelta(minutes=15 * n)).strftime("%Y%m%d%H%M%S")
            url = f"https://data.gdeltproject.org/gdeltv2/{stamp}.gkg.csv.zip"
            try:
                resp = await client.get(url, timeout=GDELT_REQUEST_TIMEOUT)
                resp.raise_for_status()
                items.extend(await asyncio.to_thread(parse_gdelt_bulk, resp.content))
            except Exception as exc:
                errors.append(exc)
                if n == 0:
                    raise
        items.sort(key=lambda i: i.published_at, reverse=True)
        return [i.model_dump() for i in dedupe(items)]

    async def _refresh_gdelt(self) -> None:
        try:
            async with self._client() as client:
                note = None
                try:
                    data = await self._gdelt_api(client)
                except Exception as api_exc:
                    try:
                        data = await self._gdelt_bulk(client)
                    except Exception as bulk_exc:
                        raise ProviderError(
                            "gdelt",
                            f"{_redact(str(api_exc))}; bulk fallback failed: "
                            f"{type(bulk_exc).__name__}",
                        ) from bulk_exc
                    note = f"{_redact(str(api_exc))}; using GDELT bulk data file"
                now = utc_now_iso()
                # Keep recent earlier headlines when a single bulk file adds only new ones.
                if note:
                    old = self.cache.get("news", "gdelt:stale")
                    if old:
                        merged = [NewsItem(**i) for i in data + old["data"]]
                        merged.sort(key=lambda i: i.published_at, reverse=True)
                        data = [i.model_dump() for i in dedupe(merged)[:300]]
                if not data:
                    old = self.cache.get("news", "gdelt:stale")
                    if old and old["data"]:
                        raise ProviderError("gdelt", "GDELT returned no items")
                entry = {"data": data, "fetched_at": now, "note": note}
                self.cache.set("news", "gdelt:fresh", entry, GDELT_TTL)
                self.cache.set("news", "gdelt:stale", entry, GDELT_STALE_TTL)
                self.cache._path_for("news", "gdelt:failures").unlink(missing_ok=True)
        except Exception as exc:
            failures = int(self.cache.get("news", "gdelt:failures") or 0) + 1
            self.cache.set("news", "gdelt:failures", failures, 86400)
            cooldown = min(3600, FAILURE_TTL * (2 ** min(failures - 1, 4)))
            cooldown += random.uniform(0, cooldown / 4)
            self.cache.set(
                "news",
                "gdelt:fresh",
                {"error": _redact(str(exc))[:300], "data": None},
                int(cooldown),
            )
        self._status["gdelt"] = self._gdelt_snapshot()[1].model_dump()

    def _gdelt_running(self) -> bool:
        return self._gdelt_task is not None and not self._gdelt_task.done()

    def _gdelt_snapshot(self) -> tuple[Any, NewsProviderStatus]:
        fresh = self.cache.get("news", "gdelt:fresh")
        if fresh is not None and not fresh.get("error"):
            return fresh["data"], NewsProviderStatus(
                provider="gdelt",
                status="ok",
                items=len(fresh["data"]),
                cached=True,
                error=None,
                note=fresh.get("note"),
                fetched_at=fresh.get("fetched_at"),
            )
        error = fresh.get("error") if fresh else None
        stale = self.cache.get("news", "gdelt:stale")
        if stale is not None:
            return stale["data"], NewsProviderStatus(
                provider="gdelt",
                status="stale",
                items=len(stale["data"]),
                cached=True,
                error=error,
                note=stale.get("note"),
                fetched_at=stale.get("fetched_at"),
            )
        if self._gdelt_running():
            return None, NewsProviderStatus(provider="gdelt", status="refreshing", error=error)
        return None, NewsProviderStatus(
            provider="gdelt", status="error", error=error or "GDELT data not yet available"
        )

    def _start_gdelt(self) -> None:
        loop = asyncio.get_running_loop()
        if self._gdelt_task is not None and not self._gdelt_task.done():
            if self._gdelt_task.get_loop() is loop:
                return
            self._gdelt_task = None
        if self.cache.get("news", "gdelt:fresh") is None:
            self._gdelt_task = loop.create_task(self._refresh_gdelt())

    async def wait_for_gdelt(self) -> None:
        task = self._gdelt_task
        if task is not None and not task.done():
            await asyncio.shield(task)

    def _keyed_fetch(self, spec: KeyedSpec, key: str) -> Any:
        async def fetch(client: httpx.AsyncClient) -> list[dict[str, Any]]:
            params = dict(spec.params)
            headers = {spec.header: key} if spec.header else None
            if not spec.header:
                params["apikey"] = key
            resp = await self._get(client, spec.provider, spec.url, params=params, headers=headers)
            return [i.model_dump() for i in parse_keyed(spec.provider, resp.json())]

        return fetch

    def _calendar_fetch(self, url: str = CALENDAR_URL, provider: str = "forexfactory") -> Any:
        async def fetch(client: httpx.AsyncClient) -> list[dict[str, Any]]:
            resp = await self._get(client, provider, url)
            return [e.model_dump() for e in parse_calendar(resp.json())]

        return fetch

    async def _gather(self, jobs: dict[str, Any]) -> dict[str, tuple[Any, NewsProviderStatus]]:
        tasks = {name: asyncio.create_task(coro) for name, coro in jobs.items()}
        done, pending = await asyncio.wait(tasks.values(), timeout=OVERALL_BUDGET)
        results: dict[str, tuple[Any, NewsProviderStatus]] = {}
        for name, task in tasks.items():
            if task in pending:
                task.cancel()
                results[name] = (
                    None,
                    NewsProviderStatus(
                        provider=name, status="timeout", error="overall time budget exceeded"
                    ),
                )
            else:
                results[name] = task.result()
        if pending:
            await asyncio.gather(*pending, return_exceptions=True)
        for name, (_, status) in results.items():
            self._status[name] = status.model_dump()
        return results

    def _client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(
            timeout=REQUEST_TIMEOUT,
            follow_redirects=True,
            headers={"User-Agent": USER_AGENT},
        )

    # --- public API ---------------------------------------------------------

    async def get_news(
        self,
        *,
        instrument: str | None = None,
        category: str | None = None,
        impact: str | None = None,
        source: str | None = None,
        since: str | None = None,
        limit: int = 50,
        q: str | None = None,
        refresh: bool = False,
        include_routine: bool | None = None,
    ) -> NewsResponse:
        jobs: dict[str, Any] = {}
        disabled: list[NewsProviderStatus] = []
        # GDELT refreshes independently and never holds up the other providers.
        self._start_gdelt()
        async with self._client() as client:
            for spec in RSS_FEEDS:
                jobs[spec.provider] = self._load(
                    client, spec.provider, spec.ttl_seconds, self._feed_fetch(spec), refresh
                )
            for ks in KEYED:
                key = os.environ.get(ks.env_var, "").strip()
                if key:
                    jobs[ks.provider] = self._load(
                        client, ks.provider, KEYED_TTL, self._keyed_fetch(ks, key), refresh
                    )
                else:
                    disabled.append(NewsProviderStatus(provider=ks.provider, status="disabled"))
            results = await self._gather(jobs)

        if self._gdelt_running() and GDELT_GRACE > 0:
            assert self._gdelt_task is not None
            await asyncio.wait({self._gdelt_task}, timeout=GDELT_GRACE)
        results = {"gdelt": self._gdelt_snapshot(), **results}

        statuses = [status for _, status in results.values()] + disabled
        if not any(s.status in ("ok", "stale") for s in statuses):
            raise ProviderError("news", "All news providers failed")

        raw_items = [
            reclassify(NewsItem(**row)) for data, _ in results.values() if data for row in data
        ]
        raw_items.sort(key=lambda i: i.published_at, reverse=True)
        items = dedupe(raw_items)
        items = self._filter(items, instrument, category, impact, source, since, q)
        unfiltered = not any([instrument, category, impact, source, since, q])
        show_routine = include_routine if include_routine is not None else not unfiltered
        if not show_routine:
            items = [i for i in items if not i.is_routine]
        if unfiltered:
            rank = {"high": 0, "med": 0, "low": 1}
            items.sort(key=lambda i: (i.is_routine, rank[i.impact]))
        total = len(items)
        used = sorted({s.provider for s in statuses if s.status in ("ok", "stale")})
        return NewsResponse(
            data_source=source_label(used),
            delayed=True,
            delay_note=DELAY_NOTE,
            as_of=utc_now_iso(),
            count=min(total, limit),
            total_matched=total,
            items=items[:limit],
            providers=statuses,
            sentiment_disclaimer=SENTIMENT_DISCLAIMER,
            disclaimer=DISCLAIMER,
        )

    @staticmethod
    def _filter(
        items: list[NewsItem],
        instrument: str | None,
        category: str | None,
        impact: str | None,
        source: str | None,
        since: str | None,
        q: str | None,
    ) -> list[NewsItem]:
        if instrument:
            code = instrument.strip().upper().replace("/", "")
            if len(code) == 6:
                legs = {code[:3], code[3:]}
                items = [
                    i
                    for i in items
                    if code in i.instruments
                    or legs & (set(i.currencies) | set(i.instruments))
                    or code[:3] in i.instruments
                ]
            else:
                items = [
                    i
                    for i in items
                    if code in i.currencies
                    or code in i.instruments
                    or any(code in inst for inst in i.instruments)
                ]
        if category:
            items = [i for i in items if i.category == category]
        if impact:
            items = [i for i in items if i.impact == impact]
        if source:
            s = source.strip().lower()
            items = [i for i in items if s in (i.provider.lower(), i.source.lower())]
        if since:
            items = [i for i in items if i.published_at >= since]
        if q:
            needle = q.strip().lower()
            items = [i for i in items if needle in f"{i.title} {i.summary or ''}".lower()]
        return items

    async def get_calendar(
        self,
        *,
        currency: str | None = None,
        impact: str | None = None,
        refresh: bool = False,
        range_: str = "both",
    ) -> CalendarResponse:
        statuses: list[NewsProviderStatus] = []
        events: list[dict[str, Any]] = []
        async with self._client() as client:
            if range_ in ("this_week", "both"):
                data, status = await self._load(
                    client, "forexfactory", CALENDAR_TTL, self._calendar_fetch(), refresh
                )
                statuses.append(status)
                events.extend(data or [])
            if range_ in ("next_week", "both"):
                data, status = await self._load(
                    client,
                    "forexfactory_nextweek",
                    CALENDAR_TTL,
                    self._calendar_fetch(CALENDAR_NEXT_URL, "forexfactory_nextweek"),
                    refresh,
                )
                statuses.append(status)
                events.extend(data or [])
        for st in statuses:
            self._status[st.provider] = st.model_dump()
        answered = [st for st in statuses if st.status in ("ok", "stale")]
        if not answered:
            errors = "; ".join(st.error or "calendar unavailable" for st in statuses)
            raise ProviderError("forexfactory", errors)

        unique = {e["id"]: e for e in events}
        events = sorted(unique.values(), key=lambda e: e["time_utc"])
        if currency:
            wanted = {c.strip().upper() for c in currency.split(",") if c.strip()}
            events = [e for e in events if e["currency"] in wanted]
        if impact:
            impacts = {c.strip().lower() for c in impact.split(",") if c.strip()}
            events = [e for e in events if e["impact"] in impacts]
        fetched = [st.fetched_at for st in answered if st.fetched_at]
        return CalendarResponse(
            data_source="FF calendar",
            delayed=True,
            delay_note="Weekly economic calendar from ForexFactory via nfs.faireconomy.media; "
            "cached for at least one hour.",
            as_of=min(fetched) if fetched else utc_now_iso(),
            stale=any(st.status == "stale" for st in statuses),
            range=range_,  # type: ignore[arg-type]
            count=len(events),
            events=events,
            providers=statuses,
            disclaimer=DISCLAIMER,
        )

    def sources(self) -> NewsSourcesResponse:
        infos: list[NewsSourceInfo] = []

        def add(
            provider: str,
            name: str,
            kind: str,
            homepage: str,
            feed_url: str,
            attribution: str,
            terms: str,
            ttl: int,
            requires_key: bool = False,
            enabled: bool = True,
        ) -> None:
            st = self._status.get(provider, {})
            infos.append(
                NewsSourceInfo(
                    provider=provider,
                    name=name,
                    kind=kind,
                    homepage=homepage,  # type: ignore[arg-type]
                    feed_url=feed_url,
                    attribution=attribution,
                    terms_note=terms,
                    requires_key=requires_key,
                    enabled=enabled,
                    ttl_seconds=ttl,
                    status=("disabled" if not enabled else st.get("status", "unknown")),
                    last_success_at=st.get("fetched_at"),
                    last_error=st.get("error"),
                    items=st.get("items"),
                )
            )

        for spec in RSS_FEEDS:
            add(
                spec.provider,
                spec.name,
                "rss",
                spec.homepage,
                spec.url,
                spec.attribution,
                spec.terms_note,
                spec.ttl_seconds,
            )
        add(
            "gdelt",
            "GDELT DOC 2.0 API",
            "api",
            "https://www.gdeltproject.org/",
            GDELT_URL,
            "Source: The GDELT Project (https://www.gdeltproject.org/)",
            "Cite the GDELT Project and link to the original article. "
            "GDELT asks for at most one request every 5 seconds.",
            GDELT_TTL,
        )
        add(
            "forexfactory",
            "ForexFactory weekly calendar (nfs.faireconomy.media)",
            "calendar",
            "https://www.forexfactory.com/calendar",
            CALENDAR_URL,
            "Source: ForexFactory",
            "Unofficial weekly JSON export; rate-limited, so cached for 6 hours.",
            CALENDAR_TTL,
        )
        add(
            "forexfactory_nextweek",
            "ForexFactory next-week calendar (nfs.faireconomy.media)",
            "calendar",
            "https://www.forexfactory.com/calendar",
            CALENDAR_NEXT_URL,
            "Source: ForexFactory",
            "Optional next-week export; it may return HTTP 404 when not published.",
            CALENDAR_TTL,
        )
        for ks in KEYED:
            enabled = bool(os.environ.get(ks.env_var, "").strip())
            add(
                ks.provider,
                ks.name,
                "api",
                ks.homepage,
                ks.url,
                f"Source: {ks.name}",
                f"Optional; enabled only when {ks.env_var} is set. {KEYED_TERMS[ks.provider]}",
                KEYED_TTL,
                requires_key=True,
                enabled=enabled,
            )
        for provider, name, homepage, url, reason in EXCLUDED_FEEDS:
            add(provider, name, "rss", homepage, url, f"Source: {name}", reason, 0, enabled=False)
        if self._status.get("gdelt") is not None or self._gdelt_running():
            live = self._gdelt_snapshot()[1]
            for info in infos:
                if info.provider == "gdelt":
                    info.status = live.status
                    info.last_success_at = live.fetched_at
                    info.last_error = live.error
                    info.items = live.items
        return NewsSourcesResponse(sources=infos, disclaimer=DISCLAIMER)


def parse_since(value: str | None) -> str | None:
    """Normalize a since filter to UTC ISO so string comparison works."""
    if value is None or not value.strip():
        return None
    raw = value.strip()
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError as exc:
        raise ValueError("since must be an ISO-8601 date or datetime") from exc
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")


__all__ = ["NewsService", "dedupe", "parse_since", "KNOWN_CURRENCIES", "time", "json"]
