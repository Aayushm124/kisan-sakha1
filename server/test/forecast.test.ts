import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { priceOutlook, type SeriesPoint } from "../src/mandi/forecast.js";
import type { MandiRepository } from "../src/mandi/types.js";

/** Daily prices from a start date, skipping Sundays like most mandis. */
function series(prices: (i: number) => number, days: number, start = "2026-10-01"): SeriesPoint[] {
  const out: SeriesPoint[] = [];
  const t0 = Date.parse(`${start}T00:00:00Z`);
  for (let i = 0; i < days; i++) {
    const date = new Date(t0 + i * 86_400_000);
    if (date.getUTCDay() === 0) continue;
    out.push({ date: date.toISOString().slice(0, 10), price: prices(i) });
  }
  return out;
}

/** Deterministic noise in [-1, 1]. */
const noise = (i: number) => Math.sin(i * 12.9898) * 43758.5453 % 1;

describe("priceOutlook", () => {
  it("says nothing with fewer than 10 days of prices", () => {
    expect(priceOutlook(series(() => 2000, 9))).toBeNull();
  });

  it("calls a steady price flat, with a narrow range and high confidence", () => {
    const outlook = priceOutlook(series((i) => 2000 * (1 + 0.004 * noise(i)), 50))!;
    expect(outlook.direction).toBe("flat");
    expect(Math.abs(outlook.changePct)).toBeLessThan(2);
    expect(outlook.forecast).toHaveLength(7);
    const last = outlook.forecast[6]!;
    expect(last.low).toBeLessThan(last.price);
    expect(last.high).toBeGreaterThan(last.price);
    expect((last.high - last.low) / last.price).toBeLessThan(0.08);
    expect(outlook.confidence).toBe("high");
    expect(outlook.backtest!.samples).toBeGreaterThanOrEqual(10);
  });

  it("follows a rising price up, but damped below a straight-line projection", () => {
    // +1% a day.
    const outlook = priceOutlook(series((i) => 2000 * 1.01 ** i * (1 + 0.003 * noise(i)), 40))!;
    expect(outlook.direction).toBe("up");
    expect(outlook.changePct).toBeGreaterThan(3);
    expect(outlook.changePct).toBeLessThan(7.2); // undamped would be ~7.2%
    // Ranges widen further out.
    const width = (p: { low: number; high: number; price: number }) => (p.high - p.low) / p.price;
    expect(width(outlook.forecast[6]!)).toBeGreaterThan(width(outlook.forecast[0]!));
    expect(outlook.forecast[0]!.date > outlook.lastDate).toBe(true);
  });

  it("follows a falling price down", () => {
    const outlook = priceOutlook(series((i) => 3000 * 0.99 ** i, 30))!;
    expect(outlook.direction).toBe("down");
    expect(outlook.changePct).toBeLessThan(-3);
  });

  it("isn't thrown by one wild report", () => {
    const prices = series((i) => 2000 * (1 + 0.003 * noise(i)), 40);
    prices[prices.length - 3]!.price = 6000;
    const outlook = priceOutlook(prices)!;
    expect(outlook.direction).toBe("flat");
    expect(outlook.forecast[6]!.price).toBeGreaterThan(1900);
    expect(outlook.forecast[6]!.price).toBeLessThan(2100);
  });

  it("never predicts more than a 20% move in a week", () => {
    const outlook = priceOutlook(series((i) => 1000 * 1.08 ** i, 25))!;
    expect(outlook.changePct).toBeLessThanOrEqual(20);
  });

  it("has low confidence for a jumpy price with short history", () => {
    const outlook = priceOutlook(series((i) => 2000 * (1 + 0.15 * noise(i)), 14))!;
    expect(outlook.confidence).toBe("low");
  });
});

describe("GET /api/mandi/forecast", () => {
  const points = series((i) => 2000 + i * 15, 30).map((p) => ({ ...p, markets: 4 }));
  const repo = {
    priceSeries: vi.fn().mockResolvedValue({ commodity: "Wheat", variety: "Lokwan", varieties: [{ variety: "Lokwan", markets: 4 }], points }),
  } as unknown as MandiRepository;
  const app = createApp({ repo, defaultState: "Madhya Pradesh", corsOrigins: [] });

  it("returns history and an outlook for a crop", async () => {
    const res = await request(app).get("/api/mandi/forecast?commodity=Wheat&district=Indore").expect(200);
    expect(repo.priceSeries).toHaveBeenCalledWith({ state: "Madhya Pradesh", district: "Indore", commodity: "Wheat", variety: undefined, days: 60 });
    expect(res.body).toMatchObject({ commodity: "Wheat", variety: "Lokwan", minDays: 10 });
    expect(res.body.history).toHaveLength(points.length);
    expect(res.body.outlook.forecast).toHaveLength(7);
    expect(res.body.outlook.direction).toBe("up");
  });

  it("needs a crop", async () => {
    await request(app).get("/api/mandi/forecast").expect(400);
  });

  it("returns a null outlook when history is short", async () => {
    vi.mocked(repo.priceSeries).mockResolvedValueOnce({ commodity: "Wheat", variety: "Lokwan", varieties: [], points: points.slice(0, 5) });
    const res = await request(app).get("/api/mandi/forecast?commodity=Wheat").expect(200);
    expect(res.body.outlook).toBeNull();
  });
});
