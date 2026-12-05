/** Words and icons for weather codes and farm advice, in the site language. */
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
import type { I18n } from "@/i18n/context";
import { formatDate } from "./format";
import type { Advice } from "./weatherApi";

type T = I18n["t"];

/** WMO weather interpretation codes, as used by Open-Meteo. */
export function describeWeather(t: T, code: number, isDay = true): { label: string; icon: LucideIcon } {
  if (code === 0) return { label: t("weather.codes.clear"), icon: isDay ? Sun : Moon };
  if (code <= 2) return { label: t("weather.codes.partly"), icon: CloudSun };
  if (code === 3) return { label: t("weather.codes.cloudy"), icon: Cloud };
  if (code === 45 || code === 48) return { label: t("weather.codes.fog"), icon: CloudFog };
  if (code >= 51 && code <= 57) return { label: t("weather.codes.drizzle"), icon: CloudDrizzle };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { label: code === 65 || code === 82 ? t("weather.codes.heavyRain") : t("weather.codes.rain"), icon: CloudRain };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: t("weather.codes.snow"), icon: CloudSnow };
  if (code >= 95) return { label: t("weather.codes.storm"), icon: CloudLightning };
  return { label: t("weather.codes.cloudy"), icon: Cloud };
}

/** "Today", "Tomorrow", or "Wed 9 Dec", relative to the forecast's first day. */
export function dayLabel(t: T, date: string, today: string) {
  const diff = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
  if (diff === 0) return t("common.time.today");
  if (diff === 1) return t("common.time.tomorrow");
  return formatDate(date, { weekday: "short", day: "numeric", month: "short" });
}

function when(t: T, dates: string[], today: string) {
  const first = dayLabel(t, dates[0]!, today);
  if (dates.length === 1) return first;
  if (dates.length === 2) return t("weather.advice.oneMoreDay", { first });
  return t("weather.advice.moreDays", { first, count: dates.length - 1 });
}

/** A short title and a plain instruction for one piece of advice. */
export function adviceText(t: T, advice: Advice, today: string): { title: string; body: string } {
  // The dry-spell number is mm per day with one decimal; the rest read better whole.
  const value = advice.code === "dry_spell" ? advice.value : Math.round(advice.value);
  const vars = { when: when(t, advice.dates, today), value };
  return {
    title: t(`weather.advice.${advice.code}`, vars),
    body: t(`weather.advice.${advice.code}Body`, vars),
  };
}
