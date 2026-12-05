import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { mandiApi } from "@/lib/mandiApi";

// Prices refresh once a day, so cached data stays useful for a while.
const STALE_TIME = 5 * 60 * 1000;

export function useMandiFilters(state: string) {
  return useQuery({
    queryKey: ["mandi", "filters", state],
    queryFn: ({ signal }) => mandiApi.filters({ state }, signal),
    staleTime: STALE_TIME,
    placeholderData: keepPreviousData,
  });
}

export function useMandiPrices(params: {
  state: string;
  district: string;
  commodity: string;
  search: string;
  limit: number;
  offset: number;
}) {
  return useQuery({
    queryKey: ["mandi", "prices", params],
    queryFn: ({ signal }) => mandiApi.prices(params, signal),
    staleTime: STALE_TIME,
    // Keep the old page on screen while the next one loads, instead of flashing a skeleton.
    placeholderData: keepPreviousData,
  });
}

export function useMandiTrend(params: { state: string; district: string; commodity: string; days: number }) {
  return useQuery({
    queryKey: ["mandi", "trend", params],
    queryFn: ({ signal }) => mandiApi.trend(params, signal),
    staleTime: STALE_TIME,
    placeholderData: keepPreviousData,
  });
}

export function useMandiSummary(params: { state: string; district: string }) {
  return useQuery({
    queryKey: ["mandi", "summary", params],
    queryFn: ({ signal }) => mandiApi.summary(params, signal),
    staleTime: STALE_TIME,
  });
}

export function useBestMandis(params: { state: string; commodity: string; district: string; variety?: string }) {
  return useQuery({
    queryKey: ["mandi", "best", params],
    queryFn: ({ signal }) => mandiApi.best(params, signal),
    enabled: Boolean(params.commodity) && params.commodity !== "all",
    staleTime: STALE_TIME,
    placeholderData: keepPreviousData,
  });
}

export function useMandiForecast(params: { state: string; commodity: string; variety?: string }) {
  return useQuery({
    queryKey: ["mandi", "forecast", params],
    queryFn: ({ signal }) => mandiApi.forecast(params, signal),
    enabled: Boolean(params.commodity) && params.commodity !== "all",
    staleTime: STALE_TIME,
    placeholderData: keepPreviousData,
  });
}
