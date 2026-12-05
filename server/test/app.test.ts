import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import type { MandiRepository } from "../src/mandi/types.js";

function fakeRepo(): MandiRepository {
  return {
    ping: vi.fn().mockResolvedValue(undefined),
    listPrices: vi.fn().mockResolvedValue({ date: "2026-12-01", total: 0, items: [] }),
    trend: vi.fn().mockResolvedValue({ commodities: [], points: [] }),
    summary: vi.fn().mockResolvedValue({
      latestDate: null,
      lastUpdatedAt: null,
      markets: 0,
      commodities: 0,
      cards: [],
    }),
    filters: vi.fn().mockResolvedValue({ states: [], districts: [], commodities: [] }),
    bestMandis: vi.fn().mockResolvedValue({
      commodity: null,
      variety: null,
      varieties: [],
      latestDate: null,
      markets: 0,
      stateAverage: null,
      items: [],
      bestInDistrict: null,
    }),
    priceSeries: vi.fn().mockResolvedValue({ commodity: null, variety: null, varieties: [], points: [] }),
  };
}

describe("API", () => {
  let repo: MandiRepository;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    repo = fakeRepo();
    app = createApp({ repo, defaultState: "Madhya Pradesh", corsOrigins: ["https://kisan.example"] });
  });

  it("reports health from the database", async () => {
    await request(app).get("/health").expect(200, { status: "ok" });
    vi.mocked(repo.ping).mockRejectedValueOnce(new Error("down"));
    await request(app).get("/health").expect(503);
  });

  it("applies the default state and treats 'all' as no filter", async () => {
    await request(app).get("/api/mandi/prices?district=all&commodity=Wheat&limit=10").expect(200);
    expect(repo.listPrices).toHaveBeenCalledWith({
      state: "Madhya Pradesh",
      district: undefined,
      commodity: "Wheat",
      search: undefined,
      limit: 10,
      offset: 0,
    });
  });

  it("rejects out-of-range query parameters with a 400", async () => {
    const response = await request(app).get("/api/mandi/prices?limit=5000").expect(400);
    expect(response.body.error).toBe("Invalid query parameters");
    expect(response.body.details[0].field).toBe("limit");
    expect(repo.listPrices).not.toHaveBeenCalled();

    await request(app).get("/api/mandi/trend?days=365").expect(400);
  });

  it("passes trend, summary and filter queries through", async () => {
    await request(app).get("/api/mandi/trend?commodity=Gram&days=14").expect(200);
    expect(repo.trend).toHaveBeenCalledWith(
      expect.objectContaining({ state: "Madhya Pradesh", commodity: "Gram", days: 14 }),
    );
    await request(app).get("/api/mandi/summary?state=Rajasthan&district=Kota").expect(200);
    expect(repo.summary).toHaveBeenCalledWith({ state: "Rajasthan", district: "Kota" });
    await request(app).get("/api/mandi/filters").expect(200);
    expect(repo.filters).toHaveBeenCalledWith({ state: "Madhya Pradesh" });
  });

  it("allows only configured origins", async () => {
    const allowed = await request(app).get("/api/mandi/filters").set("Origin", "https://kisan.example");
    expect(allowed.headers["access-control-allow-origin"]).toBe("https://kisan.example");
    const blocked = await request(app).get("/api/mandi/filters").set("Origin", "https://evil.example");
    expect(blocked.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("hides internal errors and returns JSON 404s", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(repo.summary).mockRejectedValueOnce(new Error("connection string leaked here"));
    const response = await request(app).get("/api/mandi/summary").expect(500);
    expect(response.body).toEqual({ error: "Something went wrong" });
    await request(app).get("/nope").expect(404, { error: "Not found" });
  });

  it("rate limits each client", async () => {
    const limited = createApp({ repo, defaultState: "MP", corsOrigins: [], rateLimitPerMinute: 2 });
    await request(limited).get("/api/mandi/filters").expect(200);
    await request(limited).get("/api/mandi/filters").expect(200);
    await request(limited).get("/api/mandi/filters").expect(429);
  });

  it("requires a crop for the best-mandi ranking and passes the rest through", async () => {
    const missing = await request(app).get("/api/mandi/best").expect(400);
    expect(missing.body.details[0].field).toBe("commodity");
    await request(app).get("/api/mandi/best?commodity=Wheat&district=Indore&state=Rajasthan&variety=Sharbati").expect(200);
    expect(repo.bestMandis).toHaveBeenCalledWith({
      state: "Rajasthan",
      commodity: "Wheat",
      district: "Indore",
      days: 7,
      limit: 10,
      variety: "Sharbati",
    });
  });
});
