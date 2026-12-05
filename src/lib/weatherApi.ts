/** Typed client for the weather endpoints. Shapes mirror server/src/weather. */
import { apiFetch } from "./apiClient";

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
  rainMm: number;
  rainChance: number;
  windMax: number;
  humidity: number;
  et0: number;
}

export type AdviceCode =
  | "heavy_rain"
  | "heat"
  | "frost"
  | "rain_no_spray"
  | "high_wind"
  | "fungal_risk"
  | "dry_spell"
  | "spray_window";

export interface Advice {
  code: AdviceCode;
  severity: "warning" | "caution" | "good";
  dates: string[];
  value: number;
}

export interface Forecast {
  latitude: number;
  longitude: number;
  fetchedAt: string;
  stale: boolean;
  current: CurrentWeather;
  daily: DailyWeather[];
  advice: Advice[];
}

export interface Place {
  id: number;
  name: string;
  district: string | null;
  state: string | null;
  latitude: number;
  longitude: number;
}

export const weatherApi = {
  async forecast(latitude: number, longitude: number, signal?: AbortSignal): Promise<Forecast> {
    const params = new URLSearchParams({ lat: latitude.toFixed(4), lon: longitude.toFixed(4) });
    const response = await apiFetch(`/weather/forecast?${params}`, { signal });
    return response.json() as Promise<Forecast>;
  },
  async places(query: string, signal?: AbortSignal): Promise<Place[]> {
    const response = await apiFetch(`/weather/places?${new URLSearchParams({ q: query })}`, { signal });
    return ((await response.json()) as { places: Place[] }).places;
  },
};

/** "Indore district" -> "Indore": Open-Meteo adds the word; the district is clear without it. */
export function districtOf(place: Pick<Place, "name" | "district">) {
  const district = place.district?.replace(/\s+district$/i, "").trim() || null;
  return district && district.toLowerCase() !== place.name.toLowerCase() ? district : null;
}

/** "Indore, Madhya Pradesh" — district only when it differs from the place name. */
export function placeLabel(place: Pick<Place, "name" | "district" | "state">) {
  return [place.name, districtOf(place), place.state].filter(Boolean).join(", ");
}
