import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { mandiApi } from "@/lib/mandiApi";

// Prices refresh once a day, so cached data stays useful for a while.
const STALE_TIME = 5 * 60 * 1000;

export function useMandiFilters() {
  return useQuery({
    queryKey: ["mandi", "filters"],
    queryFn: ({ signal }) => mandiApi.filters(signal),
    staleTime: STALE_TIME,
  });
}

export function useMandiPrices(params: {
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

export function useMandiTrend(params: { district: string; commodity: string; days: number }) {
  return useQuery({
    queryKey: ["mandi", "trend", params],
    queryFn: ({ signal }) => mandiApi.trend(params, signal),
    staleTime: STALE_TIME,
    placeholderData: keepPreviousData,
  });
}

export function useMandiSummary(params: { district: string }) {
  return useQuery({
    queryKey: ["mandi", "summary", params],
    queryFn: ({ signal }) => mandiApi.summary(params, signal),
    staleTime: STALE_TIME,
  });
}
