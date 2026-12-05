/** Words and icons for weather codes and farm advice. */
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Moon,
  Sun,
  type LucideIcon,
} from "lucide-react";
import { formatDate } from "./format";
import type { Advice } from "./weatherApi";

/** WMO weather interpretation codes, as used by Open-Meteo. */
export function describeWeather(code: number, isDay = true): { label: string; icon: LucideIcon } {
  if (code === 0) return { label: "Clear sky", icon: isDay ? Sun : Moon };
  if (code <= 2) return { label: "Partly cloudy", icon: CloudSun };
  if (code === 3) return { label: "Cloudy", icon: Cloud };
  if (code === 45 || code === 48) return { label: "Fog", icon: CloudFog };
  if (code >= 51 && code <= 57) return { label: "Drizzle", icon: CloudDrizzle };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { label: code === 65 || code === 82 ? "Heavy rain" : "Rain", icon: CloudRain };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: "Snow", icon: CloudSnow };
  if (code >= 95) return { label: "Thunderstorm", icon: CloudLightning };
  return { label: "Cloudy", icon: Cloud };
}

/** "Today", "Tomorrow", or "Wed 9 Dec", relative to the forecast's first day. */
export function dayLabel(date: string, today: string) {
  const diff = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  return formatDate(date, { weekday: "short", day: "numeric", month: "short" });
}

function when(dates: string[], today: string) {
  const first = dayLabel(dates[0]!, today);
  if (dates.length === 1) return first;
  return `${first} and ${dates.length - 1} more day${dates.length > 2 ? "s" : ""}`;
}

/** A short title and a plain instruction for each advice code. */
export function adviceText(advice: Advice, today: string): { title: string; body: string } {
  const on = when(advice.dates, today);
  const v = Math.round(advice.value);
  switch (advice.code) {
    case "heavy_rain":
      return {
        title: `Heavy rain: ${on} (up to ${v} mm)`,
        body: "Clear field drains so water doesn't stand. Hold off on harvesting, sowing and fertiliser until it passes, and move harvested grain under cover.",
      };
    case "heat":
      return {
        title: `Heat: ${on} (up to ${v}°C)`,
        body: "Water crops early in the morning or in the evening, not at midday. Shade nurseries and give animals extra water and shade.",
      };
    case "frost":
      return {
        title: `Frost risk: ${on} (down to ${v}°C)`,
        body: "Give a light irrigation in the evening before the cold night; wet soil holds heat. Cover nurseries and young plants overnight.",
      };
    case "rain_no_spray":
      return {
        title: `Rain likely: ${on} (${v}% chance)`,
        body: "Don't spray pesticide or apply fertiliser just before rain; it will wash off. Wait until the rain has passed.",
      };
    case "high_wind":
      return {
        title: `Strong wind: ${on} (up to ${v} km/h)`,
        body: "Don't spray in strong wind; it drifts away. Support tall crops like sugarcane and banana.",
      };
    case "fungal_risk":
      return {
        title: `Fungal disease risk: ${on}`,
        body: `Warm, humid weather (humidity up to ${v}%) helps blight and mildew spread. Check leaves every day; if you see spots, scan a photo with Crop Doctor.`,
      };
    case "dry_spell":
      return {
        title: "No rain this week",
        body: `Crops will lose about ${advice.value} mm of water a day. Plan irrigation, and water in the morning or evening to lose less to the sun.`,
      };
    case "spray_window":
      return {
        title: `Good day to spray: ${on}`,
        body: "Dry and calm, so sprays stay on the leaves. Spray in the morning or late afternoon.",
      };
  }
}
