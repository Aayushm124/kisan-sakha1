/** Typed client for the mandi endpoints. Shapes mirror server/src/mandi/types.ts. */
import { apiFetch } from "./apiClient";

export interface PriceItem {
  id: string;
  commodity: string;
  variety: string;
  grade: string;
  district: string;
  market: string;
  minPrice: number;
  maxPrice: number;
  modalPrice: number;
  changePct: number | null;
  previousDate: string | null;
}

export interface PricePage {
  date: string | null;
  total: number;
  items: PriceItem[];
}

export interface TrendPoint {
  date: string;
  commodity: string;
  avgModalPrice: number;
  markets: number;
}

export interface TrendResult {
  commodities: string[];
  points: TrendPoint[];
}

export interface SummaryCard {
  commodity: string;
  avgModalPrice: number;
  previousAvgModalPrice: number | null;
  changePct: number | null;
}

export interface Summary {
  latestDate: string | null;
  lastUpdatedAt: string | null;
  markets: number;
  commodities: number;
  cards: SummaryCard[];
}

export interface FilterOptions {
  states: string[];
  districts: string[];
  commodities: string[];
}

export { ApiError } from "./apiClient";

type Params = Record<string, string | number | undefined>;

async function get<T>(path: string, params: Params = {}, signal?: AbortSignal): Promise<T> {
  const url = new URL(path, "http://placeholder");
  for (const [key, value] of Object.entries(params)) {
    // "all" means "no filter" for dropdowns, except variety, where it asks for every variety averaged.
    if (value !== undefined && value !== "" && (value !== "all" || key === "variety")) {
      url.searchParams.set(key, String(value));
    }
  }
  const response = await apiFetch(`${url.pathname}${url.search}`, { signal });
  return response.json() as Promise<T>;
}

export interface BestMandiItem {
  market: string;
  district: string;
  date: string;
  modalPrice: number;
  minPrice: number;
  maxPrice: number;
  changePct: number | null;
}

export interface BestMandiResult {
  commodity: string | null;
  /** The variety ranked, or "all" when varieties are averaged. */
  variety: string | null;
  varieties: { variety: string; markets: number }[];
  latestDate: string | null;
  markets: number;
  stateAverage: number | null;
  items: BestMandiItem[];
  bestInDistrict: BestMandiItem | null;
}

export interface ForecastPoint {
  date: string;
  price: number;
  low: number;
  high: number;
}

export interface PriceOutlook {
  lastDate: string;
  lastPrice: number;
  forecast: ForecastPoint[];
  changePct: number;
  direction: "up" | "down" | "flat";
  confidence: "low" | "medium" | "high";
  backtest: { mape: number; naiveMape: number; samples: number } | null;
}

export interface ForecastResult {
  commodity: string | null;
  variety: string | null;
  varieties: { variety: string; markets: number }[];
  history: { date: string; price: number; markets: number }[];
  /** Days of history needed before there is an outlook. */
  minDays: number;
  outlook: PriceOutlook | null;
}

/** State shown before the farmer picks one; matches the server's DEFAULT_STATE. */
export const DEFAULT_STATE = "Madhya Pradesh";

export const mandiApi = {
  prices: (
    params: { state: string; district?: string; commodity?: string; search?: string; limit: number; offset: number },
    signal?: AbortSignal,
  ) => get<PricePage>("/mandi/prices", params, signal),
  trend: (params: { state: string; district?: string; commodity?: string; days: number }, signal?: AbortSignal) =>
    get<TrendResult>("/mandi/trend", params, signal),
  summary: (params: { state: string; district?: string }, signal?: AbortSignal) =>
    get<Summary>("/mandi/summary", params, signal),
  filters: (params: { state: string }, signal?: AbortSignal) =>
    get<FilterOptions>("/mandi/filters", params, signal),
  best: (params: { state: string; commodity: string; district?: string; variety?: string }, signal?: AbortSignal) =>
    get<BestMandiResult>("/mandi/best", params, signal),
  forecast: (params: { state: string; commodity: string; variety?: string }, signal?: AbortSignal) =>
    get<ForecastResult>("/mandi/forecast", params, signal),
};
