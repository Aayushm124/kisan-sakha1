/** Runs against real Postgres when TEST_DATABASE_URL is set. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAlertRepository } from "../src/alerts/repository.js";
import { migrate } from "../src/db/migrate.js";
import { createPool } from "../src/db/pool.js";

const url = process.env.TEST_DATABASE_URL;
const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const STATE = "Testland";

describe.skipIf(!url)("Postgres alert repository", () => {
  const pool = createPool({ DATABASE_URL: url ?? "", DATABASE_SSL: false });
  const repo = createAlertRepository(pool);

  beforeAll(async () => {
    await migrate(pool, () => {});
    await pool.query("DELETE FROM price_alerts");
    await pool.query("DELETE FROM mandi_prices WHERE state = $1", [STATE]);
    // Yesterday and today; Soyabean is highest at Indore and lowest at Dewas today.
    await pool.query(
      `INSERT INTO mandi_prices (arrival_date, state, district, market, commodity, min_price, max_price, modal_price)
       VALUES (current_date - 1, $1, 'Indore', 'Indore APMC', 'Soyabean', 4000, 4600, 4500),
              (current_date,     $1, 'Indore', 'Indore APMC', 'Soyabean', 4700, 5000, 4950),
              (current_date,     $1, 'Dewas',  'Dewas APMC',  'Soyabean', 4100, 4300, 4200),
              (current_date - 30, $1, 'Ujjain', 'Ujjain APMC', 'Gram', 5000, 5000, 5000)`,
      [STATE],
    );
  });
  afterAll(() => pool.end());

  const base = { userId: USER, email: "asha@example.in", state: STATE, district: null };

  it("finds alerts whose condition today's prices meet, once per price date", async () => {
    const above = await repo.create({ ...base, commodity: "soyabean", direction: "above", targetPrice: 4900 });
    const below = await repo.create({ ...base, commodity: "Soyabean", direction: "below", targetPrice: 4250 });
    await repo.create({ ...base, commodity: "Soyabean", direction: "above", targetPrice: 6000 }); // not met
    await repo.create({ ...base, district: "Dewas", commodity: "Soyabean", direction: "above", targetPrice: 4900 }); // not met in Dewas
    await repo.create({ ...base, commodity: "Gram", direction: "above", targetPrice: 100 }); // data too old
    const paused = await repo.create({ ...base, commodity: "Soyabean", direction: "above", targetPrice: 100 });
    await repo.setActive(USER, paused.id, false);

    const hits = await repo.findTriggered(3);
    expect(hits.map((h) => [h.id, h.market, h.modalPrice])).toEqual([
      [above.id, "Indore APMC", 4950],
      [below.id, "Dewas APMC", 4200],
    ]);
    expect(hits[0]!.email).toBe("asha@example.in");

    await repo.markNotified(above.id, hits[0]!.priceDate);
    expect((await repo.findTriggered(3)).map((h) => h.id)).toEqual([below.id]);
  });

  it("keeps alerts private to their owner", async () => {
    const mine = await repo.list(USER);
    expect(mine.length).toBeGreaterThan(0);
    expect(await repo.list(OTHER)).toEqual([]);
    expect(await repo.count(USER)).toBe(mine.length);
    expect(await repo.setActive(OTHER, mine[0]!.id, false)).toBeNull();
    expect(await repo.remove(OTHER, mine[0]!.id)).toBe(false);
    expect(await repo.remove(USER, mine[0]!.id)).toBe(true);
  });
});
