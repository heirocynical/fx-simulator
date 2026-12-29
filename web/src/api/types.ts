/**
 * Draft TypeScript types for the fx-simulator REST JSON API (/api).
 * Source of truth will be backend/openapi.json + CONTRACT.md once committed.
 */

export interface ProvenanceMeta {
  data_source: string;
  delayed: boolean;
  delay_note?: string;
  as_of: string;
  simulated?: boolean;
}

export type AssetClass = "major" | "cross" | "em" | "metal";
export type Timeframe = "15m" | "1h" | "1d";
export type TradeSide = "buy" | "sell";
export type DirectionPrediction = "up" | "down";

export interface MetaResponse extends ProvenanceMeta {
  app_version: string;
  environment: string;
  disclaimer: string;
}

export interface Instrument {
  symbol: string;
  base: string;
  quote: string;
  name: string;
  asset_class: AssetClass;
  pip_size: number;
  decimals: number;
  contract_size: number;
  typical_spread_pips: number;
}

export interface InstrumentsResponse extends ProvenanceMeta {
  instruments: Instrument[];
}

export interface RateQuote {
  symbol: string;
  base: string;
  quote: string;
  name: string;
  asset_class: AssetClass;
  rate: number;
  bid: number;
  ask: number;
  spread_pips: number;
  change_24h_pct: number;
  high_24h: number;
  low_24h: number;
  decimals: number;
  sparkline: number[];
}

export interface LatestRatesResponse extends ProvenanceMeta {
  base: string;
  quotes: RateQuote[];
}

export interface OhlcCandle {
  time: number;
  iso: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface HistoryResponse extends ProvenanceMeta {
  pair: string;
  timeframe: Timeframe;
  candles: OhlcCandle[];
}

export interface ProviderStatus {
  name: string;
  status: "ok" | "degraded" | "offline" | "mock";
  expected_delay_minutes: number;
  note: string;
}

export interface ProvidersStatusResponse extends ProvenanceMeta {
  providers: ProviderStatus[];
}

export interface BacktestRequest {
  pair: string;
  timeframe: Timeframe;
  start_date: string;
  end_date: string;
  side: TradeSide;
  hold_bars: number;
  size_lots: number;
  leverage: number;
  stop_loss_pips: number;
  take_profit_pips: number;
  initial_capital: number;
}

export interface BacktestTrade {
  pair: string;
  side: TradeSide;
  entry_time: number;
  entry_iso: string;
  entry_price: number;
  exit_time: number;
  exit_iso: string;
  exit_price: number;
  stop_loss_price: number;
  take_profit_price: number;
  exit_reason: "take_profit" | "stop_loss" | "hold_expired" | "margin_call";
  pips: number;
  gross_pnl: number;
  spread_cost: number;
  net_pnl: number;
  roe_pct: number;
  margin_used: number;
}

export interface EquityPoint {
  bar: number;
  time: number;
  iso: string;
  equity: number;
  drawdown_pct: number;
}

export interface BacktestSummary {
  initial_capital: number;
  ending_equity: number;
  net_pnl: number;
  return_pct: number;
  max_drawdown_pct: number;
  margin_used: number;
  risk_reward_planned: number;
  exit_reason: BacktestTrade["exit_reason"];
}

export interface BacktestResponse extends ProvenanceMeta {
  simulated: true;
  request: BacktestRequest;
  candles: OhlcCandle[];
  entry_index: number;
  exit_index: number;
  trade: BacktestTrade;
  equity_curve: EquityPoint[];
  summary: BacktestSummary;
}

export interface MonteCarloRequest {
  pair: string;
  side: TradeSide;
  size_lots: number;
  leverage: number;
  stop_loss_pips: number;
  take_profit_pips: number;
  initial_capital: number;
  n_paths: number;
  horizon_bars: number;
  annual_vol_pct: number;
  annual_drift_pct: number;
  seed?: number;
}

export interface MonteCarloFanPoint {
  step: number;
  p5: number;
  p25: number;
  p50: number;
  p75: number;
  p95: number;
}

export interface HistogramBin {
  label: string;
  min: number;
  max: number;
  count: number;
  isLoss: boolean;
}

export interface MonteCarloPercentiles {
  p5: number;
  p25: number;
  p50: number;
  p75: number;
  p95: number;
}

export interface MonteCarloResponse extends ProvenanceMeta {
  simulated: true;
  pair: string;
  n_paths: number;
  horizon_bars: number;
  initial_capital: number;
  probability_of_loss_pct: number;
  expected_pnl: number;
  percentiles: MonteCarloPercentiles;
  fan_series: MonteCarloFanPoint[];
  histogram: HistogramBin[];
}

export interface PaperPosition {
  id: string;
  pair: string;
  side: TradeSide;
  size_lots: number;
  leverage: number;
  entry_price: number;
  current_price: number;
  stop_loss_price: number | null;
  take_profit_price: number | null;
  opened_at: string;
  unrealized_pnl: number;
  pips: number;
}

export interface PaperClosedTrade {
  id: string;
  pair: string;
  side: TradeSide;
  size_lots: number;
  entry_price: number;
  exit_price: number;
  opened_at: string;
  closed_at: string;
  realized_pnl: number;
  pips: number;
}

export interface PaperSessionResponse extends ProvenanceMeta {
  simulated: true;
  session_id: string;
  starting_balance: number;
  balance: number;
  equity: number;
  unrealized_pnl: number;
  realized_pnl: number;
  tick_index: number;
  open_positions: PaperPosition[];
  closed_trades: PaperClosedTrade[];
}

export interface OpenPaperPositionRequest {
  pair: string;
  side: TradeSide;
  size_lots: number;
  leverage: number;
  stop_loss_pips?: number;
  take_profit_pips?: number;
}

export interface ChecklistOption {
  id: string;
  label: string;
  description: string;
}

export interface PracticeRoundResponse extends ProvenanceMeta {
  simulated: true;
  round_id: string;
  pair: string;
  timeframe: Timeframe;
  cutoff_index: number;
  hidden_count: number;
  visible_candles: OhlcCandle[];
  checklist_options: ChecklistOption[];
  prompt: string;
}

export interface PracticeRevealRequest {
  round_id: string;
  direction: DirectionPrediction;
  target_pips?: number;
  checklist_ids: string[];
}

export interface PracticeRevealResponse extends ProvenanceMeta {
  simulated: true;
  round_id: string;
  pair: string;
  prediction: DirectionPrediction;
  target_pips?: number;
  checklist_ids: string[];
  hidden_candles: OhlcCandle[];
  cutoff_close: number;
  reveal_close: number;
  actual_direction: DirectionPrediction;
  actual_move_pips: number;
  is_correct: boolean;
  target_hit: boolean;
  score_delta: number;
  feedback: string;
}

export interface PracticeHistoryEntry {
  round_id: string;
  pair: string;
  timeframe: Timeframe;
  timestamp: string;
  prediction: DirectionPrediction;
  actual_direction: DirectionPrediction;
  actual_move_pips: number;
  is_correct: boolean;
  target_hit: boolean;
  checklist_ids: string[];
}

export interface ChecklistStat {
  id: string;
  label: string;
  attempts: number;
  correct: number;
  accuracy_pct: number;
}

export interface PracticeStatsResponse extends ProvenanceMeta {
  simulated: true;
  total_rounds: number;
  correct_rounds: number;
  accuracy_pct: number;
  current_streak: number;
  best_streak: number;
  checklist_accuracy: ChecklistStat[];
  history: PracticeHistoryEntry[];
}

export interface DocSummary {
  slug: string;
  title: string;
  category: string;
  summary: string;
  reading_minutes: number;
  order: number;
}

export interface DocsListResponse extends ProvenanceMeta {
  docs: DocSummary[];
}

export interface DocDetailResponse extends ProvenanceMeta {
  slug: string;
  title: string;
  category: string;
  summary: string;
  reading_minutes: number;
  markdown: string;
}

export interface FxApiClient {
  readonly mode: "mock" | "http";
  getMeta(): Promise<MetaResponse>;
  getInstruments(): Promise<InstrumentsResponse>;
  getLatestRates(base?: string): Promise<LatestRatesResponse>;
  getHistory(params: {
    pair: string;
    timeframe: Timeframe;
    start?: string;
    end?: string;
  }): Promise<HistoryResponse>;
  getProvidersStatus(): Promise<ProvidersStatusResponse>;
  runBacktest(req: BacktestRequest): Promise<BacktestResponse>;
  runMonteCarlo(req: MonteCarloRequest): Promise<MonteCarloResponse>;
  getPaperSession(): Promise<PaperSessionResponse>;
  openPaperPosition(req: OpenPaperPositionRequest): Promise<PaperSessionResponse>;
  closePaperPosition(positionId: string): Promise<PaperSessionResponse>;
  advancePaperTick(): Promise<PaperSessionResponse>;
  resetPaperSession(): Promise<PaperSessionResponse>;
  getGameRound(params?: {
    pair?: string;
    timeframe?: Timeframe;
    roundNumber?: number;
  }): Promise<PracticeRoundResponse>;
  revealGameRound(req: PracticeRevealRequest): Promise<PracticeRevealResponse>;
  getGameStats(): Promise<PracticeStatsResponse>;
  listDocs(): Promise<DocsListResponse>;
  getDoc(slug: string): Promise<DocDetailResponse>;
}
