/**
 * A short-range price outlook from a crop's own recent history.
 *
 * Deliberately simple and explainable:
 *   - work on log prices, so changes are in percent;
 *   - trend = Theil–Sen slope (median of pairwise slopes) over the last few
 *     weeks, which one bad report can't swing;
 *   - the trend is damped, so a rise doesn't run on forever;
 *   - the range comes from how much the price usually moves day to day;
 *   - accuracy is measured by replaying the method on past days and checking
 *     against what happened, next to a "no change" guess for comparison.
 *
 * It only knows past prices. It can't see rain, arrivals, MSP or exports, and
 * the page says so.
 */

export interface SeriesPoint {
  date: string; // YYYY-MM-DD
  price: number;
}

export interface ForecastPoint {
  date: string;
  price: number;
  low: number;
  high: number;
}

export interface Backtest {
  /** Average error of this method 3–7 days ahead, in percent. */
  mape: number;
  /** Average error of guessing "no change", for comparison. */
  naiveMape: number;
  samples: number;
}

export type Direction = "up" | "down" | "flat";
export type Confidence = "low" | "medium" | "high";

export interface PriceOutlook {
  lastDate: string;
  lastPrice: number;
  forecast: ForecastPoint[];
  /** Change from the last price to the last forecast day, in percent. */
  changePct: number;
  direction: Direction;
  confidence: Confidence;
  backtest: Backtest | null;
}

export const MIN_POINTS = 10;
const HORIZON_DAYS = 7;
const TREND_WINDOW = 21; // points used for the slope
const LEVEL_WINDOW = 5; // points used to anchor today's level
const DAMPING = 0.9;
const MAX_LOG_CHANGE = Math.log(1.2); // never predict more than ±20% in a week
const Z80 = 1.2816; // 80% range
const FLAT_PCT = 2;

const DAY_MS = 86_400_000;
const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;
const dateOf = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

interface Model {
  lastDay: number;
  level: number;
  slope: number;
  /** Typical day-to-day move of the log price. */
  sigma: number;
}

/** Fits the model on points sorted by date (needs at least 3). */
function fit(points: { day: number; y: number }[]): Model {
  const recent = points.slice(-TREND_WINDOW);
  const slopes: number[] = [];
  for (let i = 0; i < recent.length; i++) {
    for (let j = i + 1; j < recent.length; j++) {
      const dx = recent[j]!.day - recent[i]!.day;
      if (dx > 0) slopes.push((recent[j]!.y - recent[i]!.y) / dx);
    }
  }
  const slope = slopes.length ? median(slopes) : 0;
  const lastDay = points[points.length - 1]!.day;
  // Today's level: recent points moved along the trend to the last day, then the median.
  const level = median(points.slice(-LEVEL_WINDOW).map((p) => p.y + slope * (lastDay - p.day)));

  // Robust spread (MAD) of per-day changes; gaps (weekends, holidays) are scaled down.
  const moves: number[] = [];
  for (let i = 1; i < recent.length; i++) {
    const dx = recent[i]!.day - recent[i - 1]!.day;
    if (dx > 0) moves.push((recent[i]!.y - recent[i - 1]!.y) / Math.sqrt(dx));
  }
  const center = moves.length ? median(moves) : 0;
  const mad = moves.length ? median(moves.map((m) => Math.abs(m - center))) : 0;
  return { lastDay, level, slope, sigma: Math.max(mad * 1.4826, 0.005) };
}

/** Log-price change predicted h days after the model's last day. */
function drift(model: Model, h: number) {
  let steps = 0;
  for (let k = 1; k <= h; k++) steps += DAMPING ** k;
  const change = model.slope * steps;
  return Math.max(-MAX_LOG_CHANGE, Math.min(MAX_LOG_CHANGE, change));
}

/** Replays the method from past days and compares with what was reported 3–7 days later. */
function backtest(points: { day: number; y: number }[]): Backtest | null {
  const errors: number[] = [];
  const naive: number[] = [];
  for (let origin = MIN_POINTS - 1; origin < points.length - 1; origin++) {
    const history = points.slice(0, origin + 1);
    const model = fit(history);
    const target = points.slice(origin + 1).find((p) => p.day - model.lastDay >= 3 && p.day - model.lastDay <= HORIZON_DAYS);
    if (!target) continue;
    const predicted = model.level + drift(model, target.day - model.lastDay);
    errors.push(Math.abs(Math.exp(predicted - target.y) - 1));
    naive.push(Math.abs(Math.exp(history[history.length - 1]!.y - target.y) - 1));
  }
  if (errors.length < 3) return null;
  const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
  const round1 = (value: number) => Math.round(value * 1000) / 10;
  return { mape: round1(mean(errors)), naiveMape: round1(mean(naive)), samples: errors.length };
}

function confidenceOf(points: number, test: Backtest | null): Confidence {
  if (!test) return "low";
  // A method clearly worse than "no change" deserves no confidence.
  if (test.mape > test.naiveMape * 1.1 && test.mape - test.naiveMape > 1) return "low";
  if (points >= 30 && test.samples >= 10 && test.mape <= 5) return "high";
  if (points >= 15 && test.mape <= 10) return "medium";
  return "low";
}

/** Null when there's too little history (fewer than MIN_POINTS days) to say anything. */
export function priceOutlook(series: SeriesPoint[]): PriceOutlook | null {
  const points = series
    .filter((p) => p.price > 0)
    .map((p) => ({ day: dayNumber(p.date), y: Math.log(p.price) }))
    .sort((a, b) => a.day - b.day);
  if (points.length < MIN_POINTS) return null;

  const model = fit(points);
  const lastPrice = Math.exp(points[points.length - 1]!.y);
  const forecast: ForecastPoint[] = [];
  for (let h = 1; h <= HORIZON_DAYS; h++) {
    const center = model.level + drift(model, h);
    const spread = Z80 * model.sigma * Math.sqrt(h);
    forecast.push({
      date: dateOf(model.lastDay + h),
      price: Math.round(Math.exp(center)),
      low: Math.round(Math.exp(center - spread)),
      high: Math.round(Math.exp(center + spread)),
    });
  }

  // Measured from the smoothed level, so one odd report today doesn't read as a trend.
  const changePct = Math.round((Math.exp(drift(model, HORIZON_DAYS)) - 1) * 1000) / 10;
  const test = backtest(points);
  return {
    lastDate: dateOf(model.lastDay),
    lastPrice: Math.round(lastPrice),
    forecast,
    changePct,
    direction: Math.abs(changePct) < FLAT_PCT ? "flat" : changePct > 0 ? "up" : "down",
    confidence: confidenceOf(points.length, test),
    backtest: test,
  };
}
