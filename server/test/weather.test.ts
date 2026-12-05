import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import type { MandiRepository } from "../src/mandi/types.js";
import { farmAdvice } from "../src/weather/advice.js";
import { fetchForecast, resetWeatherRoutes, type DailyWeather } from "../src/weather/openMeteo.js";
import { memoryWeatherCache } from "../src/weather/repository.js";
import { cellOf } from "../src/weather/routes.js";

const day = (date: string, overrides: Partial<DailyWeather> = {}): DailyWeather => ({
  date,
  weatherCode: 1,
  tempMax: 30,
  tempMin: 18,
  rainMm: 0,
  rainChance: 5,
  windMax: 8,
  humidity: 50,
  et0: 4,
  ...overrides,
});
const week = (overrides: Partial<DailyWeather>[] = []) =>
  Array.from({ length: 7 }, (_, i) => day(`2026-12-0${i + 1}`, overrides[i] ?? {}));

/** What Open-Meteo sends for 2 days, trimmed to the fields we ask for. */
function openMeteoBody() {
  return {
    latitude: 22.75,
    longitude: 75.875,
    timezone: "Asia/Kolkata",
    current: { time: "2026-12-05T17:00", temperature_2m: 27.34, relative_humidity_2m: 41, precipitation: 0, wind_speed_10m: 9.2, weather_code: 2, is_day: 1 },
    daily: {
      time: ["2026-12-05", "2026-12-06"],
      weather_code: [2, 61],
      temperature_2m_max: [29.1, 26.4],
      temperature_2m_min: [14.2, 15],
      precipitation_sum: [0, 12.3],
      precipitation_probability_max: [10, 85],
      wind_speed_10m_max: [11, 18.5],
      et0_fao_evapotranspiration: [3.9, 2.1],
    },
    hourly: {
      time: ["2026-12-05T00:00", "2026-12-05T12:00", "2026-12-06T00:00", "2026-12-06T12:00"],
      relative_humidity_2m: [60, 40, 90, 80],
    },
  };
}

function fakeFetch(handler: (url: URL) => Response | Promise<Response>) {
  const calls: URL[] = [];
  const impl = (async (input: string | URL) => {
    const url = new URL(String(input));
    calls.push(url);
    return handler(url);
  }) as unknown as typeof fetch;
  return { impl, calls };
}

describe("farmAdvice", () => {
  it("says it's a good week to spray when nothing stands out", () => {
    const advice = farmAdvice(week());
    expect(advice).toEqual([{ code: "spray_window", severity: "good", dates: ["2026-12-01"], value: 8 }]);
  });

  it("warns about heavy rain, heat and frost with the worst value", () => {
    const advice = farmAdvice(week([{}, { rainMm: 72, rainChance: 95 }, {}, { tempMax: 42.5 }, { tempMax: 41 }, { tempMin: 2.5 }]));
    const byCode = Object.fromEntries(advice.map((a) => [a.code, a]));
    expect(byCode.heavy_rain).toMatchObject({ severity: "warning", dates: ["2026-12-02"], value: 72 });
    expect(byCode.heat).toMatchObject({ dates: ["2026-12-04", "2026-12-05"], value: 42.5 });
    expect(byCode.frost).toMatchObject({ dates: ["2026-12-06"], value: 2.5 });
    expect(advice[0]!.severity).toBe("warning"); // warnings come first
  });

  it("says not to spray before rain in the next 3 days, and names a dry calm day", () => {
    const advice = farmAdvice(week([{ rainChance: 20 }, { rainChance: 80, rainMm: 8 }, {}, {}, { rainChance: 90 }]));
    expect(advice.find((a) => a.code === "rain_no_spray")).toMatchObject({ dates: ["2026-12-02"], value: 80 });
    expect(advice.find((a) => a.code === "spray_window")).toMatchObject({ dates: ["2026-12-01"] });
  });

  it("flags fungal risk only for a warm humid spell of 2+ days", () => {
    expect(farmAdvice(week([{}, { humidity: 90 }])).some((a) => a.code === "fungal_risk")).toBe(false);
    const spell = farmAdvice(week([{}, { humidity: 85 }, { humidity: 92 }]));
    expect(spell.find((a) => a.code === "fungal_risk")).toMatchObject({ dates: ["2026-12-02", "2026-12-03"], value: 92 });
    // Too hot for most leaf fungi.
    expect(farmAdvice(week([{ humidity: 90, tempMax: 36 }, { humidity: 90, tempMax: 36 }])).some((a) => a.code === "fungal_risk")).toBe(false);
  });

  it("calls a rainless week with high water loss a dry spell", () => {
    const advice = farmAdvice(week(Array.from({ length: 7 }, () => ({ et0: 6.2 }))));
    expect(advice.find((a) => a.code === "dry_spell")).toMatchObject({ severity: "caution", value: 6.2 });
  });

  it("warns about strong wind and doesn't call a windy day good for spraying", () => {
    const advice = farmAdvice(week([{ windMax: 30 }, { windMax: 28 }, { windMax: 10 }]));
    expect(advice.find((a) => a.code === "high_wind")).toMatchObject({ dates: ["2026-12-01", "2026-12-02"], value: 30 });
    expect(advice.find((a) => a.code === "spray_window")).toMatchObject({ dates: ["2026-12-03"] });
  });
});

describe("fetchForecast", () => {
  it("asks Open-Meteo for India time and maps the answer, averaging hourly humidity per day", async () => {
    const { impl, calls } = fakeFetch(() => Response.json(openMeteoBody()));
    const forecast = await fetchForecast(22.7, 75.9, impl);
    expect(calls[0]!.host).toBe("api.open-meteo.com");
    expect(calls[0]!.searchParams.get("timezone")).toBe("Asia/Kolkata");
    expect(forecast.current).toMatchObject({ temperature: 27.3, humidity: 41, weatherCode: 2, isDay: true });
    expect(forecast.daily).toHaveLength(2);
    expect(forecast.daily[1]).toEqual({
      date: "2026-12-06",
      weatherCode: 61,
      tempMax: 26.4,
      tempMin: 15,
      rainMm: 12.3,
      rainChance: 85,
      windMax: 18.5,
      humidity: 85,
      et0: 2.1,
    });
  });
});

describe("weather API", () => {
  beforeEach(() => resetWeatherRoutes());
  const appWith = (handler: (url: URL) => Response | Promise<Response>, cache = memoryWeatherCache()) => {
    const fake = fakeFetch(handler);
    const logs: string[] = [];
    const app = createApp({
      repo: {} as MandiRepository,
      defaultState: "Madhya Pradesh",
      corsOrigins: [],
      weather: { cache, fetchImpl: fake.impl, log: (m) => logs.push(m) },
    });
    return { app, calls: fake.calls, logs, cache };
  };

  it("returns the forecast with advice and caches it per ~11 km cell", async () => {
    const { app, calls } = appWith(() => Response.json(openMeteoBody()));
    const res = await request(app).get("/api/weather/forecast?lat=22.7196&lon=75.8577").expect(200);
    expect(res.body.stale).toBe(false);
    expect(res.body.daily).toHaveLength(2);
    expect(res.body.advice.map((a: { code: string }) => a.code)).toContain("rain_no_spray");
    expect(calls[0]!.searchParams.get("latitude")).toBe("22.7"); // precise location isn't sent
    expect(cellOf(22.7196, 75.8577)).toBe("22.7,75.9");

    await request(app).get("/api/weather/forecast?lat=22.71&lon=75.86").expect(200);
    expect(calls).toHaveLength(1);
  });

  it("serves an older cached forecast, marked stale, when Open-Meteo is down", async () => {
    let up = true;
    const cache = memoryWeatherCache();
    const { app, logs } = appWith(() => (up ? Response.json(openMeteoBody()) : new Response("down", { status: 503 })), cache);
    await request(app).get("/api/weather/forecast?lat=22.7&lon=75.9").expect(200);
    const entry = (await cache.get("22.7,75.9"))!;
    entry.fetchedAt = new Date(Date.now() - 2 * 3_600_000);
    up = false;
    const res = await request(app).get("/api/weather/forecast?lat=22.7&lon=75.9").expect(200);
    expect(res.body.stale).toBe(true);
    expect(logs[0]).toMatch(/503/);
  });

  it("answers 502 when Open-Meteo is down and nothing is cached", async () => {
    const { app } = appWith(() => {
      throw new Error("ECONNRESET");
    });
    const res = await request(app).get("/api/weather/forecast?lat=22.7&lon=75.9").expect(502);
    expect(res.body.error).toMatch(/weather service/);
  });

  it("rejects places outside India", async () => {
    const { app } = appWith(() => Response.json(openMeteoBody()));
    await request(app).get("/api/weather/forecast?lat=51.5&lon=-0.1").expect(400);
    await request(app).get("/api/weather/forecast").expect(400);
  });

  it("searches Indian places and remembers the answer", async () => {
    const { app, calls } = appWith(() =>
      Response.json({
        results: [
          { id: 1269743, name: "Indore", latitude: 22.71792, longitude: 75.8333, country_code: "IN", admin1: "Madhya Pradesh", admin2: "Indore" },
          { id: 9, name: "Indore", latitude: 1, longitude: 1, country_code: "US", admin1: "West Virginia" },
        ],
      }),
    );
    const res = await request(app).get("/api/weather/places?q=Indore").expect(200);
    expect(res.body.places).toEqual([
      { id: 1269743, name: "Indore", district: "Indore", state: "Madhya Pradesh", latitude: 22.71792, longitude: 75.8333 },
    ]);
    expect(calls[0]!.searchParams.get("countryCode")).toBe("IN");
    await request(app).get("/api/weather/places?q=indore").expect(200);
    expect(calls).toHaveLength(1);
    await request(app).get("/api/weather/places?q=a").expect(400);
  });

  it("answers 503 when weather is switched off", async () => {
    const app = createApp({ repo: {} as MandiRepository, defaultState: "Madhya Pradesh", corsOrigins: [] });
    await request(app).get("/api/weather/forecast?lat=22.7&lon=75.9").expect(503);
  });
});

describe("fallback route when Open-Meteo refuses Render's shared IP", () => {
  beforeEach(() => resetWeatherRoutes());
  const route = { proxyUrl: "https://site.example/api/weather", proxyToken: "token-0123456789abcdef" };
  const limited = () =>
    Response.json({ error: true, reason: "Daily API request limit exceeded. Please try again tomorrow." }, { status: 429 });

  it("asks through the proxy, then skips the direct route for a while", async () => {
    const seen: { host: string; target: string | null; token: string | null }[] = [];
    const impl = (async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const token = (init?.headers as Record<string, string> | undefined)?.["x-proxy-token"] ?? null;
      seen.push({ host: url.host, target: url.searchParams.get("target"), token });
      return url.host === "site.example" ? Response.json(openMeteoBody()) : limited();
    }) as unknown as typeof fetch;

    const forecast = await fetchForecast(22.7, 75.9, impl, route);
    expect(forecast.daily).toHaveLength(2);
    expect(seen).toEqual([
      { host: "api.open-meteo.com", target: null, token: null },
      { host: "site.example", target: "forecast", token: "token-0123456789abcdef" },
    ]);

    await fetchForecast(22.7, 75.9, impl, route);
    expect(seen.slice(2).map((s) => s.host)).toEqual(["site.example"]); // direct skipped during cooldown
  });

  it("reports Open-Meteo's reason from both routes when both fail", async () => {
    const impl = (async () => limited()) as unknown as typeof fetch;
    await expect(fetchForecast(22.7, 75.9, impl, route)).rejects.toThrow(
      /429: Daily API request limit exceeded.*; weather service answered 429 via proxy/,
    );
  });

  it("without a proxy, says why the direct call failed", async () => {
    const impl = (async () => limited()) as unknown as typeof fetch;
    await expect(fetchForecast(22.7, 75.9, impl)).rejects.toThrow("weather service answered 429: Daily API request limit exceeded");
  });

  it("uses the proxy for place search too", async () => {
    const impl = (async (input: string | URL) => {
      const url = new URL(String(input));
      if (url.host !== "site.example") return limited();
      expect(url.searchParams.get("target")).toBe("search");
      expect(url.searchParams.get("countryCode")).toBe("IN");
      return Response.json({ results: [{ id: 1, name: "Indore", latitude: 22.7, longitude: 75.8, country_code: "IN", admin1: "Madhya Pradesh" }] });
    }) as unknown as typeof fetch;
    const app = createApp({
      repo: {} as MandiRepository,
      defaultState: "Madhya Pradesh",
      corsOrigins: [],
      weather: { cache: memoryWeatherCache(), fetchImpl: impl, route, log: () => {} },
    });
    const res = await request(app).get("/api/weather/places?q=Indore").expect(200);
    expect(res.body.places[0].name).toBe("Indore");
  });
});
