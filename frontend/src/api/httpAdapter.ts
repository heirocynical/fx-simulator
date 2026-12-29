import type {
  BacktestRequest,
  BacktestResponse,
  DocDetailResponse,
  DocsListResponse,
  FxApiClient,
  HistoryResponse,
  InstrumentsResponse,
  LatestRatesResponse,
  MetaResponse,
  MonteCarloRequest,
  MonteCarloResponse,
  OpenPaperPositionRequest,
  PaperSessionResponse,
  PracticeRevealRequest,
  PracticeRevealResponse,
  PracticeRoundResponse,
  PracticeStatsResponse,
  ProvidersStatusResponse,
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
      const detail = await res.text().catch(() => res.statusText);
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

  getLatestRates(base = "USD"): Promise<LatestRatesResponse> {
    return this.request("/rates/latest?base=" + encodeURIComponent(base));
  }

  getHistory(params: {
    pair: string;
    timeframe: Timeframe;
    start?: string;
    end?: string;
  }): Promise<HistoryResponse> {
    const qs = new URLSearchParams({ pair: params.pair, timeframe: params.timeframe });
    if (params.start) qs.set("start", params.start);
    if (params.end) qs.set("end", params.end);
    return this.request("/history?" + qs.toString());
  }

  getProvidersStatus(): Promise<ProvidersStatusResponse> {
    return this.request("/providers/status");
  }

  runBacktest(req: BacktestRequest): Promise<BacktestResponse> {
    return this.request("/backtest", { method: "POST", body: JSON.stringify(req) });
  }

  runMonteCarlo(req: MonteCarloRequest): Promise<MonteCarloResponse> {
    return this.request("/montecarlo", { method: "POST", body: JSON.stringify(req) });
  }

  getPaperSession(): Promise<PaperSessionResponse> {
    return this.request("/paper/session");
  }

  openPaperPosition(req: OpenPaperPositionRequest): Promise<PaperSessionResponse> {
    return this.request("/paper/positions", { method: "POST", body: JSON.stringify(req) });
  }

  closePaperPosition(positionId: string): Promise<PaperSessionResponse> {
    return this.request("/paper/positions/" + encodeURIComponent(positionId) + "/close", {
      method: "POST",
    });
  }

  advancePaperTick(): Promise<PaperSessionResponse> {
    return this.request("/paper/tick", { method: "POST" });
  }

  resetPaperSession(): Promise<PaperSessionResponse> {
    return this.request("/paper/session/reset", { method: "POST" });
  }

  getGameRound(params?: {
    pair?: string;
    timeframe?: Timeframe;
    roundNumber?: number;
  }): Promise<PracticeRoundResponse> {
    const qs = new URLSearchParams();
    if (params?.pair) qs.set("pair", params.pair);
    if (params?.timeframe) qs.set("timeframe", params.timeframe);
    if (params?.roundNumber !== undefined) qs.set("round", String(params.roundNumber));
    const query = qs.toString();
    return this.request("/game/round" + (query ? "?" + query : ""));
  }

  revealGameRound(req: PracticeRevealRequest): Promise<PracticeRevealResponse> {
    return this.request("/game/reveal", { method: "POST", body: JSON.stringify(req) });
  }

  getGameStats(): Promise<PracticeStatsResponse> {
    return this.request("/game/stats");
  }

  listDocs(): Promise<DocsListResponse> {
    return this.request("/docs");
  }

  getDoc(slug: string): Promise<DocDetailResponse> {
    return this.request("/docs/" + encodeURIComponent(slug));
  }
}
