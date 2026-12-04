/** Runs against real Postgres when TEST_DATABASE_URL is set. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../src/db/migrate.js";
import { createPool } from "../src/db/pool.js";
import { createListingRepository, type ListingInput } from "../src/listings/repository.js";

const url = process.env.TEST_DATABASE_URL;
const ASHA = "11111111-1111-4111-8111-111111111111";
const RAVI = "22222222-2222-4222-8222-222222222222";

const input = (overrides: Partial<ListingInput> = {}): ListingInput => ({
  sellerName: "Asha",
  phone: "9876543210",
  category: "Grains",
  commodity: "Wheat",
  variety: "Lokwan",
  quantity: 20,
  unit: "quintal",
  price: 2600,
  organic: false,
  state: "Madhya Pradesh",
  district: "Indore",
  description: "Clean wheat, 50% off",
  ...overrides,
});

describe.skipIf(!url)("Postgres listing repository", () => {
  const pool = createPool({ DATABASE_URL: url ?? "", DATABASE_SSL: false });
  const repo = createListingRepository(pool);

  beforeAll(async () => {
    await pool.query("DROP TABLE IF EXISTS listings");
    await pool.query("DELETE FROM schema_migrations WHERE name = '004_listings.sql'").catch(() => {});
    await migrate(pool, () => {});
  });
  afterAll(() => pool.end());

  it("starts with six labelled sample listings that have no seller or phone", async () => {
    const { total, items } = await repo.browse({ sort: "newest", includeSold: false, limit: 48, offset: 0 });
    expect(total).toBe(6);
    expect(items.every((i) => i.isSample && i.sellerName === "Sample listing")).toBe(true);
    const sample = await repo.get(items[0]!.id);
    expect(sample).toMatchObject({ sellerId: null, phone: null });
  });

  it("creates, lists real listings before samples, filters and sorts", async () => {
    const photo = { image: Buffer.from([1, 2, 3]), thumbnail: Buffer.from([4]) };
    const wheat = await repo.create(ASHA, input(), photo);
    const onion = await repo.create(RAVI, input({ category: "Vegetables", commodity: "Onion", variety: "Red", unit: "kg", price: 20, state: "Maharashtra", district: "Nashik", description: "" }), null);

    expect(wheat).toMatchObject({ hasPhoto: true, mine: true, phone: "9876543210", isSample: false });
    expect(await repo.image(wheat.id, "thumb")).toEqual(Buffer.from([4]));
    expect(await repo.image(onion.id, "full")).toBeNull();

    const all = await repo.browse({ sort: "newest", includeSold: false, limit: 48, offset: 0 });
    expect(all.items.slice(0, 2).map((i) => i.id)).toEqual([onion.id, wheat.id]);
    expect(all.items.slice(2).every((i) => i.isSample)).toBe(true);

    const cheap = await repo.browse({ category: "Grains", sort: "price_asc", includeSold: false, limit: 48, offset: 0 });
    expect(cheap.items[0]!.id).toBe(wheat.id); // real first, even though samples may be cheaper
    expect((await repo.browse({ state: "maharashtra", sort: "newest", includeSold: false, limit: 48, offset: 0 })).items.map((i) => i.commodity)).toEqual(["Onion", "Onion", "Banana"]);
    expect((await repo.browse({ search: "50%", sort: "newest", includeSold: false, limit: 48, offset: 0 })).items.map((i) => i.id)).toEqual([wheat.id]);

    const facets = await repo.facets();
    expect(facets.states).toContain("Karnataka");
    expect(facets.categories).toContain("Vegetables");
  });

  it("lets only the seller update, mark sold or delete", async () => {
    const [mine] = await repo.mine(ASHA);
    expect(mine).toBeDefined();
    expect(await repo.update(RAVI, mine!.id, { status: "sold" })).toBeNull();
    const sold = await repo.update(ASHA, mine!.id, { status: "sold", price: 2700 });
    expect(sold).toMatchObject({ status: "sold", price: 2700 });

    const visible = await repo.browse({ sort: "newest", includeSold: false, limit: 48, offset: 0 });
    expect(visible.items.find((i) => i.id === mine!.id)).toBeUndefined();
    const withSold = await repo.browse({ sort: "newest", includeSold: true, limit: 48, offset: 0 });
    expect(withSold.items.find((i) => i.id === mine!.id)?.status).toBe("sold");

    expect(await repo.countAvailable(ASHA)).toBe(0);
    expect(await repo.countCreatedSince(ASHA, new Date(Date.now() - 60_000))).toBe(1);
    expect(await repo.remove(RAVI, mine!.id)).toBe(false);
    expect(await repo.remove(ASHA, mine!.id)).toBe(true);
    expect(await repo.get(mine!.id)).toBeNull();
  });

  it("refuses a real listing without a seller", async () => {
    await expect(
      pool.query(
        `INSERT INTO listings (seller_name, category, commodity, quantity, unit, price, state, district)
         VALUES ('x', 'Grains', 'Wheat', 1, 'kg', 1, 'MP', 'Indore')`,
      ),
    ).rejects.toThrow(/check/i);
  });
});
