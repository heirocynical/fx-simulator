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

export class HttpFxApiClient implements FxApiClient {
  readonly mode = "http" as const;
  private readonly baseUrl: string;

  constructor(baseUrl = "/api") {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(this.baseUrl + path, {
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(init?.headers ?? {}),
      },
      ...init,
    });
    if (!res.ok) {
      let detail = res.statusText;
      try {
        const body = (await res.json()) as { detail?: string };
        if (body?.detail) {
          detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
        }
      } catch {
        // ignore parse error
      }
      throw new Error("API " + String(res.status) + " on " + path + ": " + detail);
    }
    return (await res.json()) as T;
  }

  getMeta(): Promise<MetaResponse> {
    return this.request("/meta");
  }

  getInstruments(): Promise<InstrumentsResponse> {
    return this.request("/instruments");
  }

  getProvidersStatus(): Promise<ProvidersStatusResponse> {
    return this.request("/providers/status");
  }

  getLatestRates(params?: {
    base?: string;
    symbols?: string[] | "ALL";
    include?: RatesIncludeField[];
  }): Promise<LatestRatesResponse> {
    const qs = new URLSearchParams();
    qs.set("base", params?.base ?? "USD");
    if (params?.symbols === "ALL") {
      qs.set("symbols", "ALL");
    } else if (params?.symbols && params.symbols.length > 0) {
      qs.set("symbols", params.symbols.join(","));
    }
    if (params?.include && params.include.length > 0) {
      qs.set("include", params.include.join(","));
    }
    return this.request("/rates/latest?" + qs.toString());
  }

  getHistory(params: {
    pair: string;
    interval: Timeframe;
    start?: string;
    end?: string;
    limit?: number;
    include_indicators?: boolean;
  }): Promise<HistoryResponse> {
    const qs = new URLSearchParams({
      pair: params.pair,
      interval: params.interval,
    });
    if (params.start) qs.set("start", params.start);
    if (params.end) qs.set("end", params.end);
    if (params.limit) qs.set("limit", String(params.limit));
    if (params.include_indicators) qs.set("include_indicators", "true");
    return this.request("/history?" + qs.toString());
  }

  runBacktest(req: BacktestRequest): Promise<BacktestResponse> {
    return this.request("/backtest", { method: "POST", body: JSON.stringify(req) });
  }

  runMonteCarlo(req: MonteCarloRequest): Promise<MonteCarloResponse> {
    return this.request("/montecarlo", { method: "POST", body: JSON.stringify(req) });
  }

  getPaperPortfolio(accountId = "default"): Promise<PaperPortfolioResponse> {
    return this.request("/paper/portfolio?account_id=" + encodeURIComponent(accountId));
  }

  openPaperPosition(req: PaperOpenRequest): Promise<PaperPortfolioResponse> {
    return this.request("/paper/positions", { method: "POST", body: JSON.stringify(req) });
  }

  closePaperPosition(positionId: string, accountId = "default"): Promise<PaperPortfolioResponse> {
    return this.request(
      "/paper/positions/" +
        encodeURIComponent(positionId) +
        "/close?account_id=" +
        encodeURIComponent(accountId),
      { method: "POST" }
    );
  }

  resetPaperAccount(accountId = "default", startingBalance = 10000): Promise<PaperPortfolioResponse> {
    const qs = new URLSearchParams({
      account_id: accountId,
      starting_balance: String(startingBalance),
    });
    return this.request("/paper/reset?" + qs.toString(), { method: "POST" });
  }

  startGameRound(req: GameRoundRequest): Promise<GameRoundResponse> {
    return this.request("/game/round", { method: "POST", body: JSON.stringify(req) });
  }

  revealGameRound(req: GameRevealRequest): Promise<GameRevealResponse> {
    return this.request("/game/reveal", { method: "POST", body: JSON.stringify(req) });
  }

  getGameStats(userId = "default"): Promise<GameStatsResponse> {
    return this.request("/game/stats?user_id=" + encodeURIComponent(userId));
  }

  listDocs(): Promise<DocsListResponse> {
    return this.request("/docs");
  }

  getDoc(slug: string): Promise<DocDetailResponse> {
    return this.request("/docs/" + encodeURIComponent(slug));
  }
}
