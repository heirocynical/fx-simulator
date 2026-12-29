import type { components } from "./openapi.generated";

export type MetaResponse = components["schemas"]["MetaResponse"];
export type Instrument = components["schemas"]["Instrument"];
export type InstrumentsResponse = components["schemas"]["InstrumentsResponse"];
export type ProviderHealth = components["schemas"]["ProviderHealth"];
export type ProvidersStatusResponse = components["schemas"]["ProvidersStatusResponse"];
export type RateQuote = components["schemas"]["RateQuote"];
export type LatestRatesResponse = components["schemas"]["LatestRatesResponse"];
export type OHLCBar = components["schemas"]["OHLCBar"];
export type IndicatorSeries = components["schemas"]["IndicatorSeries"];
export type HistoryResponse = components["schemas"]["HistoryResponse"];
export type CostAssumptions = components["schemas"]["CostAssumptions"];
export type ManualEntry = components["schemas"]["ManualEntry"];
export type BacktestRequest = components["schemas"]["BacktestRequest"];
export type TradeRecord = components["schemas"]["TradeRecord"];
export type EquityPoint = components["schemas"]["EquityPoint"];
export type BacktestSummary = components["schemas"]["BacktestSummary"];
export type BacktestResponse = components["schemas"]["BacktestResponse"];
export type MonteCarloRequest = components["schemas"]["MonteCarloRequest"];
export type FanChartPoint = components["schemas"]["FanChartPoint"];
export type HistogramBin = components["schemas"]["HistogramBin"];
export type MonteCarloResponse = components["schemas"]["MonteCarloResponse"];
export type PaperOpenRequest = components["schemas"]["PaperOpenRequest"];
export type PaperPosition = components["schemas"]["PaperPosition"];
export type PaperClosedTrade = components["schemas"]["PaperClosedTrade"];
export type PaperPortfolioResponse = components["schemas"]["PaperPortfolioResponse"];
export type GameRoundRequest = components["schemas"]["GameRoundRequest"];
export type AnonymousBar = components["schemas"]["AnonymousBar"];
export type PatternDetection = components["schemas"]["PatternDetection"];
export type GameHints = components["schemas"]["GameHints"];
export type GameRoundResponse = components["schemas"]["GameRoundResponse"];
export type GameRevealRequest = components["schemas"]["GameRevealRequest"];
export type GameRevealResponse = components["schemas"]["GameRevealResponse"];
export type GameStatsResponse = components["schemas"]["GameStatsResponse"];
export type BreakdownStat = components["schemas"]["BreakdownStat"];
export type CalibrationBucket = components["schemas"]["CalibrationBucket"];
export type RecentGameRecord = components["schemas"]["RecentGameRecord"];

// Treat category as optional on DocSummary / DocDetailResponse so UI works before & after Artemis's docs nav commit
export type DocSummary = components["schemas"]["DocSummary"] & {
  category?: string;
};
export type DocsListResponse = Omit<components["schemas"]["DocsListResponse"], "docs"> & {
  docs: DocSummary[];
};
export type DocDetailResponse = components["schemas"]["DocDetailResponse"] & {
  category?: string;
};

export type EvidenceItem = "trend" | "support_resistance" | "patterns" | "indicators";
export type Timeframe = "1d" | "1h" | "15m" | "5m";

export interface ProvenanceMeta {
  data_source: string;
  delayed: boolean;
  delay_note?: string;
  as_of: string;
  simulated?: boolean;
  is_proxy?: boolean;
  proxy_note?: string | null;
}

export interface ChartCandle {
  time: number; // Unix seconds (real UTC or synthetic sequential for AnonymousBar)
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number | null;
  label?: string;
}

export interface FxApiClient {
  readonly mode: "mock" | "http";
  getMeta(): Promise<MetaResponse>;
  getInstruments(): Promise<InstrumentsResponse>;
  getProvidersStatus(): Promise<ProvidersStatusResponse>;
  getLatestRates(params?: { base?: string; symbols?: string[] }): Promise<LatestRatesResponse>;
  getHistory(params: {
    pair: string;
    interval: Timeframe;
    start?: string;
    end?: string;
    limit?: number;
    include_indicators?: boolean;
  }): Promise<HistoryResponse>;
  runBacktest(req: BacktestRequest): Promise<BacktestResponse>;
  runMonteCarlo(req: MonteCarloRequest): Promise<MonteCarloResponse>;
  getPaperPortfolio(accountId?: string): Promise<PaperPortfolioResponse>;
  openPaperPosition(req: PaperOpenRequest): Promise<PaperPortfolioResponse>;
  closePaperPosition(positionId: string, accountId?: string): Promise<PaperPortfolioResponse>;
  resetPaperAccount(accountId?: string, startingBalance?: number): Promise<PaperPortfolioResponse>;
  startGameRound(req: GameRoundRequest): Promise<GameRoundResponse>;
  revealGameRound(req: GameRevealRequest): Promise<GameRevealResponse>;
  getGameStats(userId?: string): Promise<GameStatsResponse>;
  listDocs(): Promise<DocsListResponse>;
  getDoc(slug: string): Promise<DocDetailResponse>;
}
