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
    ).rejects.toThrow("every state failed");
    const { rows } = await pool.query(
      "SELECT status, error FROM ingestion_runs ORDER BY id DESC LIMIT 1",
    );
    expect(rows[0]).toEqual({ status: "failed", error: "every state failed: Madhya Pradesh: API down" });
  });

  it("ranks mandis by their latest price for a crop", async () => {
    const best = await repo.bestMandis({ state: STATE, commodity: "wheat", district: "indore", days: 7, limit: 10 });
    expect(best).toMatchObject({ commodity: "Wheat", latestDate: "2026-12-01", markets: 2, stateAverage: 2600 });
    expect(best.items.map((i) => [i.market, i.modalPrice, i.date, i.changePct])).toEqual([
      ["Bhopal", 2700, "2026-12-01", 0],
      ["Indore", 2500, "2026-12-01", 0],
    ]);
    expect(best.bestInDistrict?.market).toBe("Indore");

    const limited = await repo.bestMandis({ state: STATE, commodity: "Wheat", days: 7, limit: 1 });
    expect(limited.items).toHaveLength(1);
    expect(limited.markets).toBe(2);
    expect(limited.bestInDistrict).toBeNull();

    expect((await repo.bestMandis({ state: STATE, commodity: "Saffron", days: 7, limit: 10 })).items).toEqual([]);
  });

  it("compares one variety at a time, so a premium variety does not top ordinary wheat", async () => {
    await pool.query(
      `INSERT INTO mandi_prices (arrival_date, state, district, market, commodity, variety, grade, min_price, max_price, modal_price)
       VALUES ('2026-12-01', $1, 'Vidisha', 'Sironj APMC', 'Wheat', 'Sharbati', 'FAQ', 3800, 4200, 4000)`,
      [STATE],
    );
    // Default: the most-reported variety ("Other"), so Sironj's Sharbati is left out.
    const usual = await repo.bestMandis({ state: STATE, commodity: "Wheat", days: 7, limit: 10 });
    expect(usual.variety).toBe("Other");
    expect(usual.varieties).toEqual([
      { variety: "Other", markets: 2 },
      { variety: "Sharbati", markets: 1 },
    ]);
    expect(usual.items.map((i) => i.market)).toEqual(["Bhopal", "Indore"]);

    const sharbati = await repo.bestMandis({ state: STATE, commodity: "Wheat", variety: "sharbati", days: 7, limit: 10 });
    expect(sharbati.variety).toBe("Sharbati");
    expect(sharbati.items.map((i) => [i.market, i.modalPrice])).toEqual([["Sironj APMC", 4000]]);

    const all = await repo.bestMandis({ state: STATE, commodity: "Wheat", variety: "all", days: 7, limit: 10 });
    expect(all.variety).toBe("all");
    expect(all.items[0]).toMatchObject({ market: "Sironj APMC", modalPrice: 4000 });
    expect(all.markets).toBe(3);

    const unknown = await repo.bestMandis({ state: STATE, commodity: "Wheat", variety: "Golden", days: 7, limit: 10 });
    expect(unknown).toMatchObject({ variety: null, items: [], markets: 0 });
    expect(unknown.varieties).toHaveLength(2);

    await pool.query("DELETE FROM mandi_prices WHERE market = 'Sironj APMC'");
  });

  it("builds a daily median price series for one variety", async () => {
    const rows = [
      // date, market, variety, modal
      ["2026-11-28", "A", "Lokwan", 2400], ["2026-11-28", "B", "Lokwan", 2500], ["2026-11-28", "C", "Lokwan", 9000],
      ["2026-11-29", "A", "Lokwan", 2450], ["2026-11-29", "B", "Lokwan", 2550],
      ["2026-11-30", "B", "Lokwan", 2600],
      ["2026-11-30", "D", "Sharbati", 4100],
    ];
    for (const [date, market, variety, modal] of rows) {
      await pool.query(
        `INSERT INTO mandi_prices (arrival_date, state, district, market, commodity, variety, grade, min_price, max_price, modal_price)
         VALUES ($1, 'Testland', 'Dewas', $2, 'Wheat', $3, 'FAQ', $4, $4, $4)`,
        [date, market, variety, modal],
      );
    }
    const series = await repo.priceSeries({ state: "Testland", commodity: "wheat", days: 60 });
    expect(series.commodity).toBe("Wheat");
    expect(series.variety).toBe("Lokwan");
    expect(series.varieties).toEqual([
      { variety: "Lokwan", markets: 3 },
      { variety: "Sharbati", markets: 1 },
    ]);
    // The median shrugs off market C's odd 9000.
    expect(series.points).toEqual([
      { date: "2026-11-28", price: 2500, markets: 3 },
      { date: "2026-11-29", price: 2500, markets: 2 },
      { date: "2026-11-30", price: 2600, markets: 1 },
    ]);
    const sharbati = await repo.priceSeries({ state: "Testland", commodity: "Wheat", variety: "SHARBATI", days: 60 });
    expect(sharbati.points).toEqual([{ date: "2026-11-30", price: 4100, markets: 1 }]);
    expect((await repo.priceSeries({ state: "Testland", commodity: "Wheat", district: "Ujjain", days: 60 })).points).toEqual([]);
    expect((await repo.priceSeries({ state: "Testland", commodity: "Wheat", variety: "Golden", days: 60 })).variety).toBeNull();
    // Only the window counts: 1 day back from the latest report.
    expect((await repo.priceSeries({ state: "Testland", commodity: "Wheat", days: 1 })).points.map((p) => p.date)).toEqual(["2026-11-30"]);
    await pool.query("DELETE FROM mandi_prices WHERE state = 'Testland'");
  });

  it("keeps the states that worked when one state fails, and deletes old prices", async () => {
    await pool.query(
      `INSERT INTO mandi_prices (arrival_date, state, district, market, commodity, min_price, max_price, modal_price)
       VALUES ('2020-01-01', $1, 'Old', 'Old Mandi', 'Wheat', 1, 1, 1)`,
      [STATE],
    );
    const result = await ingest({
      pool,
      states: [STATE, "Atlantis"],
      retentionDays: 365,
      log,
      fetchRecords: async (state) => (state === "Atlantis" ? Promise.reject(new Error("API down")) : fixture()),
    });
    expect(result).toMatchObject({ failedStates: 1, deleted: 1 });
    const { rows } = await pool.query("SELECT status, error FROM ingestion_runs ORDER BY id DESC LIMIT 1");
    expect(rows[0]).toEqual({ status: "succeeded", error: "partial: Atlantis: API down" });

    await expect(
      ingest({ pool, states: ["Atlantis"], log, fetchRecords: async () => Promise.reject(new Error("API down")) }),
    ).rejects.toThrow("every state failed");
  });
});
