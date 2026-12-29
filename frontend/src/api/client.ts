import { HttpFxApiClient } from "./httpAdapter";
import type { FxApiClient } from "./types";

const MODE = (import.meta.env.VITE_API_MODE ?? "http").toLowerCase();
const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000/api";

function createClient(): FxApiClient {
  if (MODE === "mock") {
    // Lazy-proxy mock adapter so backend JSON fixtures are excluded from the default HTTP bundle
    const loadMock = () => import("./mockAdapter").then((m) => new m.MockFxApiClient());
    let instancePromise: Promise<FxApiClient> | null = null;
    const get = () => {
      if (!instancePromise) instancePromise = loadMock();
      return instancePromise;
    };
    return {
      mode: "mock",
      getMeta: () => get().then((c) => c.getMeta()),
      getInstruments: () => get().then((c) => c.getInstruments()),
      getProvidersStatus: () => get().then((c) => c.getProvidersStatus()),
      getLatestRates: (p) => get().then((c) => c.getLatestRates(p)),
      getHistory: (p) => get().then((c) => c.getHistory(p)),
      runBacktest: (r) => get().then((c) => c.runBacktest(r)),
      runMonteCarlo: (r) => get().then((c) => c.runMonteCarlo(r)),
      getPaperPortfolio: (a) => get().then((c) => c.getPaperPortfolio(a)),
      openPaperPosition: (r) => get().then((c) => c.openPaperPosition(r)),
      closePaperPosition: (id, a) => get().then((c) => c.closePaperPosition(id, a)),
      resetPaperAccount: (a, b) => get().then((c) => c.resetPaperAccount(a, b)),
      startGameRound: (r) => get().then((c) => c.startGameRound(r)),
      revealGameRound: (r) => get().then((c) => c.revealGameRound(r)),
      getGameStats: (u) => get().then((c) => c.getGameStats(u)),
      listDocs: () => get().then((c) => c.listDocs()),
      getDoc: (s) => get().then((c) => c.getDoc(s)),
    };
  }
  return new HttpFxApiClient(API_BASE);
}

export const apiClient: FxApiClient = createClient();
