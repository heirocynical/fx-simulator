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

METAL_PAIRS = ("XAUUSD", "XAGUSD", "XPTUSD", "XPDUSD")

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
            r"\bpalladium\b",
            r"\bprecious[- ]metals?\b",
            r"\bLBMA\b",
            r"\bCOMEX\b",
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
        [
            r"\bgold\b",
            r"\bbullion\b",
            r"\bsilver\b",
            r"\bplatinum\b",
            r"\bpalladium\b",
            r"\bprecious[- ]metals?\b",
            r"\bLBMA\b",
            r"\bCOMEX\b",
            r"\bOPEC\b",
            r"\brecession\b",
            r"\bcurrency intervention\b",
        ],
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
    impact_reason: str | None = None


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


METAL_EXCLUSIONS = re.compile(
    r"\b(?:"
    r"gold[\s-]+rush(?:es)?|golden|goldman(?:\s+sachs)?|"
    r"(?:gold|silver|platinum)[\s-]+medals?|(?:gold|silver)[\s-]+medall?ists?|"
    r"silver[\s-]+linings?|silver[\s-]+screen|"
    r"platinum[\s-]+(?:credit[\s-]+)?cards?|platinum[\s-]+(?:records?|albums?|award|status|jubilee)|"
    r"(?:gold|silver|platinum)[\s-]+(?:anniversary|wedding|jubilee)|"
    r"gold[\s-]+coast|silver[\s-]+hair"
    r")\b",
    re.IGNORECASE,
)
GOLD_STANDARD = re.compile(r"\bgold[\s-]+standard\b", re.IGNORECASE)
MONETARY_CONTEXT = re.compile(
    r"\b(?:currenc(?:y|ies)|monetary|central\s+banks?|dollar|exchange[\s-]+rates?|"
    r"bretton\s+woods|convertibility|inflation|reserves?)\b",
    re.IGNORECASE,
)
METAL_MARKET_CONTEXT = re.compile(
    r"\b(?:prices?|priced|pricing|bullion|(?:troy\s+)?ounces?|oz|"
    r"XAU(?:USD)?|XAG(?:USD)?|XPT(?:USD)?|XPD(?:USD)?|COMEX|LBMA|"
    r"precious[\s-]+metals?|spot|futures|"
    r"markets?|rally|rallies|rallying|sell[\s-]?off|trad(?:e|es|ed|ing|ers)|"
    r"invest(?:ment|ments|or|ors|ing)|ETFs?|safe[\s-]+haven|"
    r"supply|supplies|demand|exports?|imports?|inventor(?:y|ies)|reserves?|"
    r"holdings?|mining|miners?|loans?)\b"
    r"|(?:\$|€|£)\s?\d",
    re.IGNORECASE,
)
METAL_MOVE = re.compile(
    r"\b(?:gold|silver|platinum|palladium)"
    r"(?:(?:\s*,\s*|\s+and\s+|\s*&\s*)(?:gold|silver|platinum|palladium))*"
    r"\s+(?:also\s+)?(?:falls?|fell|rises?|rose|"
    r"slides?|slid|climbs?|gains?|drops?|dropped|jumps?|jumped|"
    r"surges?|surged|rall(?:y|ies|ied)|slumps?|slumped|stead(?:y|ies)|"
    r"rebounds?|recover(?:s|ed)?|retreats?|"
    r"hits?\s+(?:a\s+)?(?:record|high|low)|ends?\s+(?:higher|lower)|"
    r"extends?\s+(?:gains|losses))\b",
    re.IGNORECASE,
)


def _metal_context(text: str, provider: str | None = None) -> tuple[str, set[str]]:
    """Return text without non-market metal mentions, and the metals to tag."""
    found: set[str] = set()
    sentences = re.split(r"(?<=[.!?;])\s+", text)
    cleaned: list[str] = []
    for sentence in sentences:
        sentence = METAL_EXCLUSIONS.sub(" ", sentence)
        if GOLD_STANDARD.search(sentence):
            without = GOLD_STANDARD.sub(" ", sentence)
            monetary = bool(MONETARY_CONTEXT.search(without))
            sentence = GOLD_STANDARD.sub("gold" if monetary else " ", sentence)
            if monetary:
                found.add("XAU")
        has_context = bool(METAL_MARKET_CONTEXT.search(sentence) or METAL_MOVE.search(sentence))
        if provider == "silver_institute":
            found.add("XAG")

        def detect(pattern: str, value: str = sentence) -> bool:
            return bool(re.search(pattern, value, re.IGNORECASE))

        for metal, word in (
            ("XAU", "gold"),
            ("XAG", "silver"),
            ("XPT", "platinum"),
            ("XPD", "palladium"),
        ):
            if detect(rf"\b{metal}(?:USD)?\b"):
                found.add(metal)
            if has_context and detect(rf"\b{word}\b"):
                found.add(metal)
        if detect(r"\bworld gold council\b"):
            found.add("XAU")
        other_bullion = detect(r"\b(?:silver|platinum|palladium)[\s-]+bullion\b")
        # A bullion dealer mentioned in a silver-specific article does not imply gold.
        silver_only = provider == "silver_institute" and not detect(r"\bgold\b")
        if detect(r"\bbullion\b") and not other_bullion and not silver_only:
            found.add("XAU")
        if detect(r"\bprecious[\s-]+metals?\b"):
            found.update(("XAU", "XAG", "XPT"))
        if detect(r"\b(?:COMEX|LBMA)\b"):
            found.update(("XAU", "XAG"))

        for metal, word in (
            ("XAU", "gold"),
            ("XAG", "silver"),
            ("XPT", "platinum"),
            ("XPD", "palladium"),
        ):
            if metal not in found:
                sentence = re.sub(rf"\b{word}\b", " ", sentence, flags=re.IGNORECASE)
        cleaned.append(sentence)
    return " ".join(cleaned), found


def classify(
    text: str,
    default_currencies: list[str] | None = None,
    provider: str | None = None,
) -> Classification:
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

    text, metals = _metal_context(text, provider)
    for inst in METAL_PAIRS:
        metal = inst[:3]
        if metal in metals:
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


ROUTINE_PATTERNS = [
    r"\\bcurrent account balances\\b",
    r"\\bmonetary base\\b",
    r"\\bmoney stock\\b",
    r"\\bmarket operations by\\b",
    r"\\btransactions (?:with the government|by)\\b",
    r"\\bcollateral accepted\\b",
    r"\\bprincipal figures\\b",
    r"\\bamounts outstanding\\b",
    r"\\btrends in the money market\\b",
    r"\\bbasic figures\\b",
    r"\\bbond market survey\\b",
    r"\\bconsumption activity index\\b",
    r"\\bdirect investment\\b",
    r"\\bscams?\\b",
    r"\\bwarning against\\b",
    r"\\benforcement actions\\b",
    r"\\bapproval of application\\b",
    r"\\breappointed\\b",
    r"\\bdeputy governor position\\b",
    r"\\bquestionnaire\\b",
    r"\\bcomment period\\b",
    r"\\bchallenge winners\\b",
    r"\\bpayment services\\b",
    r"\\bforum\\b",
    r"\bstandards advisory panel\b",
    r"\bcourt of directors\b",
    r"\bschedules?\b",
    r"\bauctions?\b",
    r"\bissuance calendar\b",
    r"\b(?:committee|meeting) dates\b",
    r"\bstatistics\b",
    r"\bstatistical\b",
    r"\b(?:accounts|balance of payments|flow of funds|liquidity indicators)\b",
    r"\bbonds held by\b",
    r"\baverage contract interest rates\b",
    r"\bindicators for\b",
    r"\b(?:producer|services|corporate goods) price index\b",
    r"\bresearch paper\b",
    r"\bworking paper\b",
    r"\bIMES\b",
    r"\bappoint(?:s|ed|ments?)\b",
    r"\bnominat(?:e|ed|ion)\b",
    r"\bresign(?:s|ed|ation)?\b",
    r"\bstep(?:s|ping)? down\b",
    r"\bfinalists?\b",
    r"\bnew director\b",
    r"\bbanknote.*\bdesign\b",
    r"\bbank ?notes?\b",
    r"\benforcement action\b",
    r"\binvites? comments?\b",
    r"\bconsultation\b",
    r"\bannual report\b",
    r"\binterim results\b",
    r"\bprofit distribution\b",
    r"\baward\b",
    r"\bconference\b",
    r"\bworkshop\b",
    r"\btreasury stock\b",
    r"\boperations? (?:plan|results)\b",
    r"\bdevelopments in real exports\b",
    r"\btranscript\b",
]
HIGH_VALUE_CENTRAL = re.compile(
    r"\b(FOMC statement|monetary policy (?:decision|decisions|assessment|statement)|"
    r"monetary policy summary|rate decision|summary of opinions|"
    r"minutes of the (?:federal open market committee|monetary policy meeting)|"
    r"bank rate (?:maintained|increased|reduced)|"
    r"(?:raises|lowers|cuts|hikes|holds|maintains|keeps) (?:the |its )?"
    r"(?:policy rate|interest rates?|bank rate|cash rate)|"
    r"change in (?:the )?guideline for money market operations|currency intervention)\b",
    re.IGNORECASE,
)


def is_routine_central_bank(title: str, summary: str | None = None) -> bool:
    """Identify routine central-bank notices from the headline."""
    text = re.sub(r"^\d{4}-\d{2}-\d{2}\s*-\s*", "", title)
    if re.search(r"\b(schedule|dates for|dates of)\b", text, re.I):
        return True
    if HIGH_VALUE_CENTRAL.search(text):
        # Commentary by an individual official is kept, but ordinary minutes of other
        # committees are checked below.
        return False
    if any(re.search(p, text, re.IGNORECASE) for p in ROUTINE_PATTERNS):
        return True
    if re.search(r"\bminutes\b", text, re.I) and not re.search(
        r"\b(FOMC|monetary policy|MPC|governing council)\b", text, re.I
    ):
        return True
    if re.search(r"\b(speech|speaks|remarks|lecture|address|keynote|testimony)\b", text, re.I):
        combined = f"{text} {summary or ''}"
        if not re.search(
            r"\b(monetary policy|inflation|interest rates?|policy rate|exchange rates?|"
            r"recession|financial stability)\b",
            combined,
            re.I,
        ):
            return True
    return False
