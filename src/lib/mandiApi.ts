/** Typed client for the Kisan Sakha API in server/. Shapes mirror server/src/mandi/types.ts. */

export const API_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:4000").replace(/\/$/, "");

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

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

type Params = Record<string, string | number | undefined>;

async function get<T>(path: string, params: Params = {}, signal?: AbortSignal): Promise<T> {
  const url = new URL(`${API_URL}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "" && value !== "all") url.searchParams.set(key, String(value));
  }
  const response = await fetch(url, { signal });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new ApiError(body.error ?? `Request failed (${response.status})`, response.status);
  }
  return response.json() as Promise<T>;
}

export const mandiApi = {
  prices: (
    params: { district?: string; commodity?: string; search?: string; limit: number; offset: number },
    signal?: AbortSignal,
  ) => get<PricePage>("/api/mandi/prices", params, signal),
  trend: (params: { district?: string; commodity?: string; days: number }, signal?: AbortSignal) =>
    get<TrendResult>("/api/mandi/trend", params, signal),
  summary: (params: { district?: string }, signal?: AbortSignal) =>
    get<Summary>("/api/mandi/summary", params, signal),
  filters: (signal?: AbortSignal) => get<FilterOptions>("/api/mandi/filters", {}, signal),
};
