/** Runs against real Postgres when TEST_DATABASE_URL is set (see repository.int.test.ts). */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../src/db/migrate.js";
import { createPool } from "../src/db/pool.js";
import { createDiagnosisRepository } from "../src/diagnosis/repository.js";
import { sampleResult } from "./helpers/fixtures.js";

const url = process.env.TEST_DATABASE_URL;
const ASHA = "11111111-1111-4111-8111-111111111111";
const RAVI = "22222222-2222-4222-8222-222222222222";

describe.skipIf(!url)("Postgres diagnosis repository", () => {
  const pool = createPool({ DATABASE_URL: url ?? "", DATABASE_SSL: false });
  const repo = createDiagnosisRepository(pool);

  beforeAll(async () => {
    await migrate(pool, () => {});
    await pool.query("DELETE FROM diagnoses");
  });
  afterAll(() => pool.end());

  it("stores, lists, reads and deletes scans per user", async () => {
    const base = { cropHint: null, language: "en" as const, model: "m", result: sampleResult };
    const first = await repo.create({ ...base, userId: ASHA, image: Buffer.from([1, 2, 3]), thumbnail: Buffer.from([9]) });
    const second = await repo.create({ ...base, userId: ASHA, cropHint: "Wheat", image: Buffer.from([4]), thumbnail: Buffer.from([8]) });
    await repo.create({ ...base, userId: RAVI, image: Buffer.from([5]), thumbnail: Buffer.from([7]) });

    expect(first.result).toEqual(sampleResult);
    expect((await repo.list(ASHA, 10)).map((r) => r.id)).toEqual([second.id, first.id]);
    expect(await repo.list(ASHA, 1)).toHaveLength(1);

    expect(await repo.get(RAVI, first.id)).toBeNull();
    expect(await repo.getImage(ASHA, first.id, "full")).toEqual(Buffer.from([1, 2, 3]));
    expect(await repo.getImage(ASHA, first.id, "thumb")).toEqual(Buffer.from([9]));
    expect(await repo.getImage(RAVI, first.id, "full")).toBeNull();

    expect(await repo.countSince(ASHA, new Date(Date.now() - 60_000))).toBe(2);
    expect(await repo.countSince(ASHA, new Date(Date.now() + 60_000))).toBe(0);

    expect(await repo.remove(RAVI, first.id)).toBe(false);
    expect(await repo.remove(ASHA, first.id)).toBe(true);
    expect(await repo.get(ASHA, first.id)).toBeNull();
  });
});
