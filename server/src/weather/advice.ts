/**
 * Turns a 7-day forecast into plain farm advice. Advice is returned as codes
 * plus numbers, and the website writes the sentence in the visitor's language.
 *
 * Thresholds follow common agromet bulletin guidance (IMD / KVK advisories):
 * don't spray before rain or in strong wind, protect crops from heat and frost,
 * and watch for fungal disease in warm, humid spells.
 */
import type { DailyWeather } from "./openMeteo.js";

export type AdviceCode =
  | "heavy_rain"
  | "heat"
  | "frost"
  | "rain_no_spray"
  | "high_wind"
  | "fungal_risk"
  | "dry_spell"
  | "spray_window";

export type AdviceSeverity = "warning" | "caution" | "good";

export interface Advice {
  code: AdviceCode;
  severity: AdviceSeverity;
  /** Days the advice applies to (YYYY-MM-DD), in order. */
  dates: string[];
  /** The number behind the advice, e.g. the most rain (mm) or highest temperature (°C). */
  value: number;
}

export const THRESHOLDS = {
  heavyRainMm: 50,
  heatC: 40,
  frostC: 4,
  rainChance: 60,
  rainMm: 5,
  windKmh: 25,
  humidHumidity: 80,
  fungalMinC: 20,
  fungalMaxC: 32,
  dryWeekMm: 2,
  dryEt0Mm: 5,
  sprayMaxChance: 30,
  sprayMaxWindKmh: 15,
  sprayMaxC: 35,
} as const;

/** Spraying and rain-before-spraying advice only looks this many days ahead. */
const SPRAY_HORIZON_DAYS = 3;

const ORDER: Record<AdviceSeverity, number> = { warning: 0, caution: 1, good: 2 };

export function farmAdvice(days: DailyWeather[]): Advice[] {
  const t = THRESHOLDS;
  const advice: Advice[] = [];
  const add = (code: AdviceCode, severity: AdviceSeverity, matching: DailyWeather[], value: (d: DailyWeather) => number, pick: "max" | "min" = "max") => {
    if (!matching.length) return;
    const values = matching.map(value);
    advice.push({
      code,
      severity,
      dates: matching.map((d) => d.date),
      value: pick === "max" ? Math.max(...values) : Math.min(...values),
    });
  };
  const soon = days.slice(0, SPRAY_HORIZON_DAYS);
  const rainy = (d: DailyWeather) => d.rainChance >= t.rainChance || d.rainMm >= t.rainMm;

  add("heavy_rain", "warning", days.filter((d) => d.rainMm >= t.heavyRainMm), (d) => d.rainMm);
  add("heat", "warning", days.filter((d) => d.tempMax >= t.heatC), (d) => d.tempMax);
  add("frost", "warning", days.filter((d) => d.tempMin <= t.frostC), (d) => d.tempMin, "min");
  add("rain_no_spray", "caution", soon.filter((d) => rainy(d) && d.rainMm < t.heavyRainMm), (d) => d.rainChance);
  add("high_wind", "caution", days.filter((d) => d.windMax >= t.windKmh), (d) => d.windMax);

  // Fungal disease needs a spell, not a single humid day: two or more days in a row.
  const humidWarm = (d: DailyWeather) =>
    d.humidity >= t.humidHumidity && d.tempMax >= t.fungalMinC && d.tempMax <= t.fungalMaxC;
  const fungalDays = days.filter((d, i) => humidWarm(d) && ((days[i - 1] && humidWarm(days[i - 1]!)) || (days[i + 1] && humidWarm(days[i + 1]!))));
  add("fungal_risk", "caution", fungalDays, (d) => d.humidity);

  const weekRain = days.reduce((sum, d) => sum + d.rainMm, 0);
  const avgEt0 = days.length ? days.reduce((sum, d) => sum + d.et0, 0) / days.length : 0;
  if (days.length && weekRain < t.dryWeekMm && avgEt0 >= t.dryEt0Mm) {
    advice.push({ code: "dry_spell", severity: "caution", dates: days.map((d) => d.date), value: Math.round(avgEt0 * 10) / 10 });
  }

  const sprayDay = soon.find(
    (d) => d.rainChance < t.sprayMaxChance && d.rainMm < 1 && d.windMax < t.sprayMaxWindKmh && d.tempMax < t.sprayMaxC,
  );
  // Worth saying when rain or wind narrows the choice, or when there's nothing else to say.
  const sprayMatters = !advice.length || advice.some((a) => a.code === "rain_no_spray" || a.code === "high_wind");
  if (sprayDay && sprayMatters) {
    advice.push({ code: "spray_window", severity: "good", dates: [sprayDay.date], value: sprayDay.windMax });
  }

  return advice.sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
}
