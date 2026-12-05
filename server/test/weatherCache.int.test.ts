/** The Postgres forecast cache (runs when TEST_DATABASE_URL is set). */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../src/db/migrate.js";
import { createPool } from "../src/db/pool.js";
import type { Forecast } from "../src/weather/openMeteo.js";
import { createWeatherCache } from "../src/weather/repository.js";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("weather cache (Postgres)", () => {
  const pool = createPool({ DATABASE_URL: url ?? "", DATABASE_SSL: false });
  const cache = createWeatherCache(pool);
  const forecast = (temperature: number): Forecast => ({
    latitude: 22.7,
    longitude: 75.9,
    timezone: "Asia/Kolkata",
    fetchedAt: new Date().toISOString(),
    current: { time: "2026-12-05T17:00", temperature, humidity: 40, precipitation: 0, windSpeed: 9, weatherCode: 2, isDay: true },
    daily: [],
  });

  beforeAll(async () => {
    await migrate(pool, () => {});
    await pool.query("TRUNCATE weather_cache");
  });
  afterAll(() => pool.end());

  it("stores, replaces and prunes forecasts per cell", async () => {
    expect(await cache.get("22.7,75.9")).toBeNull();
    await cache.put("22.7,75.9", forecast(20));
    await cache.put("22.7,75.9", forecast(27));
    const hit = await cache.get("22.7,75.9");
    expect(hit!.forecast.current.temperature).toBe(27);
    expect(hit!.fetchedAt.getTime()).toBeGreaterThan(Date.now() - 60_000);

    await pool.query("UPDATE weather_cache SET fetched_at = now() - interval '3 days'");
    expect(await cache.prune(new Date(Date.now() - 2 * 86_400_000))).toBe(1);
    expect(await cache.get("22.7,75.9")).toBeNull();
  });
});
