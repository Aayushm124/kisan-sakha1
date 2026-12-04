import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import type { Listing, ListingRepository } from "../src/listings/repository.js";
import type { MandiRepository } from "../src/mandi/types.js";
import { leafPhoto } from "./helpers/fixtures.js";

const ASHA = { id: "11111111-1111-4111-8111-111111111111", email: "asha@example.in" };
const RAVI = { id: "22222222-2222-4222-8222-222222222222", email: "ravi@example.in" };
const ID = "9b2f6c1e-5a4d-4e3f-8a7b-6c5d4e3f2a1b";

const listing: Listing = {
  id: ID,
  sellerName: "Asha",
  category: "Grains",
  commodity: "Wheat",
  variety: "Lokwan",
  quantity: 20,
  unit: "quintal",
  price: 2550,
  organic: false,
  state: "Madhya Pradesh",
  district: "Indore",
  description: "",
  status: "available",
  isSample: false,
  hasPhoto: false,
  createdAt: "2026-12-04T10:00:00.000Z",
  updatedAt: "2026-12-04T10:00:00.000Z",
};

const valid = {
  sellerName: "Asha Devi",
  phone: "+91 98765 43210",
  category: "Grains",
  commodity: "Wheat",
  variety: "Lokwan",
  quantity: "20",
  unit: "quintal",
  price: "2550",
  organic: "true",
  state: "Madhya Pradesh",
  district: "Indore",
  description: "Clean, dry wheat",
};

function fakeRepo(): ListingRepository {
  return {
    browse: vi.fn().mockResolvedValue({ total: 1, items: [listing] }),
    get: vi.fn().mockResolvedValue({ ...listing, sellerId: ASHA.id, phone: "9876543210" }),
    mine: vi.fn().mockResolvedValue([listing]),
    create: vi.fn().mockResolvedValue(listing),
    update: vi.fn().mockResolvedValue({ ...listing, status: "sold" }),
    remove: vi.fn().mockResolvedValue(true),
    image: vi.fn().mockResolvedValue(Buffer.from([0xff, 0xd8, 0xff])),
    countAvailable: vi.fn().mockResolvedValue(0),
    countCreatedSince: vi.fn().mockResolvedValue(0),
    facets: vi.fn().mockResolvedValue({ states: ["Madhya Pradesh"], categories: ["Grains"] }),
  };
}

describe("/api/listings", () => {
  let repo: ListingRepository;
  let app: ReturnType<typeof createApp>;
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeEach(() => {
    repo = fakeRepo();
    app = createApp({
      repo: {} as MandiRepository,
      defaultState: "Madhya Pradesh",
      corsOrigins: [],
      listings: {
        repo,
        maxActivePerUser: 2,
        maxPerDay: 3,
        verifyToken: async (t) => (t === "asha" ? ASHA : t === "ravi" ? RAVI : null),
      },
    });
  });

  it("lets anyone browse, with filters validated", async () => {
    await request(app).get("/api/listings?category=Grains&state=all&sort=price_asc&search=wheat").expect(200);
    expect(repo.browse).toHaveBeenCalledWith({
      state: undefined,
      district: undefined,
      category: "Grains",
      search: "wheat",
      sort: "price_asc",
      includeSold: false,
      limit: 24,
      offset: 0,
    });
    await request(app).get("/api/listings?category=Gadgets").expect(400);
    await request(app).get("/api/listings?sort=random").expect(400);
  });

  it("shows the seller's phone only to signed-in visitors", async () => {
    const anonymous = await request(app).get(`/api/listings/${ID}`).expect(200);
    expect(anonymous.body).toMatchObject({ phone: null, contactRequiresLogin: true, mine: false });
    expect(anonymous.body.sellerId).toBeUndefined();

    const buyer = await request(app).get(`/api/listings/${ID}`).set(as("ravi")).expect(200);
    expect(buyer.body).toMatchObject({ phone: "9876543210", contactRequiresLogin: false, mine: false });

    const seller = await request(app).get(`/api/listings/${ID}`).set(as("asha")).expect(200);
    expect(seller.body.mine).toBe(true);

    vi.mocked(repo.get).mockResolvedValueOnce(null);
    await request(app).get(`/api/listings/${ID}`).expect(404);
    await request(app).get("/api/listings/not-a-uuid").expect(400);
  });

  it("serves photos to other origins and 404s when there is none", async () => {
    const res = await request(app).get(`/api/listings/${ID}/image?size=thumb`).expect(200);
    expect(res.headers["content-type"]).toBe("image/jpeg");
    expect(res.headers["cross-origin-resource-policy"]).toBe("cross-origin");
    vi.mocked(repo.image).mockResolvedValueOnce(null);
    await request(app).get(`/api/listings/${ID}/image`).expect(404);
  });

  it("requires login to post, and normalises and validates the form", async () => {
    await request(app).post("/api/listings").field("commodity", "Wheat").expect(401);

    const photo = await leafPhoto();
    const req = request(app).post("/api/listings").set(as("asha"));
    for (const [key, value] of Object.entries(valid)) req.field(key, value);
    await req.attach("photo", photo, "wheat.jpg").expect(201);

    const [sellerId, input, processed] = vi.mocked(repo.create).mock.calls[0]!;
    expect(sellerId).toBe(ASHA.id);
    expect(input).toMatchObject({ phone: "9876543210", quantity: 20, price: 2550, organic: true, category: "Grains" });
    expect(processed?.image.length).toBeGreaterThan(0);

    const bad = request(app).post("/api/listings").set(as("asha"));
    for (const [key, value] of Object.entries({ ...valid, phone: "12345", price: "-1", unit: "bag" })) bad.field(key, value);
    const res = await bad.expect(400);
    expect(res.body.details.map((d: { field: string }) => d.field).sort()).toEqual(["phone", "price", "unit"]);

    const notImage = request(app).post("/api/listings").set(as("asha"));
    for (const [key, value] of Object.entries(valid)) notImage.field(key, value);
    await notImage.attach("photo", Buffer.from("nope"), "x.jpg").expect(400);
  });

  it("enforces the daily and active-listing limits", async () => {
    vi.mocked(repo.countCreatedSince).mockResolvedValueOnce(3);
    const daily = request(app).post("/api/listings").set(as("asha"));
    for (const [key, value] of Object.entries(valid)) daily.field(key, value);
    expect((await daily.expect(429)).body.error).toMatch(/up to 3 listings a day/);

    vi.mocked(repo.countAvailable).mockResolvedValueOnce(2);
    const active = request(app).post("/api/listings").set(as("asha"));
    for (const [key, value] of Object.entries(valid)) active.field(key, value);
    expect((await active.expect(400)).body.error).toMatch(/up to 2 listings for sale/);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it("lets only the seller update or delete, through owner-scoped queries", async () => {
    await request(app).patch(`/api/listings/${ID}`).send({ status: "sold" }).expect(401);
    await request(app).patch(`/api/listings/${ID}`).set(as("asha")).send({ status: "sold" }).expect(200);
    expect(repo.update).toHaveBeenCalledWith(ASHA.id, ID, { status: "sold" });

    // Unknown fields (like trying to change the seller) are rejected outright.
    await request(app).patch(`/api/listings/${ID}`).set(as("asha")).send({ sellerName: "x" }).expect(400);

    vi.mocked(repo.update).mockResolvedValueOnce(null);
    await request(app).patch(`/api/listings/${ID}`).set(as("ravi")).send({ status: "sold" }).expect(404);
    vi.mocked(repo.remove).mockResolvedValueOnce(false);
    await request(app).delete(`/api/listings/${ID}`).set(as("ravi")).expect(404);
    await request(app).delete(`/api/listings/${ID}`).set(as("asha")).expect(204);

    expect((await request(app).get("/api/listings/mine").set(as("asha")).expect(200)).body.items).toHaveLength(1);
    await request(app).get("/api/listings/mine").expect(401);
  });
});
