/**
 * Runs the real SQL against Postgres. Skipped unless TEST_DATABASE_URL is set
 * (CI provides one). The database is wiped, so never point it at real data.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPool } from "../src/db/pool.js";
import { migrate } from "../src/db/migrate.js";
import { ingest } from "../src/ingest/run.js";
import { createMandiRepository } from "../src/mandi/repository.js";
import type { RawRecord } from "../src/ingest/normalize.js";

const url = process.env.TEST_DATABASE_URL;
const STATE = "Madhya Pradesh";

const rec = (date: string, district: string, market: string, commodity: string, modal: number): RawRecord => ({
  state: STATE,
  district,
  market,
  commodity,
  variety: "Other",
  grade: "FAQ",
  arrival_date: date,
  min_price: String(modal - 100),
  max_price: String(modal + 100),
  modal_price: String(modal),
});

// Two weeks of data: 2026-11-18 .. 2026-12-01 (dd/mm/yyyy as the API sends it).
function fixture(): RawRecord[] {
  const records: RawRecord[] = [];
  for (let day = 18; day <= 31; day++) {
    const date = day <= 30 ? `${day}/11/2026` : "01/12/2026";
    const isThisWeek = day >= 25;
    records.push(rec(date, "Indore", "Indore", "Wheat", isThisWeek ? 2500 : 2400));
    records.push(rec(date, "Bhopal", "Bhopal", "Wheat", isThisWeek ? 2700 : 2600));
    records.push(rec(date, "Indore", "Indore", "Gram", 5000));
  }
  records.push(rec("01/12/2026", "Ujjain", "Ujjain 50% Mandi", "Soyabean", 4300));
  return records;
}

describe.skipIf(!url)("Postgres repository", () => {
  const pool = createPool({ DATABASE_URL: url ?? "", DATABASE_SSL: false });
  const repo = createMandiRepository(pool);
  const log = () => {};

  beforeAll(async () => {
    await pool.query("DROP TABLE IF EXISTS mandi_prices, ingestion_runs, schema_migrations");
    await migrate(pool, log);
    await migrate(pool, log); // second run must be a no-op
    const result = await ingest({ pool, states: [STATE], fetchRecords: async () => fixture(), log });
    expect(result).toMatchObject({ fetched: 43, valid: 43, upserted: 43, skipped: 0 });
  });

  afterAll(() => pool.end());

  it("re-running ingestion with unchanged data changes nothing", async () => {
    const again = await ingest({ pool, states: [STATE], fetchRecords: async () => fixture(), log });
    expect(again.upserted).toBe(0);
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM mandi_prices");
    expect(rows[0].n).toBe(43);
  });

  it("lists the latest day's prices with change vs the previous report", async () => {
    const page = await repo.listPrices({ state: STATE, limit: 25, offset: 0 });
    expect(page.date).toBe("2026-12-01");
    expect(page.total).toBe(4);
    const wheatIndore = page.items.find((i) => i.commodity === "Wheat" && i.district === "Indore");
    expect(wheatIndore).toMatchObject({ modalPrice: 2500, minPrice: 2400, changePct: 0, previousDate: "2026-11-30" });
    const soy = page.items.find((i) => i.commodity === "Soyabean");
    expect(soy?.changePct).toBeNull();
  });

  it("filters case-insensitively, searches safely and paginates", async () => {
    const wheat = await repo.listPrices({ state: STATE, commodity: "wheat", limit: 1, offset: 1 });
    expect(wheat.total).toBe(2);
    expect(wheat.items).toHaveLength(1);
    expect(wheat.items[0]!.district).toBe("Indore"); // ordered by district: Bhopal, Indore

    const search = await repo.listPrices({ state: STATE, search: "50%", limit: 25, offset: 0 });
    expect(search.items.map((i) => i.market)).toEqual(["Ujjain 50% Mandi"]);

    const none = await repo.listPrices({ state: "Kerala", limit: 25, offset: 0 });
    expect(none).toEqual({ date: null, total: 0, items: [] });
  });

  it("builds a daily trend for the most-reported commodities", async () => {
    const trend = await repo.trend({ state: STATE, days: 7 });
    expect(trend.commodities.sort()).toEqual(["Gram", "Soyabean", "Wheat"]);
    const wheat = trend.points.filter((p) => p.commodity === "Wheat");
    expect(wheat).toHaveLength(7);
    expect(wheat[0]).toEqual({ date: "2026-11-25", commodity: "Wheat", avgModalPrice: 2600, markets: 2 });

    const one = await repo.trend({ state: STATE, district: "indore", commodity: "WHEAT", days: 3 });
    expect(one.commodities).toEqual(["Wheat"]);
    expect(one.points.map((p) => p.avgModalPrice)).toEqual([2500, 2500, 2500]);
  });

  it("summarises this week against last week", async () => {
    const summary = await repo.summary({ state: STATE });
    expect(summary).toMatchObject({ latestDate: "2026-12-01", markets: 3, commodities: 3 });
    expect(summary.lastUpdatedAt).not.toBeNull();
    const wheat = summary.cards.find((c) => c.commodity === "Wheat");
    expect(wheat).toEqual({ commodity: "Wheat", avgModalPrice: 2600, previousAvgModalPrice: 2500, changePct: 4 });
    const soy = summary.cards.find((c) => c.commodity === "Soyabean");
    expect(soy?.changePct).toBeNull();
  });

  it("lists filter options from recent data", async () => {
    expect(await repo.filters({ state: STATE })).toEqual({
      states: [STATE],
      districts: ["Bhopal", "Indore", "Ujjain"],
      commodities: ["Gram", "Soyabean", "Wheat"],
    });
  });

  it("records a failed ingestion run without touching prices", async () => {
    await expect(
      ingest({ pool, states: [STATE], fetchRecords: async () => Promise.reject(new Error("API down")), log }),
    ).rejects.toThrow("API down");
    const { rows } = await pool.query(
      "SELECT status, error FROM ingestion_runs ORDER BY id DESC LIMIT 1",
    );
    expect(rows[0]).toEqual({ status: "failed", error: "API down" });
  });
});
