"""Market data service orchestrating providers, instrument catalog, and fallbacks."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime, timedelta

import httpx

from backend.config import DISCLAIMER
from backend.providers.base import DiskCache, HistoryResult, ProviderError, utc_now_iso
from backend.providers.frankfurter import FrankfurterProvider
from backend.providers.gold_api import SUPPORTED_METALS, GoldAPIProvider
from backend.providers.open_er import OpenERProvider
from backend.providers.trends import TrendService
from backend.providers.yfinance_provider import METAL_PROXIES, YFinanceProvider
from backend.schemas import (
    Instrument,
    InstrumentsResponse,
    LatestRatesResponse,
    ProviderHealth,
    ProvidersStatusResponse,
    RateQuote,
)

MAJOR_USD_QUOTE_BASES = {"EUR", "GBP", "AUD", "NZD"}
METAL_NAMES = {
    "XAU": "Gold / US Dollar",
    "XAG": "Silver / US Dollar",
    "XPT": "Platinum / US Dollar",
}
METAL_PIPS = {"XAU": 0.01, "XAG": 0.001, "XPT": 0.01}

DEFAULT_LATEST_SYMBOLS = [
    "EUR",
    "GBP",
    "JPY",
    "CHF",
    "CAD",
    "AUD",
    "NZD",
    "MXN",
    "XAU",
    "XAG",
    "XPT",
]

FALLBACK_CURRENCY_NAMES: dict[str, str] = {
    "EUR": "Euro",
    "GBP": "British Pound",
    "JPY": "Japanese Yen",
    "CHF": "Swiss Franc",
    "CAD": "Canadian Dollar",
    "AUD": "Australian Dollar",
    "NZD": "New Zealand Dollar",
    "CNY": "Chinese Renminbi Yuan",
    "HKD": "Hong Kong Dollar",
    "SGD": "Singapore Dollar",
    "MXN": "Mexican Peso",
    "BRL": "Brazilian Real",
    "INR": "Indian Rupee",
    "KRW": "South Korean Won",
    "SEK": "Swedish Krona",
    "NOK": "Norwegian Krone",
    "DKK": "Danish Krone",
    "PLN": "Polish Zloty",
    "ZAR": "South African Rand",
    "TRY": "Turkish Lira",
}


def pip_size_for_pair(pair: str) -> float:
    clean = pair.upper().replace("/", "")
    base, quote = clean[:3], clean[3:6]
    if base in METAL_PIPS:
        return METAL_PIPS[base]
    if quote == "JPY":
        return 0.01
    return 0.0001


def normalize_pair(pair: str) -> tuple[str, str, str]:
    clean = pair.upper().replace("/", "").strip()
    if len(clean) != 6 or not clean.isalpha():
        raise ValueError(f"Invalid pair '{pair}': expected 6 letters like EURUSD or XAUUSD.")
    return clean, clean[:3], clean[3:6]


class MarketDataService:
    """Facade combining Frankfurter, OpenER, Gold-API, and yfinance with fallbacks."""

    def __init__(self, cache: DiskCache | None = None) -> None:
        self.cache = cache or DiskCache()
        self.frankfurter = FrankfurterProvider(self.cache)
        self.open_er = OpenERProvider(self.cache)
        self.gold_api = GoldAPIProvider(self.cache)
        self.yfinance = YFinanceProvider(self.cache)
        self.trends = TrendService(self.cache)

    async def include_trends(
        self, response: LatestRatesResponse, include: set[str]
    ) -> LatestRatesResponse:
        return await self.trends.enrich(response, include)

    async def get_instruments(
        self,
        asset_class: str | None = None,
        client: httpx.AsyncClient | None = None,
    ) -> InstrumentsResponse:
        instruments: list[Instrument] = []

        # Build fiat list from open.er-api (160+ world currencies) + ECB names when available
        names: dict[str, str] = dict(FALLBACK_CURRENCY_NAMES)
        all_codes: set[str] = set(FALLBACK_CURRENCY_NAMES.keys())

        try:
            ecb_names = await self.frankfurter.get_currencies(client=client)
            names.update(ecb_names)
            all_codes.update(ecb_names.keys())
        except ProviderError:
            pass

        try:
            er_latest = await self.open_er.get_latest("USD", client=client)
            all_codes.update(er_latest["rates"].keys())
        except ProviderError:
            pass

        all_codes.discard("USD")
        for metal in SUPPORTED_METALS:
            all_codes.discard(metal)

        if asset_class in (None, "fx"):
            for code in sorted(all_codes):
                cname = names.get(code, code)
                if code in MAJOR_USD_QUOTE_BASES:
                    pair = f"{code}USD"
                    base, quote = code, "USD"
                    label = f"{cname} / US Dollar"
                else:
                    pair = f"USD{code}"
                    base, quote = "USD", code
                    label = f"US Dollar / {cname}"
                instruments.append(
                    Instrument(
                        pair=pair,
                        base=base,
                        quote=quote,
                        name=label,
                        asset_class="fx",
                        pip_size=pip_size_for_pair(pair),
                        is_proxy=False,
                        providers=["open_er_api", "frankfurter", "yfinance"],
                    )
                )

        if asset_class in (None, "metal"):
            for metal in SUPPORTED_METALS:
                pair = f"{metal}USD"
                proxy_ticker, proxy_note = METAL_PROXIES[pair]
                instruments.append(
                    Instrument(
                        pair=pair,
                        base=metal,
                        quote="USD",
                        name=METAL_NAMES[metal],
                        asset_class="metal",
                        pip_size=METAL_PIPS[metal],
                        is_proxy=True,
                        proxy_symbol=proxy_ticker,
                        proxy_note=(f"Live spot via gold_api; historical OHLC uses {proxy_note}"),
                        providers=["gold_api", "yfinance"],
                    )
                )

        return InstrumentsResponse(
            count=len(instruments),
            instruments=instruments,
            disclaimer=DISCLAIMER,
        )

    async def get_latest_rates(
        self,
        base: str = "USD",
        symbols: list[str] | None = None,
        client: httpx.AsyncClient | None = None,
    ) -> LatestRatesResponse:
        base = base.upper()
        requested = (
            [s.strip().upper().replace("/", "") for s in symbols]
            if symbols
            else list(DEFAULT_LATEST_SYMBOLS)
        )
        # ALL is reserved for every instrument. The Albanian lek (ISO code ALL) can still be
        # requested on its own as a six-letter pair, e.g. USDALL.
        all_requested = "ALL" in requested
        if all_requested:
            catalog = await self.get_instruments(client=client)
            requested = [i.quote if i.base == "USD" else i.base for i in catalog.instruments]
            if base != "USD":
                requested = ["USD"] + [s for s in requested if s != base]
        else:
            normalized: list[str] = []
            for s in requested:
                if len(s) == 6 and s[:3] in SUPPORTED_METALS and s[3:] == "USD":
                    s = s[:3]
                elif len(s) == 6 and s[:3] == base:
                    s = s[3:]
                normalized.append(s)
            requested = normalized
        fiat_syms = [s for s in requested if s not in SUPPORTED_METALS and s != base]
        metal_syms = [s for s in requested if s in SUPPORTED_METALS]

        quotes: list[RateQuote] = []
        sources_used: list[str] = []
        as_of = utc_now_iso()

        # 1. Fiat rates: primary = open_er_api (all world currencies), fallback = frankfurter
        if fiat_syms:
            fiat_ok = False
            try:
                er_data = await self.open_er.get_latest(base, client=client)
                rates = er_data["rates"]
                as_of = er_data["as_of"]
                sources_used.append(self.open_er.name)
                for sym in fiat_syms:
                    if sym in rates:
                        quotes.append(
                            RateQuote(
                                pair=f"{base}{sym}",
                                base=base,
                                quote=sym,
                                rate=round(float(rates[sym]), 6),
                                asset_class="fx",
                                data_source=self.open_er.name,
                                delayed=True,
                                delay_note=self.open_er.delay_note,
                                as_of=as_of,
                            )
                        )
                fiat_ok = len(quotes) > 0
            except ProviderError:
                fiat_ok = False

            if not fiat_ok:
                ff_data = await self.frankfurter.get_latest(
                    base=base, symbols=None if all_requested else fiat_syms, client=client
                )
                ff_as_of = f"{ff_data.get('date', utc_now_iso()[:10])}T16:00:00Z"
                as_of = ff_as_of
                sources_used.append(self.frankfurter.name)
                ff_rates = ff_data.get("rates", {})
                if all_requested:
                    ff_rates = {s: ff_rates[s] for s in fiat_syms if s in ff_rates}
                for sym, val in ff_rates.items():
                    quotes.append(
                        RateQuote(
                            pair=f"{base}{sym}",
                            base=base,
                            quote=sym,
                            rate=round(float(val), 6),
                            asset_class="fx",
                            data_source=self.frankfurter.name,
                            delayed=True,
                            delay_note=self.frankfurter.delay_note,
                            as_of=ff_as_of,
                        )
                    )

        # 2. Metals: primary = gold_api (spot), fallback = yfinance futures proxy
        if metal_syms:
            for metal in metal_syms:
                try:
                    spot = await self.gold_api.get_spot(metal, client=client)
                    if self.gold_api.name not in sources_used:
                        sources_used.append(self.gold_api.name)
                    as_of = spot["as_of"]
                    quotes.append(
                        RateQuote(
                            pair=f"{metal}USD",
                            base=metal,
                            quote="USD",
                            rate=round(float(spot["price_usd"]), 4),
                            asset_class="metal",
                            data_source=self.gold_api.name,
                            delayed=True,
                            delay_note=self.gold_api.delay_note,
                            as_of=spot["as_of"],
                        )
                    )
                except ProviderError:
                    # Fallback to latest yfinance futures proxy close
                    try:
                        hist = await self.yfinance.get_history(f"{metal}USD", interval="1d")
                        last = hist.bars[-1]
                        if self.yfinance.name not in sources_used:
                            sources_used.append(self.yfinance.name)
                        quotes.append(
                            RateQuote(
                                pair=f"{metal}USD",
                                base=metal,
                                quote="USD",
                                rate=round(float(last["close"]), 4),
                                asset_class="metal",
                                data_source=self.yfinance.name,
                                delayed=True,
                                delay_note=hist.delay_note,
                                as_of=last["timestamp"],
                            )
                        )
                    except ProviderError:
                        continue

        if not quotes:
            raise ProviderError(
                "registry", f"No quotes available for base={base}, symbols={requested}"
            )

        return LatestRatesResponse(
            data_source="+".join(sources_used) if sources_used else "unknown",
            delayed=True,
            delay_note=(
                "Keyless market feeds: fiat rates are daily/delayed; "
                "spot metals have a few-second delay (futures proxy on fallback)."
            ),
            as_of=as_of,
            simulated=False,
            base=base,
            quotes=quotes,
            disclaimer=DISCLAIMER,
        )

    async def get_pair_spot(
        self,
        pair: str,
        client: httpx.AsyncClient | None = None,
    ) -> tuple[float, str, str]:
        """Return (price, data_source, as_of) for any 6-char pair (e.g. EURUSD, USDJPY, XAUUSD)."""
        clean, base, quote = normalize_pair(pair)
        if base in SUPPORTED_METALS and quote == "USD":
            res = await self.get_latest_rates(base="USD", symbols=[base], client=client)
            q = res.quotes[0]
            return q.rate, q.data_source, q.as_of

        # For fiat pairs, query base directly or invert from USD
        try:
            res = await self.get_latest_rates(base=base, symbols=[quote], client=client)
            q = res.quotes[0]
            return q.rate, q.data_source, q.as_of
        except ProviderError:
            # Cross via USD
            res = await self.get_latest_rates(base="USD", symbols=[base, quote], client=client)
            by_q = {q.quote: q.rate for q in res.quotes}
            if base == "USD" and quote in by_q:
                return by_q[quote], res.data_source, res.as_of
            if quote == "USD" and base in by_q and by_q[base] > 0:
                return round(1.0 / by_q[base], 6), res.data_source, res.as_of
            if base in by_q and quote in by_q and by_q[base] > 0:
                return round(by_q[quote] / by_q[base], 6), res.data_source, res.as_of
            raise

    async def get_history(
        self,
        pair: str,
        interval: str = "1d",
        start: str | None = None,
        end: str | None = None,
        limit: int | None = None,
        client: httpx.AsyncClient | None = None,
    ) -> HistoryResult:
        clean, base, quote = normalize_pair(pair)
        now = datetime.now(UTC)
        end_str = end or now.strftime("%Y-%m-%d")
        if start is None:
            days = 365 if interval == "1d" else 30
            start_str = (now - timedelta(days=days)).strftime("%Y-%m-%d")
        else:
            start_str = start

        # Primary for OHLC bars: yfinance (OHLC + intraday + metals futures proxies)
        # Fallback for daily fiat: Frankfurter (ECB daily reference close)
        try:
            result = await self.yfinance.get_history(
                clean, interval=interval, start=start_str, end=end_str
            )
        except ProviderError as yf_err:
            if interval == "1d" and base not in SUPPORTED_METALS and quote not in SUPPORTED_METALS:
                result = await self.frankfurter.get_daily_history(
                    base=base, quote=quote, start=start_str, end=end_str, client=client
                )
            else:
                raise yf_err

        if limit is not None and len(result.bars) > limit:
            result.bars = result.bars[-limit:]
        return result

    async def get_providers_status(
        self, client: httpx.AsyncClient | None = None
    ) -> ProvidersStatusResponse:
        checked_at = utc_now_iso()
        results = await asyncio.gather(
            self.frankfurter.ping(client=client),
            self.open_er.ping(client=client),
            self.gold_api.ping(client=client),
            self.yfinance.ping(),
        )
        providers_meta = [self.frankfurter, self.open_er, self.gold_api, self.yfinance]
        health_list: list[ProviderHealth] = []
        for prov, (ok, latency, err) in zip(providers_meta, results, strict=True):
            health_list.append(
                ProviderHealth(
                    name=prov.name,
                    url=prov.url,
                    status="ok" if ok else "unavailable",
                    delay_note=prov.delay_note,
                    supports=list(prov.supports),
                    last_checked=checked_at,
                    latency_ms=latency if ok else None,
                    last_error=err,
                )
            )
        return ProvidersStatusResponse(providers=health_list, checked_at=checked_at)
