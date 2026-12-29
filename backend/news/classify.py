"""Keyword rules that tag news with currencies, instruments, category, impact, and sentiment."""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from backend.schemas import SentimentHint

SENTIMENT_DISCLAIMER = (
    "sentiment_hint is a simple keyword heuristic, not a forecast or trading signal. "
    "Educational only, not financial advice."
)

# (currency, patterns) — central banks, officials, and country names.
CURRENCY_RULES: list[tuple[str, list[str]]] = [
    (
        "USD",
        [
            r"\bFed\b",
            r"\bFOMC\b",
            r"\bFederal Reserve\b",
            r"\bPowell\b",
            r"\bU\.?S\.? dollar\b",
            r"\bdollar\b",
            r"\bgreenback\b",
            r"\bUSD\b",
            r"\bTreasury yields?\b",
            r"\bUnited States\b",
            r"\bUS (?:CPI|inflation|jobs|payrolls|economy)\b",
        ],
    ),
    (
        "EUR",
        [
            r"\bECB\b",
            r"\bEuropean Central Bank\b",
            r"\bLagarde\b",
            r"\beuro(?:zone| area)?\b",
            r"\bEUR\b",
            r"\bSchnabel\b",
            r"\bLane\b",
        ],
    ),
    (
        "JPY",
        [
            r"\bBoJ\b",
            r"\bBOJ\b",
            r"\bBank of Japan\b",
            r"\bUeda\b",
            r"\byen\b",
            r"\bJPY\b",
            r"\bJapan(?:ese)?\b",
        ],
    ),
    (
        "GBP",
        [
            r"\bBoE\b",
            r"\bBank of England\b",
            r"\bBailey\b",
            r"\bsterling\b",
            r"\bpound\b",
            r"\bGBP\b",
            r"\bUK\b",
            r"\bBritish\b",
            r"\bMonetary Policy Committee\b",
        ],
    ),
    (
        "CHF",
        [
            r"\bSNB\b",
            r"\bSwiss National Bank\b",
            r"\bSwiss franc\b",
            r"\bfranc\b",
            r"\bCHF\b",
            r"\bSwitzerland\b",
            r"\bSwiss\b",
        ],
    ),
    (
        "AUD",
        [
            r"\bRBA\b",
            r"\bReserve Bank of Australia\b",
            r"\bAussie\b",
            r"\bAUD\b",
            r"\bAustralia(?:n)?\b",
            r"\biron ore\b",
        ],
    ),
    (
        "CAD",
        [
            r"\bBoC\b",
            r"\bBank of Canada\b",
            r"\bloonie\b",
            r"\bCAD\b",
            r"\bCanad(?:a|ian)\b",
            r"\bcrude\b",
            r"\boil prices?\b",
            r"\bOPEC\b",
        ],
    ),
    ("NZD", [r"\bRBNZ\b", r"\bkiwi\b", r"\bNZD\b", r"\bNew Zealand\b"]),
    (
        "NOK",
        [
            r"\bNorges Bank\b",
            r"\bNOK\b",
            r"\bNorw(?:ay|egian)\b",
            r"\bcrude\b",
            r"\boil prices?\b",
            r"\bOPEC\b",
        ],
    ),
    (
        "CNY",
        [
            r"\bPBoC\b",
            r"\bPBOC\b",
            r"\bPeople's Bank of China\b",
            r"\byuan\b",
            r"\brenminbi\b",
            r"\bCNY\b",
            r"\bCNH\b",
            r"\bChin(?:a|ese)\b",
        ],
    ),
    ("MXN", [r"\bBanxico\b", r"\bpeso\b", r"\bMXN\b", r"\bMexico\b"]),
]

INSTRUMENT_RULES: list[tuple[str, list[str]]] = [
    ("XAUUSD", [r"\bgold\b", r"\bbullion\b", r"\bXAU\b"]),
    ("XAGUSD", [r"\bsilver\b", r"\bXAG\b"]),
    ("XPTUSD", [r"\bplatinum\b", r"\bXPT\b"]),
]

KNOWN_CURRENCIES = {c for c, _ in CURRENCY_RULES} | {
    "SEK",
    "ZAR",
    "TRY",
    "INR",
    "BRL",
    "KRW",
    "SGD",
    "HKD",
    "PLN",
}

CATEGORY_RULES: list[tuple[str, list[str]]] = [
    (
        "central_bank",
        [
            r"\bcentral bank",
            r"\bmonetary policy\b",
            r"\brate (?:decision|hike|cut)s?\b",
            r"\bFOMC\b",
            r"\bFed\b",
            r"\bFederal Reserve\b",
            r"\bECB\b",
            r"\bBoJ\b",
            r"\bBOJ\b",
            r"\bBank of (?:Japan|England|Canada)\b",
            r"\bSNB\b",
            r"\bRBA\b",
            r"\bpolicy rate\b",
            r"\bBank Rate\b",
            r"\bquantitative\b",
            r"\bPowell\b",
            r"\bLagarde\b",
            r"\bUeda\b",
            r"\bBailey\b",
        ],
    ),
    (
        "inflation",
        [
            r"\binflation\b",
            r"\bCPI\b",
            r"\bPPI\b",
            r"\bprice index\b",
            r"\bdeflation\b",
            r"\bPCE\b",
        ],
    ),
    (
        "jobs",
        [
            r"\bpayrolls?\b",
            r"\bnonfarm\b",
            r"\bunemployment\b",
            r"\bjobless\b",
            r"\bemployment\b",
            r"\blabou?r market\b",
            r"\bwages?\b",
            r"\bjobs\b",
        ],
    ),
    (
        "growth",
        [
            r"\bGDP\b",
            r"\brecession\b",
            r"\bPMI\b",
            r"\bgrowth\b",
            r"\bretail sales\b",
            r"\bindustrial production\b",
            r"\beconomic activity\b",
        ],
    ),
    (
        "trade",
        [
            r"\btariffs?\b",
            r"\btrade (?:war|deal|deficit|surplus|talks|balance)\b",
            r"\bexports?\b",
            r"\bimports?\b",
        ],
    ),
    (
        "geopolitics",
        [
            r"\bwar\b",
            r"\binvasion\b",
            r"\bsanctions?\b",
            r"\bgeopolitical\b",
            r"\bconflict\b",
            r"\belection\b",
            r"\bmilitary\b",
            r"\bceasefire\b",
            r"\bmissile",
        ],
    ),
    (
        "commodities",
        [
            r"\bgold\b",
            r"\bbullion\b",
            r"\bsilver\b",
            r"\bplatinum\b",
            r"\boil\b",
            r"\bcrude\b",
            r"\bOPEC\b",
            r"\biron ore\b",
            r"\bcommodit",
        ],
    ),
    (
        "risk_sentiment",
        [
            r"\brisk[- ](?:off|on|appetite|sentiment)\b",
            r"\bstocks?\b",
            r"\bequit(?:y|ies)\b",
            r"\bWall Street\b",
            r"\bsafe[- ]haven\b",
            r"\bvolatil",
        ],
    ),
]

# Ordered: first match wins. Each entry is (impact, reason label, patterns).
IMPACT_RULES: list[tuple[str, str, list[str]]] = [
    (
        "high",
        "central bank rate decision",
        [
            r"\bFOMC statement\b",
            r"\bmonetary policy (?:decision|statement|assessment)s?\b",
            r"\brate decision\b",
            r"\b(?:raises|lowers|cuts|hikes|holds|maintains|keeps) "
            r"(?:the |its )?(?:policy |key |benchmark |target )?(?:rate|Bank Rate)\b",
            r"\bpolicy rate\b.*\b(?:basis points|%)",
            r"\bBank Rate (?:maintained|increased|reduced)",
            r"\binterest rate decision\b",
        ],
    ),
    ("high", "inflation release (CPI)", [r"\bCPI\b", r"\binflation (?:data|report|figures)\b"]),
    (
        "high",
        "jobs report (NFP)",
        [
            r"\bnonfarm\b",
            r"\bnon-farm\b",
            r"\bpayrolls\b",
            r"\bjobs report\b",
            r"\bemployment report\b",
        ],
    ),
    (
        "high",
        "war or military conflict",
        [r"\bwar\b", r"\binvasion\b", r"\binvades?\b", r"\bmilitary strike", r"\bceasefire\b"],
    ),
    ("high", "sanctions", [r"\bsanctions?\b"]),
    (
        "med",
        "central bank communication",
        [
            r"\bFOMC\b",
            r"\bFed\b",
            r"\bFederal Reserve\b",
            r"\bECB\b",
            r"\bBank of Japan\b",
            r"\bBoJ\b",
            r"\bBOJ\b",
            r"\bBank of England\b",
            r"\bSNB\b",
            r"\bSwiss National Bank\b",
            r"\bRBA\b",
            r"\bBank of Canada\b",
            r"\bcentral bank",
            r"\bmonetary policy\b",
            r"\bPowell\b",
            r"\bLagarde\b",
            r"\bUeda\b",
            r"\bBailey\b",
            r"\binterest rates?\b",
        ],
    ),
    (
        "med",
        "macroeconomic data",
        [
            r"\binflation\b",
            r"\bGDP\b",
            r"\bPMI\b",
            r"\bretail sales\b",
            r"\bunemployment\b",
            r"\bjobless\b",
            r"\bPPI\b",
            r"\btrade (?:deficit|surplus|balance)\b",
            r"\btariffs?\b",
        ],
    ),
    (
        "med",
        "market-moving commodity or risk news",
        [r"\bgold\b", r"\bOPEC\b", r"\brecession\b", r"\bcurrency intervention\b"],
    ),
]

POSITIVE_WORDS = {
    "gain",
    "gains",
    "rise",
    "rises",
    "rising",
    "rally",
    "rallies",
    "surge",
    "surges",
    "jump",
    "jumps",
    "climb",
    "climbs",
    "strengthen",
    "strengthens",
    "stronger",
    "advance",
    "advances",
    "rebound",
    "rebounds",
    "boost",
    "boosts",
    "optimism",
    "beat",
    "beats",
    "higher",
    "upbeat",
    "recovery",
    "hawkish",
    "soar",
    "soars",
}
NEGATIVE_WORDS = {
    "fall",
    "falls",
    "falling",
    "drop",
    "drops",
    "decline",
    "declines",
    "slump",
    "slumps",
    "plunge",
    "plunges",
    "slide",
    "slides",
    "sink",
    "sinks",
    "weaken",
    "weakens",
    "weaker",
    "tumble",
    "tumbles",
    "loss",
    "losses",
    "fear",
    "fears",
    "recession",
    "crisis",
    "lower",
    "dovish",
    "selloff",
    "sell-off",
    "slows",
    "slowdown",
    "miss",
    "misses",
    "worries",
}

PAIR_RE = re.compile(r"\b([A-Z]{3})\s*/\s*([A-Z]{3})\b|\b([A-Z]{6})\b")


@dataclass
class Classification:
    currencies: list[str] = field(default_factory=list)
    instruments: list[str] = field(default_factory=list)
    category: str = "other"
    impact: str = "low"
    impact_reason: str = "no high- or medium-impact rule matched"


def _matches(patterns: list[str], text: str) -> bool:
    return any(
        re.search(p, text, re.IGNORECASE if p.islower() or "\\" in p else 0) for p in patterns
    )


def _hit(patterns: list[str], text: str) -> bool:
    # Acronyms such as Fed, ECB, BoJ are matched case-sensitively to avoid words like "fed up".
    for p in patterns:
        flags = 0 if re.search(r"\\b[A-Z]{2,4}\\b", p) else re.IGNORECASE
        if re.search(p, text, flags):
            return True
    return False


def classify(text: str, default_currencies: list[str] | None = None) -> Classification:
    result = Classification()
    currencies: list[str] = list(default_currencies or [])
    instruments: list[str] = []

    for cur, patterns in CURRENCY_RULES:
        if _hit(patterns, text) and cur not in currencies:
            currencies.append(cur)

    for m in PAIR_RE.finditer(text):
        a, b = (m.group(1), m.group(2)) if m.group(1) else (m.group(3)[:3], m.group(3)[3:])
        if a in KNOWN_CURRENCIES and b in KNOWN_CURRENCIES and a != b:
            pair = f"{a}{b}"
            if pair not in instruments:
                instruments.append(pair)
            for c in (a, b):
                if c not in currencies:
                    currencies.append(c)

    for inst, patterns in INSTRUMENT_RULES:
        if _hit(patterns, text):
            metal = inst[:3]
            for code in (metal, inst):
                if code not in instruments:
                    instruments.append(code)
            if metal not in currencies:
                currencies.append(metal)

    for category, patterns in CATEGORY_RULES:
        if _hit(patterns, text):
            result.category = category
            break

    for impact, reason, patterns in IMPACT_RULES:
        if _hit(patterns, text):
            result.impact = impact
            result.impact_reason = reason
            break

    result.currencies = currencies
    result.instruments = instruments
    return result


def sentiment_hint(text: str) -> SentimentHint:
    words = re.findall(r"[a-z][a-z-]+", text.lower())
    pos = sum(w in POSITIVE_WORDS for w in words)
    neg = sum(w in NEGATIVE_WORDS for w in words)
    total = pos + neg
    score = 0.0 if total == 0 else round((pos - neg) / total, 3)
    label = "positive" if score > 0.15 else "negative" if score < -0.15 else "neutral"
    return SentimentHint(score=score, label=label, heuristic=True)
