import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { DiagnosisBusyError, DiagnosisFailedError, DiagnosisProviderError, type Diagnoser } from "../src/diagnosis/gemini.js";
import type { DiagnosisRecord, DiagnosisRepository, NewDiagnosis } from "../src/diagnosis/repository.js";
import type { MandiRepository } from "../src/mandi/types.js";
import { leafPhoto, sampleResult } from "./helpers/fixtures.js";

const ID = "4b8f2c1e-6a3d-4e5f-9a7b-1c2d3e4f5a6b";

function memoryRepo() {
  const rows: (NewDiagnosis & DiagnosisRecord)[] = [];
  const repo: DiagnosisRepository = {
    create: vi.fn(async (input: NewDiagnosis) => {
      const row = { ...input, id: ID, createdAt: new Date().toISOString() };
      rows.push(row);
      const { userId: _u, image: _i, thumbnail: _t, ...record } = row;
      return record;
    }),
    list: vi.fn(async (userId: string) => rows.filter((r) => r.userId === userId)),
    get: vi.fn(async (userId: string, id: string) => rows.find((r) => r.userId === userId && r.id === id) ?? null),
    getImage: vi.fn(async (userId: string, id: string, size: "full" | "thumb") => {
      const row = rows.find((r) => r.userId === userId && r.id === id);
      return row ? (size === "thumb" ? row.thumbnail : row.image) : null;
    }),
    remove: vi.fn(async () => true),
    countSince: vi.fn(async () => 0),
  };
  return { repo, rows };
}

describe("/api/diagnoses", () => {
  let photo: Buffer;
  let repo: DiagnosisRepository;
  let rows: ReturnType<typeof memoryRepo>["rows"];
  let diagnoser: Diagnoser;
  let app: ReturnType<typeof createApp>;

  const users: Record<string, { id: string; email: string }> = {
    "token-asha": { id: "11111111-1111-4111-8111-111111111111", email: "asha@example.in" },
    "token-ravi": { id: "22222222-2222-4222-8222-222222222222", email: "ravi@example.in" },
  };

  beforeEach(async () => {
    photo ??= await leafPhoto();
    ({ repo, rows } = memoryRepo());
    diagnoser = { models: ["gemini-test"], diagnose: vi.fn().mockResolvedValue({ result: sampleResult, model: "gemini-test" }) };
    app = createApp({
      repo: {} as MandiRepository,
      defaultState: "Madhya Pradesh",
      corsOrigins: ["https://kisan.example"],
      diagnosis: {
        repo,
        diagnoser,
        verifyToken: async (token) => users[token] ?? null,
        dailyLimit: 3,
      },
    });
  });

  const post = (token = "token-asha") =>
    request(app).post("/api/diagnoses").set("Authorization", `Bearer ${token}`);

  it("requires a signed-in user", async () => {
    await request(app).get("/api/diagnoses").expect(401);
    await request(app).get("/api/diagnoses").set("Authorization", "Bearer forged").expect(401);
    await request(app).post("/api/diagnoses").attach("photo", photo, "leaf.jpg").expect(401);
    expect(diagnoser.diagnose).not.toHaveBeenCalled();
  });

  it("diagnoses a photo, stores it for the user and returns the result", async () => {
    const response = await post()
      .field("cropHint", "Tomato")
      .field("language", "hi")
      .attach("photo", photo, "leaf.jpg")
      .expect(201);

    expect(response.body).toMatchObject({ id: ID, cropHint: "Tomato", language: "hi", result: sampleResult });
    expect(response.headers["cache-control"]).toBe("private, no-store");
    expect(diagnoser.diagnose).toHaveBeenCalledWith(
      expect.objectContaining({ cropHint: "Tomato", language: "hi", imageJpeg: expect.any(Buffer) }),
    );
    expect(rows[0]).toMatchObject({ userId: users["token-asha"]!.id, model: "gemini-test" });
    // The stored image is the cleaned 1024px copy, not the upload.
    expect(rows[0]!.image.length).toBeLessThan(photo.length);
  });

  it("validates the upload", async () => {
    expect((await post().expect(400)).body.error).toMatch(/attach a photo/);
    expect((await post().attach("photo", Buffer.from("hello"), "a.jpg").expect(400)).body.error).toMatch(/not an image/);
    await post().field("language", "fr").attach("photo", photo, "leaf.jpg").expect(400);
    const big = Buffer.alloc(11 * 1024 * 1024);
    expect((await post().attach("photo", big, "big.jpg").expect(400)).body.error).toMatch(/10 MB/);
    expect(diagnoser.diagnose).not.toHaveBeenCalled();
  });

  it("enforces the daily scan limit before calling the AI", async () => {
    vi.mocked(repo.countSince).mockResolvedValueOnce(3);
    const response = await post().attach("photo", photo, "leaf.jpg").expect(429);
    expect(response.body.error).toMatch(/all 3 scans/);
    expect(diagnoser.diagnose).not.toHaveBeenCalled();
  });

  it("explains AI failures without saving anything", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(diagnoser.diagnose).mockRejectedValueOnce(new DiagnosisBusyError("busy"));
    await post().attach("photo", photo, "leaf.jpg").expect(503, { error: "busy" });
    vi.mocked(diagnoser.diagnose).mockRejectedValueOnce(new DiagnosisFailedError("bad answer"));
    await post().attach("photo", photo, "leaf.jpg").expect(502, { error: "bad answer" });
    vi.mocked(diagnoser.diagnose).mockRejectedValueOnce(new DiagnosisProviderError("API key not valid", 400));
    await post()
      .attach("photo", photo, "leaf.jpg")
      .expect(502, { error: "The AI service returned an error (400): API key not valid" });
    expect(repo.create).not.toHaveBeenCalled();
  });

  it("lists, reads, serves images and deletes only the user's own scans", async () => {
    await post().attach("photo", photo, "leaf.jpg").expect(201);

    const mine = await request(app).get("/api/diagnoses").set("Authorization", "Bearer token-asha").expect(200);
    expect(mine.body.items).toHaveLength(1);
    const theirs = await request(app).get("/api/diagnoses").set("Authorization", "Bearer token-ravi").expect(200);
    expect(theirs.body.items).toHaveLength(0);

    await request(app).get(`/api/diagnoses/${ID}`).set("Authorization", "Bearer token-asha").expect(200);
    await request(app).get(`/api/diagnoses/${ID}`).set("Authorization", "Bearer token-ravi").expect(404);
    await request(app).get("/api/diagnoses/not-a-uuid").set("Authorization", "Bearer token-asha").expect(400);

    const image = await request(app)
      .get(`/api/diagnoses/${ID}/image?size=thumb`)
      .set("Authorization", "Bearer token-asha")
      .expect(200);
    expect(image.headers["content-type"]).toBe("image/jpeg");
    await request(app).get(`/api/diagnoses/${ID}/image`).set("Authorization", "Bearer token-ravi").expect(404);

    await request(app).delete(`/api/diagnoses/${ID}`).set("Authorization", "Bearer token-asha").expect(204);
    expect(repo.remove).toHaveBeenCalledWith(users["token-asha"]!.id, ID);
  });

  it("allows the frontend origin to send the Authorization header", async () => {
    const preflight = await request(app)
      .options("/api/diagnoses")
      .set("Origin", "https://kisan.example")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "authorization");
    expect(preflight.headers["access-control-allow-headers"]).toMatch(/Authorization/);
    expect(preflight.headers["access-control-allow-methods"]).toMatch(/POST/);
  });

  it("answers 503 when the feature is not configured", async () => {
    const off = createApp({ repo: {} as MandiRepository, defaultState: "MP", corsOrigins: [] });
    const response = await request(off).get("/api/diagnoses").expect(503);
    expect(response.body.error).toMatch(/not set up/);
  });
});
