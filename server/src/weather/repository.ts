import type pg from "pg";
import type { Forecast } from "./openMeteo.js";

export interface CachedForecast {
  forecast: Forecast;
  fetchedAt: Date;
}

export interface WeatherCache {
  get(cell: string): Promise<CachedForecast | null>;
  put(cell: string, forecast: Forecast): Promise<void>;
  /** Deletes entries older than the given age, so the table stays small. */
  prune(olderThan: Date): Promise<number>;
}

export function createWeatherCache(pool: pg.Pool): WeatherCache {
  return {
    async get(cell) {
      const { rows } = await pool.query("SELECT payload, fetched_at FROM weather_cache WHERE cell = $1", [cell]);
      const row = rows[0];
      return row ? { forecast: row.payload as Forecast, fetchedAt: row.fetched_at as Date } : null;
    },
    async put(cell, forecast) {
      await pool.query(
        `INSERT INTO weather_cache (cell, payload, fetched_at) VALUES ($1, $2, now())
         ON CONFLICT (cell) DO UPDATE SET payload = EXCLUDED.payload, fetched_at = EXCLUDED.fetched_at`,
        [cell, JSON.stringify(forecast)],
      );
    },
    async prune(olderThan) {
      const result = await pool.query("DELETE FROM weather_cache WHERE fetched_at < $1", [olderThan]);
      return result.rowCount ?? 0;
    },
  };
}

/** In-memory cache for tests and local runs without a database. */
export function memoryWeatherCache(): WeatherCache {
  const store = new Map<string, CachedForecast>();
  return {
    async get(cell) {
      return store.get(cell) ?? null;
    },
    async put(cell, forecast) {
      store.set(cell, { forecast, fetchedAt: new Date() });
    },
    async prune(olderThan) {
      let removed = 0;
      for (const [cell, entry] of store) {
        if (entry.fetchedAt < olderThan) {
          store.delete(cell);
          removed++;
        }
      }
      return removed;
    },
  };
}
