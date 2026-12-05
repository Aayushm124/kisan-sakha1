/**
 * Open-Meteo client: free weather forecasts and place search, no API key.
 * https://open-meteo.com (data under CC BY 4.0; credited on the weather page).
 */

export interface CurrentWeather {
  time: string;
  temperature: number;
  humidity: number;
  precipitation: number;
  windSpeed: number;
  weatherCode: number;
  isDay: boolean;
}

export interface DailyWeather {
  date: string;
  weatherCode: number;
  tempMax: number;
  tempMin: number;
  /** Total rain, snow and showers, mm. */
  rainMm: number;
  /** Highest chance of rain during the day, %. */
  rainChance: number;
  /** km/h */
  windMax: number;
  /** Average relative humidity, %. */
  humidity: number;
  /** Reference evapotranspiration (how much water a crop loses), mm. */
  et0: number;
}

export interface Forecast {
  latitude: number;
  longitude: number;
  timezone: string;
  fetchedAt: string;
  current: CurrentWeather;
  daily: DailyWeather[];
}

export interface Place {
  id: number;
  name: string;
  district: string | null;
  state: string | null;
  latitude: number;
  longitude: number;
}

export type FetchLike = typeof fetch;

export class WeatherProviderError extends Error {}

const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search";

const DAILY = [
  "weather_code",
  "temperature_2m_max",
  "temperature_2m_min",
  "precipitation_sum",
  "precipitation_probability_max",
  "wind_speed_10m_max",
  "et0_fao_evapotranspiration",
];
const CURRENT = ["temperature_2m", "relative_humidity_2m", "precipitation", "wind_speed_10m", "weather_code", "is_day"];

const num = (value: unknown, fallback = 0) => (typeof value === "number" && Number.isFinite(value) ? value : fallback);
const round1 = (value: number) => Math.round(value * 10) / 10;

export interface WeatherRoute {
  /** The api/weather Vercel function, tried when Open-Meteo refuses the direct call. */
  proxyUrl?: string;
  proxyToken?: string;
}

/** How long to skip the direct route after Open-Meteo refused it (rate limit or block). */
const DIRECT_COOLDOWN_MS = 60 * 60_000;
let directBlockedUntil = 0;

/** For tests. */
export function resetWeatherRoutes() {
  directBlockedUntil = 0;
}

async function request(fetchImpl: FetchLike, url: URL, headers: Record<string, string> = {}) {
  try {
    return await fetchImpl(url, { headers, signal: AbortSignal.timeout(10_000) });
  } catch (error) {
    throw new WeatherProviderError(`weather service unreachable: ${(error as Error).message}`);
  }
}

/** Open-Meteo explains refusals as {"error": true, "reason": "..."}. */
async function failure(response: Response, via: string) {
  const body = await response.text().catch(() => "");
  let reason = body.slice(0, 160);
  try {
    reason = (JSON.parse(body) as { reason?: string }).reason ?? reason;
  } catch {
    // not JSON; keep the text
  }
  return new WeatherProviderError(`weather service answered ${response.status}${via}${reason ? `: ${reason}` : ""}`);
}

async function getJson(
  fetchImpl: FetchLike,
  url: URL,
  target: "forecast" | "search",
  route: WeatherRoute,
): Promise<Record<string, unknown>> {
  let directError: WeatherProviderError | null = null;
  if (!route.proxyUrl || Date.now() >= directBlockedUntil) {
    try {
      const response = await request(fetchImpl, url);
      if (response.ok) return (await response.json()) as Record<string, unknown>;
      directError = await failure(response, "");
      // Rate limits and blocks are about our (shared) IP; try the other route for a while.
      if (response.status === 429 || response.status === 403) directBlockedUntil = Date.now() + DIRECT_COOLDOWN_MS;
    } catch (error) {
      if (!(error instanceof WeatherProviderError)) throw error;
      directError = error;
    }
  }
  if (!route.proxyUrl || !route.proxyToken) throw directError!;

  const proxied = new URL(route.proxyUrl);
  proxied.searchParams.set("target", target);
  for (const [name, value] of url.searchParams) proxied.searchParams.set(name, value);
  const response = await request(fetchImpl, proxied, { "x-proxy-token": route.proxyToken });
  if (!response.ok) {
    const proxyError = await failure(response, " via proxy");
    throw new WeatherProviderError(directError ? `${directError.message}; ${proxyError.message}` : proxyError.message);
  }
  return (await response.json()) as Record<string, unknown>;
}

export async function fetchForecast(
  latitude: number,
  longitude: number,
  fetchImpl: FetchLike = fetch,
  route: WeatherRoute = {},
): Promise<Forecast> {
  const url = new URL(FORECAST_URL);
  url.searchParams.set("latitude", String(latitude));
  url.searchParams.set("longitude", String(longitude));
  url.searchParams.set("daily", DAILY.join(","));
  url.searchParams.set("current", CURRENT.join(","));
  // Daily mean humidity is worked out from hourly values, which every model provides.
  url.searchParams.set("hourly", "relative_humidity_2m");
  url.searchParams.set("timezone", "Asia/Kolkata");
  url.searchParams.set("forecast_days", "7");

  const body = await getJson(fetchImpl, url, "forecast", route);
  const daily = body.daily as Record<string, unknown[]> | undefined;
  const hourly = body.hourly as Record<string, unknown[]> | undefined;
  const current = body.current as Record<string, unknown> | undefined;
  if (!daily?.time || !current) throw new WeatherProviderError("weather service sent an unexpected answer");

  const humidityByDay = new Map<string, number[]>();
  (hourly?.time ?? []).forEach((time, i) => {
    const value = hourly?.relative_humidity_2m?.[i];
    if (typeof time !== "string" || typeof value !== "number") return;
    const day = time.slice(0, 10);
    humidityByDay.set(day, [...(humidityByDay.get(day) ?? []), value]);
  });

  return {
    latitude: num(body.latitude, latitude),
    longitude: num(body.longitude, longitude),
    timezone: String(body.timezone ?? "Asia/Kolkata"),
    fetchedAt: new Date().toISOString(),
    current: {
      time: String(current.time ?? ""),
      temperature: round1(num(current.temperature_2m)),
      humidity: Math.round(num(current.relative_humidity_2m)),
      precipitation: round1(num(current.precipitation)),
      windSpeed: round1(num(current.wind_speed_10m)),
      weatherCode: num(current.weather_code),
      isDay: num(current.is_day, 1) === 1,
    },
    daily: (daily.time as string[]).map((date, i) => {
      const humidity = humidityByDay.get(date) ?? [];
      return {
        date,
        weatherCode: num(daily.weather_code?.[i]),
        tempMax: round1(num(daily.temperature_2m_max?.[i])),
        tempMin: round1(num(daily.temperature_2m_min?.[i])),
        rainMm: round1(num(daily.precipitation_sum?.[i])),
        rainChance: Math.round(num(daily.precipitation_probability_max?.[i])),
        windMax: round1(num(daily.wind_speed_10m_max?.[i])),
        humidity: humidity.length ? Math.round(humidity.reduce((a, b) => a + b, 0) / humidity.length) : 0,
        et0: round1(num(daily.et0_fao_evapotranspiration?.[i])),
      };
    }),
  };
}

/** Villages, towns and cities in India matching the name. */
export async function searchPlaces(name: string, fetchImpl: FetchLike = fetch, route: WeatherRoute = {}): Promise<Place[]> {
  const url = new URL(GEOCODE_URL);
  url.searchParams.set("name", name);
  url.searchParams.set("count", "8");
  url.searchParams.set("language", "en");
  url.searchParams.set("countryCode", "IN");
  url.searchParams.set("format", "json");

  const body = await getJson(fetchImpl, url, "search", route);
  const results = (body.results as Record<string, unknown>[] | undefined) ?? [];
  return results
    .filter((r) => r.country_code === "IN" && typeof r.latitude === "number" && typeof r.longitude === "number")
    .map((r) => ({
      id: num(r.id),
      name: String(r.name),
      district: typeof r.admin2 === "string" ? r.admin2 : null,
      state: typeof r.admin1 === "string" ? r.admin1 : null,
      latitude: r.latitude as number,
      longitude: r.longitude as number,
    }));
}
