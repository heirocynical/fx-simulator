import { HttpFxApiClient } from "./httpAdapter";
import { MockFxApiClient } from "./mockAdapter";
import type { FxApiClient } from "./types";

const apiMode = (import.meta.env.VITE_API_MODE ?? "http").toLowerCase();
const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000/api";

export const apiClient: FxApiClient =
  apiMode === "mock" ? new MockFxApiClient() : new HttpFxApiClient(apiBaseUrl);
