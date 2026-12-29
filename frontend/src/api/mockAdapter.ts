import metaFixture from "../../../backend/fixtures/meta.json";
import instrumentsFixture from "../../../backend/fixtures/instruments.json";
import providersFixture from "../../../backend/fixtures/providers_status.json";
import ratesFixture from "../../../backend/fixtures/rates_latest.json";
import historyFixture from "../../../backend/fixtures/history.json";
import backtestFixture from "../../../backend/fixtures/backtest.json";
import montecarloFixture from "../../../backend/fixtures/montecarlo.json";
import paperFixture from "../../../backend/fixtures/paper_portfolio.json";
import gameRoundFixture from "../../../backend/fixtures/game_round.json";
import gameRevealFixture from "../../../backend/fixtures/game_reveal.json";
import gameStatsFixture from "../../../backend/fixtures/game_stats.json";
import docsListFixture from "../../../backend/fixtures/docs_list.json";
import docDetailFixture from "../../../backend/fixtures/doc_detail.json";

import type {
  BacktestRequest,
  BacktestResponse,
  DocDetailResponse,
  DocsListResponse,
  FxApiClient,
  GameRevealRequest,
  GameRevealResponse,
  GameRoundRequest,
  GameRoundResponse,
  GameStatsResponse,
  HistoryResponse,
  InstrumentsResponse,
  LatestRatesResponse,
  MetaResponse,
  MonteCarloRequest,
  MonteCarloResponse,
  PaperOpenRequest,
  PaperPortfolioResponse,
  ProvidersStatusResponse,
  RatesIncludeField,
  Timeframe,
} from "./types";

export const FALLBACK_DISCLAIMER =
  (metaFixture as MetaResponse).disclaimer;
export const FALLBACK_SIM_WARNING =
  (metaFixture as MetaResponse).simulation_warning;

export class MockFxApiClient implements FxApiClient {
  readonly mode = "mock" as const;
  private portfolio: PaperPortfolioResponse = structuredClone(
    paperFixture as unknown as PaperPortfolioResponse
  );

  async getMeta(): Promise<MetaResponse> {
    return structuredClone(metaFixture as unknown as MetaResponse);
  }

  async getInstruments(): Promise<InstrumentsResponse> {
    return structuredClone(instrumentsFixture as unknown as InstrumentsResponse);
  }

  async getProvidersStatus(): Promise<ProvidersStatusResponse> {
    return structuredClone(providersFixture as unknown as ProvidersStatusResponse);
  }

  async getLatestRates(params?: {
    base?: string;
    symbols?: string[] | "ALL";
    include?: RatesIncludeField[];
  }): Promise<LatestRatesResponse> {
    const baseRes = structuredClone(ratesFixture as unknown as LatestRatesResponse);
    if (params?.symbols && params.symbols !== "ALL" && params.symbols.length > 0) {
      const set = new Set(params.symbols.map((s) => s.toUpperCase()));
      baseRes.quotes = baseRes.quotes.filter((q) => set.has(q.quote.toUpperCase()) || set.has(q.pair.toUpperCase()));
    }
    return baseRes;
  }

  async getHistory(params: {
    pair: string;
    interval: Timeframe;
    start?: string;
    end?: string;
    limit?: number;
    include_indicators?: boolean;
  }): Promise<HistoryResponse> {
    const res = structuredClone(historyFixture as unknown as HistoryResponse);
    res.pair = params.pair;
    res.interval = params.interval;
    if (params.pair.startsWith("XA") || params.pair.startsWith("XP")) {
      res.is_proxy = true;
      res.proxy_note = "COMEX/NYMEX Futures proxy via Yahoo Finance — not spot.";
    }
    return res;
  }

  async runBacktest(req: BacktestRequest): Promise<BacktestResponse> {
    const res = structuredClone(backtestFixture as unknown as BacktestResponse);
    res.pair = req.pair;
    res.interval = req.interval;
    res.strategy = req.strategy;
    return res;
  }

  async runMonteCarlo(req: MonteCarloRequest): Promise<MonteCarloResponse> {
    const res = structuredClone(montecarloFixture as unknown as MonteCarloResponse);
    res.pair = req.pair;
    res.method = req.method;
    res.num_paths = req.num_paths;
    res.horizon_steps = req.horizon_steps;
    return res;
  }

  async getPaperPortfolio(): Promise<PaperPortfolioResponse> {
    return structuredClone(this.portfolio);
  }

  async openPaperPosition(req: PaperOpenRequest): Promise<PaperPortfolioResponse> {
    const entryPrice = req.pair === "XAUUSD" ? 3550.0 : req.pair === "USDJPY" ? 155.2 : 1.085;
    const margin = Number(((req.units * entryPrice) / req.leverage).toFixed(2));
    this.portfolio.open_positions = [
      {
        position_id: "pos-" + String(Date.now()).slice(-4),
        account_id: req.account_id ?? "default",
        pair: req.pair,
        direction: req.direction,
        units: req.units,
        leverage: req.leverage,
        entry_price: entryPrice,
        current_price: entryPrice,
        margin_required: margin,
        unrealized_pnl: 0,
        unrealized_pnl_pct: 0,
        stop_loss: req.stop_loss ?? null,
        take_profit: req.take_profit ?? null,
        opened_at: new Date().toISOString(),
        note: req.note ?? "",
        data_source: "mock_fixture",
      },
      ...this.portfolio.open_positions,
    ];
    this.portfolio.margin_used = Number(
      this.portfolio.open_positions.reduce((s, p) => s + p.margin_required, 0).toFixed(2)
    );
    this.portfolio.free_margin = Number(
      Math.max(0, this.portfolio.equity - this.portfolio.margin_used).toFixed(2)
    );
    return structuredClone(this.portfolio);
  }

  async closePaperPosition(positionId: string): Promise<PaperPortfolioResponse> {
    const idx = this.portfolio.open_positions.findIndex((p) => p.position_id === positionId);
    if (idx !== -1) {
      const [pos] = this.portfolio.open_positions.splice(idx, 1);
      this.portfolio.cash_balance = Number((this.portfolio.cash_balance + pos.unrealized_pnl).toFixed(2));
      this.portfolio.realized_pnl = Number((this.portfolio.realized_pnl + pos.unrealized_pnl).toFixed(2));
      this.portfolio.closed_trades = [
        {
          position_id: pos.position_id,
          account_id: pos.account_id,
          pair: pos.pair,
          direction: pos.direction,
          units: pos.units,
          leverage: pos.leverage,
          entry_price: pos.entry_price,
          exit_price: pos.current_price,
          realized_pnl: pos.unrealized_pnl,
          return_pct: pos.unrealized_pnl_pct,
          opened_at: pos.opened_at,
          closed_at: new Date().toISOString(),
          note: pos.note,
        },
        ...this.portfolio.closed_trades,
      ];
    }
    return structuredClone(this.portfolio);
  }

  async resetPaperAccount(_accountId = "default", startingBalance = 10000): Promise<PaperPortfolioResponse> {
    this.portfolio = {
      ...structuredClone(paperFixture as unknown as PaperPortfolioResponse),
      starting_balance: startingBalance,
      cash_balance: startingBalance,
      equity: startingBalance,
      unrealized_pnl: 0,
      realized_pnl: 0,
      margin_used: 0,
      free_margin: startingBalance,
      open_positions: [],
      closed_trades: [],
    };
    return structuredClone(this.portfolio);
  }

  async startGameRound(req: GameRoundRequest): Promise<GameRoundResponse> {
    const res = structuredClone(gameRoundFixture as unknown as GameRoundResponse);
    res.pair = req.pair ?? res.pair;
    res.interval = req.interval ?? res.interval;
    return res;
  }

  async revealGameRound(req: GameRevealRequest): Promise<GameRevealResponse> {
    const res = structuredClone(gameRevealFixture as unknown as GameRevealResponse);
    res.round_id = req.round_id;
    res.prediction = req.prediction;
    return res;
  }

  async getGameStats(): Promise<GameStatsResponse> {
    return structuredClone(gameStatsFixture as unknown as GameStatsResponse);
  }

  async listDocs(): Promise<DocsListResponse> {
    return structuredClone(docsListFixture as unknown as DocsListResponse);
  }

  async getDoc(slug: string): Promise<DocDetailResponse> {
    const res = structuredClone(docDetailFixture as unknown as DocDetailResponse);
    res.slug = slug;
    return res;
  }
}
