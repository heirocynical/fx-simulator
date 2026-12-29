import { HttpFxApiClient } from "./httpAdapter";
import { MockFxApiClient } from "./mockAdapter";
import type { FxApiClient } from "./types";

const apiMode = (import.meta.env.VITE_API_MODE ?? "mock").toLowerCase();
const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "/api";

export const apiClient: FxApiClient =
  apiMode === "http" ? new HttpFxApiClient(apiBaseUrl) : new MockFxApiClient();
