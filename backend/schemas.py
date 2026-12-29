"""Pydantic v2 request and response schemas for the FX Simulator API."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

# --- Shared metadata ---


class DataMetadata(BaseModel):
    """Standard provenance and freshness metadata carried by market responses."""

    data_source: str = Field(..., description="Primary provider that supplied this response.")
    delayed: bool = Field(
        True, description="Whether the data is delayed or reference-priced rather than tick-live."
    )
    delay_note: str = Field(
        ..., description="Human-readable description of expected delay or proxy nature."
    )
    as_of: str = Field(..., description="ISO-8601 UTC timestamp of the underlying data.")
    simulated: bool = Field(False, description="True only when output is mathematically simulated.")


# --- Meta ---


class MetaResponse(BaseModel):
    app_name: str
    version: str
    disclaimer: str
    simulation_warning: str
    supported_intervals: list[str]
    asset_classes: list[str]
    providers: list[str]


# --- Instruments & Provider Status ---


class Instrument(BaseModel):
    pair: str = Field(..., examples=["EURUSD", "USDJPY", "XAUUSD"])
    base: str = Field(..., examples=["EUR", "USD", "XAU"])
    quote: str = Field(..., examples=["USD", "JPY"])
    name: str = Field(..., examples=["Euro / US Dollar", "Gold Spot / US Dollar"])
    asset_class: Literal["fx", "metal"]
    pip_size: float = Field(..., examples=[0.0001, 0.01])
    is_proxy: bool = Field(
        False,
        description="True when historical OHLC comes from a futures proxy (e.g. GC=F for XAUUSD).",
    )
    proxy_symbol: str | None = Field(None, examples=["GC=F", "SI=F", "PL=F"])
    proxy_note: str | None = None
    providers: list[str]


class InstrumentsResponse(BaseModel):
    count: int
    instruments: list[Instrument]
    disclaimer: str


class ProviderHealth(BaseModel):
    name: str
    url: str
    status: Literal["ok", "degraded", "unavailable", "unknown"]
    delay_note: str
    supports: list[str]
    last_checked: str | None = None
    latency_ms: float | None = None
    last_error: str | None = None


class ProvidersStatusResponse(BaseModel):
    providers: list[ProviderHealth]
    checked_at: str


# --- Rates & History ---


class RateQuote(BaseModel):
    pair: str
    base: str
    quote: str
    rate: float
    asset_class: Literal["fx", "metal"]
    data_source: str
    delayed: bool
    delay_note: str
    as_of: str
    change_24h: float | None = Field(
        None,
        description=(
            "Approximate daily change: latest daily close minus the previous daily close. "
            "Only with include=change; null if unavailable."
        ),
    )
    change_pct_24h: float | None = Field(
        None, description="change_24h as a percentage of the previous daily close (1.5 = 1.5%)."
    )
    sparkline: list[float] | None = Field(
        None, description="Up to 30 recent daily closes, oldest first. Only with include=sparkline."
    )
    sparkline_interval: str | None = Field(
        None, description="'1d' when change or sparkline data is present; otherwise null."
    )
    sparkline_source: str | None = Field(
        None, description="Provider of the daily series used for change and sparkline."
    )
    sparkline_is_proxy: bool | None = Field(
        None, description="True when the daily series is a metals futures proxy."
    )


class LatestRatesResponse(DataMetadata):
    base: str
    quotes: list[RateQuote]
    disclaimer: str


class OHLCBar(BaseModel):
    timestamp: str = Field(..., description="ISO-8601 UTC timestamp.")
    open: float
    high: float
    low: float
    close: float
    volume: float | None = None


class IndicatorSeries(BaseModel):
    sma_20: list[float | None] = Field(default_factory=list)
    ema_20: list[float | None] = Field(default_factory=list)
    rsi_14: list[float | None] = Field(default_factory=list)
    macd: list[float | None] = Field(default_factory=list)
    macd_signal: list[float | None] = Field(default_factory=list)
    macd_hist: list[float | None] = Field(default_factory=list)
    bb_upper: list[float | None] = Field(default_factory=list)
    bb_middle: list[float | None] = Field(default_factory=list)
    bb_lower: list[float | None] = Field(default_factory=list)
    atr_14: list[float | None] = Field(default_factory=list)


class HistoryResponse(DataMetadata):
    pair: str
    interval: str
    is_proxy: bool = False
    proxy_note: str | None = None
    bars: list[OHLCBar]
    indicators: IndicatorSeries | None = None


# --- Strategy Backtester ---


class ManualEntry(BaseModel):
    timestamp: str = Field(
        ..., description="ISO-8601 date/timestamp of signal bar; filled at the next bar's open."
    )
    direction: Literal["long", "short"]


class CostAssumptions(BaseModel):
    spread_pips: float = Field(1.0, ge=0.0, le=500.0)
    commission_per_trade: float = Field(0.0, ge=0.0, le=1000.0)
    slippage_pips: float = Field(0.2, ge=0.0, le=500.0)


class BacktestRequest(BaseModel):
    pair: str = Field("EURUSD", examples=["EURUSD", "USDJPY", "XAUUSD"])
    interval: Literal["1d", "1h", "15m", "5m"] = "1d"
    start: str = Field(..., examples=["2025-01-01"])
    end: str = Field(..., examples=["2026-12-29"])
    strategy: Literal["sma_crossover", "rsi_threshold", "breakout", "manual"] = "sma_crossover"
    strategy_params: dict[str, Any] = Field(
        default_factory=dict,
        description=(
            "Rule parameters: sma_crossover(fast=10, slow=30), "
            "rsi_threshold(period=14, oversold=30, overbought=70), "
            "breakout(lookback=20)."
        ),
    )
    manual_entries: list[ManualEntry] = Field(default_factory=list)
    hold_bars: int = Field(10, ge=1, le=500)
    position_size: float = Field(
        10000.0, gt=0.0, description="Notional units of base currency per trade."
    )
    initial_capital: float = Field(10000.0, gt=0.0)
    leverage: float = Field(10.0, ge=1.0, le=100.0)
    stop_loss_pct: float | None = Field(1.0, gt=0.0, le=50.0)
    take_profit_pct: float | None = Field(2.0, gt=0.0, le=100.0)
    costs: CostAssumptions = Field(default_factory=CostAssumptions)


class TradeRecord(BaseModel):
    trade_id: int
    direction: Literal["long", "short"]
    signal_time: str
    entry_time: str
    exit_time: str
    entry_price: float
    exit_price: float
    units: float
    gross_pnl: float
    costs_paid: float
    net_pnl: float
    return_pct: float
    exit_reason: Literal["stop_loss", "take_profit", "hold_time", "end_of_data", "liquidation"]


class EquityPoint(BaseModel):
    timestamp: str
    equity: float
    drawdown_pct: float
    position: Literal["flat", "long", "short"]


class BacktestSummary(BaseModel):
    initial_capital: float
    final_equity: float
    net_pnl: float
    total_return_pct: float
    max_drawdown_pct: float
    total_trades: int
    winning_trades: int
    losing_trades: int
    win_rate_pct: float
    profit_factor: float | None = Field(
        None, description="Gross profit / gross loss; null if no losing trades."
    )
    avg_trade_pnl: float
    exposure_pct: float = Field(..., description="Percent of bars with an open position.")
    margin_call_events: int
    liquidated: bool


class BacktestResponse(DataMetadata):
    pair: str
    interval: str
    strategy: str
    same_bar_rule: str = (
        "Conservative: if both stop-loss and take-profit lie within the same bar's "
        "high-low range, the stop-loss is assumed to trigger first."
    )
    execution_rule: str = (
        "No lookahead: signals computed on bar t close are filled at bar t+1 open."
    )
    cost_assumptions: CostAssumptions
    summary: BacktestSummary
    trades: list[TradeRecord]
    equity_curve: list[EquityPoint]
    disclaimer: str


# --- Monte Carlo Simulation ---


class MonteCarloRequest(BaseModel):
    pair: str = Field("EURUSD", examples=["EURUSD", "XAUUSD"])
    interval: Literal["1d", "1h"] = "1d"
    lookback_days: int = Field(252, ge=30, le=1825)
    horizon_steps: int = Field(30, ge=5, le=252)
    num_paths: int = Field(500, ge=50, le=5000)
    method: Literal["block_bootstrap", "gbm", "garch_lite"] = "block_bootstrap"
    block_size: int = Field(5, ge=2, le=30)
    seed: int = Field(42, ge=0, le=2_147_483_647)
    direction: Literal["long", "short"] = "long"
    position_size: float = Field(10000.0, gt=0.0)
    initial_capital: float = Field(10000.0, gt=0.0)
    leverage: float = Field(10.0, ge=1.0, le=100.0)
    stop_loss_pct: float | None = Field(1.5, gt=0.0, le=50.0)
    take_profit_pct: float | None = Field(3.0, gt=0.0, le=100.0)
    costs: CostAssumptions = Field(default_factory=CostAssumptions)


class FanChartPoint(BaseModel):
    step: int
    p5: float
    p25: float
    p50: float
    p75: float
    p95: float


class HistogramBin(BaseModel):
    bin_start: float
    bin_end: float
    count: int


class MonteCarloResponse(DataMetadata):
    simulated: bool = True
    simulation_warning: str
    pair: str
    interval: str
    method: str
    seed: int
    start_price: float
    horizon_steps: int
    num_paths: int
    sample_paths: list[list[float]] = Field(
        ..., description="Subset of simulated price paths (up to 25) for plotting."
    )
    fan_chart: list[FanChartPoint]
    pnl_histogram: list[HistogramBin]
    mean_pnl: float
    median_pnl: float
    std_pnl: float
    prob_profit_pct: float
    prob_hit_stop_pct: float
    prob_hit_target_pct: float
    prob_liquidation_pct: float
    var_95: float = Field(..., description="95% Value at Risk (loss magnitude, positive = loss).")
    cvar_95: float = Field(..., description="95% Conditional VaR / Expected Shortfall.")
    var_99: float
    cvar_99: float
    disclaimer: str


# --- Forward Paper Trading ---


class PaperOpenRequest(BaseModel):
    account_id: str = Field("default", min_length=1, max_length=64)
    pair: str = Field("EURUSD", examples=["EURUSD", "XAUUSD"])
    direction: Literal["long", "short"]
    units: float = Field(10000.0, gt=0.0)
    leverage: float = Field(10.0, ge=1.0, le=100.0)
    stop_loss: float | None = Field(None, gt=0.0)
    take_profit: float | None = Field(None, gt=0.0)
    note: str = Field("", max_length=280)


class PaperPosition(BaseModel):
    position_id: str
    account_id: str
    pair: str
    direction: Literal["long", "short"]
    units: float
    leverage: float
    entry_price: float
    current_price: float
    margin_required: float
    unrealized_pnl: float
    unrealized_pnl_pct: float
    stop_loss: float | None = None
    take_profit: float | None = None
    opened_at: str
    note: str = ""
    data_source: str


class PaperClosedTrade(BaseModel):
    position_id: str
    account_id: str
    pair: str
    direction: Literal["long", "short"]
    units: float
    leverage: float
    entry_price: float
    exit_price: float
    realized_pnl: float
    return_pct: float
    opened_at: str
    closed_at: str
    note: str = ""


class PaperPortfolioResponse(DataMetadata):
    account_id: str
    starting_balance: float
    cash_balance: float
    equity: float
    unrealized_pnl: float
    realized_pnl: float
    margin_used: float
    free_margin: float
    open_positions: list[PaperPosition]
    closed_trades: list[PaperClosedTrade]
    disclaimer: str


# --- Chart-Reading Practice Game ---


EvidenceItem = Literal["trend", "support_resistance", "patterns", "indicators"]


class GameRoundRequest(BaseModel):
    user_id: str = Field("default", min_length=1, max_length=64)
    pair: str = Field("EURUSD", examples=["EURUSD", "GBPUSD", "USDJPY", "XAUUSD"])
    interval: Literal["1d", "1h"] = "1d"
    lookback_bars: int = Field(60, ge=25, le=180)
    horizon_bars: int = Field(10, ge=3, le=40)
    include_hints: bool = True
    seed: int | None = Field(None, description="Optional seed for deterministic round selection.")


class AnonymousBar(BaseModel):
    """Bar with real timestamps stripped so the historical date cannot leak the outcome."""

    bar_index: int
    open: float
    high: float
    low: float
    close: float
    volume: float | None = None


class PatternDetection(BaseModel):
    bar_index: int
    pattern: Literal["bullish_engulfing", "bearish_engulfing", "doji", "hammer"]
    bias: Literal["bullish", "bearish", "neutral"]


class GameHints(BaseModel):
    indicators: IndicatorSeries
    patterns: list[PatternDetection]


class GameRoundResponse(DataMetadata):
    round_id: str
    pair: str
    interval: str
    horizon_bars: int
    last_close: float
    visible_bars: list[AnonymousBar]
    hints: GameHints | None = None
    is_proxy: bool = Field(
        False, description="True when the round uses proxy data, such as metals futures."
    )
    proxy_note: str | None = Field(
        None, description="Explanation of the proxy data; contains no dates."
    )
    disclaimer: str


class GameRevealRequest(BaseModel):
    round_id: str
    user_id: str = Field("default", min_length=1, max_length=64)
    prediction: Literal["up", "down", "target"]
    target_price: float | None = Field(
        None, gt=0.0, description="Required when prediction == 'target'."
    )
    confidence: float = Field(0.6, ge=0.0, le=1.0)
    evidence: list[EvidenceItem] = Field(default_factory=list)
    notes: str = Field("", max_length=500)


class CalibrationBucket(BaseModel):
    bucket: str
    count: int
    avg_confidence: float
    actual_accuracy: float


class BreakdownStat(BaseModel):
    key: str
    rounds: int
    correct: int
    accuracy_pct: float


class RecentGameRecord(BaseModel):
    round_id: str
    pair: str
    interval: str
    prediction: str
    actual_direction: str
    correct: bool
    score: float
    played_at: str


class GameStatsResponse(BaseModel):
    user_id: str
    total_rounds: int
    correct_rounds: int
    accuracy_pct: float
    current_streak: int
    best_streak: int
    avg_score: float
    calibration: list[CalibrationBucket]
    by_pair: list[BreakdownStat]
    by_evidence: list[BreakdownStat]
    recent_history: list[RecentGameRecord]


class GameRevealResponse(BaseModel):
    round_id: str
    pair: str
    interval: str
    prediction: str
    target_price: float | None = None
    actual_direction: Literal["up", "down", "flat"]
    entry_price: float
    exit_price: float
    actual_return_pct: float
    correct: bool
    score: float = Field(..., ge=0.0, le=100.0)
    cutoff_date: str
    visible_dates: list[str] | None = Field(
        None,
        description=(
            "Timestamps of the bars that were visible before the reveal, in the same order. "
            "Returned only after the reveal; null for rounds created before this field existed."
        ),
    )
    is_proxy: bool = False
    proxy_note: str | None = None
    revealed_bars: list[OHLCBar]
    feedback: str
    stats: GameStatsResponse


# --- Learning Docs ---


class DocSummary(BaseModel):
    slug: str
    title: str
    summary: str
    order: int = Field(..., description="Position in the full guide list, ascending.")
    reading_time_min: int
    tags: list[str]
    category: str = Field(
        "Learn", description="Navigation group display name: 'Learn' or 'Market drivers'."
    )
    section: str = Field(
        "learn", description="Stable navigation group id: 'learn' or 'market-drivers'."
    )


class DocsListResponse(BaseModel):
    count: int
    docs: list[DocSummary]
    disclaimer: str


class DocDetailResponse(DocSummary):
    content_markdown: str
    disclaimer: str


# --- Market news ---

NewsCategory = Literal[
    "central_bank",
    "inflation",
    "jobs",
    "growth",
    "trade",
    "geopolitics",
    "commodities",
    "risk_sentiment",
    "admin",
    "other",
]
NewsImpact = Literal["high", "med", "low"]


class SentimentHint(BaseModel):
    score: float = Field(..., ge=-1.0, le=1.0, description="Lexicon score from -1 to 1.")
    label: Literal["positive", "negative", "neutral"]
    heuristic: bool = Field(True, description="Always true: a keyword heuristic, not a model.")


class NewsItem(BaseModel):
    id: str = Field(..., description="Stable hash of the normalized URL.")
    title: str
    source: str = Field(..., description="Publisher name, e.g. 'Federal Reserve' or a domain.")
    source_url: str = Field(..., description="Publisher homepage.")
    url: str
    published_at: str = Field(..., description="Publication time in UTC, ISO-8601 with Z.")
    summary: str | None = Field(
        None, description="Short excerpt from the feed description, at most ~300 characters."
    )
    instruments: list[str] = Field(default_factory=list)
    currencies: list[str] = Field(default_factory=list)
    category: NewsCategory = "other"
    impact: NewsImpact = "low"
    impact_reason: str | None = Field(
        None, description="Rule that determined the impact label; null if no rule matched."
    )
    is_routine: bool = Field(
        False, description="Routine central-bank administrative, statistical, or general item."
    )
    sentiment_hint: SentimentHint
    provider: str = Field(..., description="Provider that supplied the item, e.g. 'fed', 'gdelt'.")


class NewsProviderStatus(BaseModel):
    provider: str
    status: Literal["ok", "stale", "error", "disabled", "timeout", "refreshing"]
    items: int = 0
    cached: bool = False
    error: str | None = None
    note: str | None = None
    fetched_at: str | None = None


class NewsResponse(BaseModel):
    data_source: str
    delayed: bool = True
    delay_note: str
    as_of: str
    count: int
    total_matched: int
    items: list[NewsItem]
    providers: list[NewsProviderStatus]
    sentiment_disclaimer: str
    disclaimer: str


class CalendarEvent(BaseModel):
    id: str
    time_utc: str = Field(..., description="Event time converted to UTC, ISO-8601 with Z.")
    time_iso: str = Field(..., description="Event time as published, ISO-8601 with its offset.")
    country: str = Field(..., description="Country code as published by the calendar.")
    currency: str
    title: str
    impact: Literal["high", "med", "low", "holiday"]
    forecast: str | None = None
    previous: str | None = None
    actual: str | None = None
    source: str = "ForexFactory"


class CalendarResponse(BaseModel):
    range: Literal["this_week", "next_week", "both"] = "this_week"
    data_source: str
    delayed: bool = True
    delay_note: str
    as_of: str
    stale: bool = False
    count: int
    events: list[CalendarEvent]
    providers: list[NewsProviderStatus]
    disclaimer: str


class NewsSourceInfo(BaseModel):
    provider: str
    name: str
    kind: Literal["api", "rss", "calendar"]
    homepage: str
    feed_url: str
    attribution: str
    terms_note: str
    requires_key: bool = False
    enabled: bool = True
    ttl_seconds: int
    status: Literal["ok", "stale", "error", "disabled", "timeout", "refreshing", "unknown"] = (
        "unknown"
    )
    last_success_at: str | None = None
    last_error: str | None = None
    items: int | None = None


class NewsSourcesResponse(BaseModel):
    sources: list[NewsSourceInfo]
    disclaimer: str
