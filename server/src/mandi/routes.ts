import { Router } from "express";
import { z } from "zod";
import { MIN_POINTS, priceOutlook } from "./forecast.js";
import type { MandiRepository } from "./types.js";

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    // The frontend sends "all" for an unset dropdown; treat it like no filter.
    .transform((value) => (value && value.toLowerCase() !== "all" ? value : undefined));

const baseQuery = z.object({
  state: text(60),
  district: text(80),
  commodity: text(80),
});

const pricesQuery = baseQuery.extend({
  search: text(80),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

const trendQuery = baseQuery.extend({
  days: z.coerce.number().int().min(2).max(90).default(7),
});

const bestQuery = z.object({
  state: text(60),
  district: text(80),
  commodity: z.string().trim().min(1, "Choose a crop").max(80),
  days: z.coerce.number().int().min(1).max(30).default(7),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  variety: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((value) => value || undefined),
});

const forecastQuery = z.object({
  state: text(60),
  district: text(80),
  commodity: z.string().trim().min(1, "Choose a crop").max(80),
  variety: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((value) => value || undefined),
});

/** Days of history the forecast looks at. */
const FORECAST_HISTORY_DAYS = 60;

export function mandiRouter(repo: MandiRepository, defaultState: string) {
  const router = Router();

  router.get("/prices", async (req, res) => {
    const query = pricesQuery.parse(req.query);
    res.json(await repo.listPrices({ ...query, state: query.state ?? defaultState }));
  });

  router.get("/trend", async (req, res) => {
    const query = trendQuery.parse(req.query);
    res.json(await repo.trend({ ...query, state: query.state ?? defaultState }));
  });

  router.get("/forecast", async (req, res) => {
    const query = forecastQuery.parse(req.query);
    const series = await repo.priceSeries({ ...query, state: query.state ?? defaultState, days: FORECAST_HISTORY_DAYS });
    res.json({
      commodity: series.commodity,
      variety: series.variety,
      varieties: series.varieties,
      history: series.points,
      minDays: MIN_POINTS,
      outlook: priceOutlook(series.points),
    });
  });

  router.get("/summary", async (req, res) => {
    const query = baseQuery.parse(req.query);
    res.json(await repo.summary({ state: query.state ?? defaultState, district: query.district }));
  });

  router.get("/best", async (req, res) => {
    const query = bestQuery.parse(req.query);
    res.json(await repo.bestMandis({ ...query, state: query.state ?? defaultState }));
  });

  router.get("/filters", async (req, res) => {
    const query = baseQuery.parse(req.query);
    res.json(await repo.filters({ state: query.state ?? defaultState }));
  });

  return router;
}
