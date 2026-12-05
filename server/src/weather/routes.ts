import { Router } from "express";
import { z } from "zod";
import { farmAdvice } from "./advice.js";
import {
  fetchForecast,
  searchPlaces,
  WeatherProviderError,
  type FetchLike,
  type Forecast,
  type Place,
  type WeatherRoute,
} from "./openMeteo.js";
import type { WeatherCache } from "./repository.js";

export interface WeatherDeps {
  cache: WeatherCache;
  fetchImpl?: FetchLike;
  /** Second route to Open-Meteo when the direct one is refused. */
  route?: WeatherRoute;
  /** Forecasts younger than this are served from the cache. */
  freshMinutes?: number;
  /** When the weather service is down, cached forecasts up to this age are still served. */
  staleHours?: number;
  log?: (message: string) => void;
}

const forecastQuery = z.object({
  // India and its islands, with a margin.
  lat: z.coerce.number().min(5).max(38),
  lon: z.coerce.number().min(66).max(99),
});

const searchQuery = z.object({
  q: z.string().trim().min(2, "Type at least 2 letters").max(80),
});

/**
 * Forecasts are shared per grid cell of 0.1° (about 11 km): close enough for
 * weather, and it keeps a precise location out of the cache key.
 */
export const cellOf = (lat: number, lon: number) => `${lat.toFixed(1)},${lon.toFixed(1)}`;

export function weatherRouter(deps: WeatherDeps) {
  const router = Router();
  const fetchImpl = deps.fetchImpl ?? fetch;
  const freshMs = (deps.freshMinutes ?? 60) * 60_000;
  const staleMs = (deps.staleHours ?? 12) * 3_600_000;
  const log = deps.log ?? ((message: string) => console.warn(`[weather] ${message}`));
  const searches = new Map<string, { at: number; places: Place[] }>();

  router.get("/forecast", async (req, res) => {
    const { lat, lon } = forecastQuery.parse(req.query);
    const cell = cellOf(lat, lon);
    const cached = await deps.cache.get(cell);
    const age = cached ? Date.now() - cached.fetchedAt.getTime() : Infinity;

    let forecast: Forecast;
    let stale = false;
    if (cached && age < freshMs) {
      forecast = cached.forecast;
    } else {
      try {
        const [cellLat, cellLon] = cell.split(",").map(Number) as [number, number];
        forecast = await fetchForecast(cellLat, cellLon, fetchImpl, deps.route);
        await deps.cache.put(cell, forecast);
      } catch (error) {
        if (!(error instanceof WeatherProviderError)) throw error;
        log(error.message);
        if (!cached || age > staleMs) {
          res.status(502).json({ error: "The weather service isn't answering. Please try again in a few minutes." });
          return;
        }
        forecast = cached.forecast;
        stale = true;
      }
    }

    res.set("Cache-Control", "public, max-age=600");
    res.json({ ...forecast, stale, advice: farmAdvice(forecast.daily) });
  });

  router.get("/places", async (req, res) => {
    const { q } = searchQuery.parse(req.query);
    const key = q.toLowerCase();
    const hit = searches.get(key);
    let places: Place[];
    if (hit && Date.now() - hit.at < 86_400_000) {
      places = hit.places;
    } else {
      try {
        places = await searchPlaces(q, fetchImpl, deps.route);
      } catch (error) {
        if (!(error instanceof WeatherProviderError)) throw error;
        log(error.message);
        res.status(502).json({ error: "Place search isn't working right now. Please try again." });
        return;
      }
      if (searches.size > 500) searches.clear();
      searches.set(key, { at: Date.now(), places });
    }
    res.set("Cache-Control", "public, max-age=86400");
    res.json({ places });
  });

  return router;
}
