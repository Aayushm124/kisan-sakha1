/** The whole account flow against real Postgres (runs when TEST_DATABASE_URL is set). */
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { EmailMessage } from "../src/alerts/email.js";
import { createApp } from "../src/app.js";
import { createJwtVerifier } from "../src/auth/middleware.js";
import { createAuthRepository } from "../src/auth/repository.js";
import { createTokenSigner } from "../src/auth/tokens.js";
import { migrate } from "../src/db/migrate.js";
import { createPool } from "../src/db/pool.js";
import { createAlertRepository } from "../src/alerts/repository.js";
import type { MandiRepository } from "../src/mandi/types.js";

const url = process.env.TEST_DATABASE_URL;
const CSRF = { "X-Requested-With": "kisan-sakha" };

describe.skipIf(!url)("accounts (Postgres)", () => {
  const pool = createPool({ DATABASE_URL: url ?? "", DATABASE_SSL: false });
  const signer = createTokenSigner("integration-secret-that-is-at-least-32-chars");
  const outbox: EmailMessage[] = [];
  const logs: string[] = [];
  const app = createApp({
    repo: {} as MandiRepository,
    defaultState: "Madhya Pradesh",
    corsOrigins: [],
    auth: {
      repo: createAuthRepository(pool),
      signer,
      sendEmail: async (m) => {
        outbox.push(m);
      },
      siteUrl: "https://kisan.example",
      secureCookies: true,
      bcryptCost: 4,
      log: (m) => logs.push(m),
    },
    alerts: { repo: createAlertRepository(pool), verifyToken: createJwtVerifier(signer), defaultState: "Madhya Pradesh" },
  });

  const asha = { fullName: "Asha Devi", email: "Asha@Example.in", password: "kheti2026", role: "farmer" };
  const cookieOf = (res: request.Response) =>
    ([] as string[]).concat(res.headers["set-cookie"] ?? []).find((c) => c.startsWith("ks_refresh="));

  beforeAll(async () => {
    await migrate(pool, () => {});
    await pool.query("TRUNCATE users CASCADE");
  });
  beforeEach(() => {
    outbox.length = 0;
    logs.length = 0;
  });
  afterAll(() => pool.end());

  it("registers, normalises the email, and starts a session with a secure httpOnly cookie", async () => {
    const res = await request(app).post("/api/auth/register").send(asha).expect(201);
    expect(res.body.user).toMatchObject({ email: "asha@example.in", fullName: "Asha Devi", role: "farmer" });
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.headers["cache-control"]).toBe("no-store");
    const cookie = cookieOf(res)!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/SameSite=Lax/);

    const me = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${res.body.accessToken}`).expect(200);
    expect(me.body.user.email).toBe("asha@example.in");

    const { rows } = await pool.query("SELECT password_hash FROM users WHERE email = 'asha@example.in'");
    expect(rows[0].password_hash).toMatch(/^\$2[aby]\$04\$/);
    expect(rows[0].password_hash).not.toContain("kheti2026");
  });

  it("rejects duplicates (any case) and weak passwords", async () => {
    await request(app).post("/api/auth/register").send({ ...asha, email: "ASHA@example.in" }).expect(409);
    const weak = await request(app).post("/api/auth/register").send({ ...asha, email: "b@x.in", password: "password" }).expect(400);
    expect(weak.body.details[0].message).toMatch(/letter and one number/);
    await request(app).post("/api/auth/register").send({ ...asha, email: "c@x.in", role: "admin" }).expect(400);
  });

  it("logs in with the same message for a wrong password and an unknown email", async () => {
    const wrong = await request(app).post("/api/auth/login").send({ email: asha.email, password: "nope12345" }).expect(401);
    const unknown = await request(app).post("/api/auth/login").send({ email: "ghost@x.in", password: "nope12345" }).expect(401);
    expect(wrong.body).toEqual(unknown.body);
    const ok = await request(app).post("/api/auth/login").send({ email: "asha@EXAMPLE.in", password: asha.password }).expect(200);
    expect(ok.body.accessToken).toBeTruthy();
  });

  it("rotates refresh tokens, needs the CSRF header, and revokes the family on reuse", async () => {
    const login = await request(app).post("/api/auth/login").send({ email: asha.email, password: asha.password });
    const first = cookieOf(login)!.split(";")[0]!;

    await request(app).post("/api/auth/refresh").set("Cookie", first).expect(403); // no CSRF header

    const r1 = await request(app).post("/api/auth/refresh").set("Cookie", first).set(CSRF).expect(200);
    const second = cookieOf(r1)!.split(";")[0]!;
    expect(second).not.toBe(first);
    expect(await signer.verify(r1.body.accessToken)).toMatchObject({ email: "asha@example.in" });

    // A second tab using the old token within seconds is a race, not theft: allowed.
    await request(app).post("/api/auth/refresh").set("Cookie", first).set(CSRF).expect(200);

    // Much later, the same old token is replay (theft): pretend 31 seconds have passed.
    await pool.query("UPDATE sessions SET replaced_at = replaced_at - interval '31 seconds' WHERE replaced_at IS NOT NULL");
    // An attacker replays the old token: rejected, and the stolen family is killed...
    await request(app).post("/api/auth/refresh").set("Cookie", first).set(CSRF).expect(401);
    expect(logs.some((l) => l.includes("reuse detected"))).toBe(true);
    // ...so even the newest token in that family stops working.
    await request(app).post("/api/auth/refresh").set("Cookie", second).set(CSRF).expect(401);
  });

  it("logs out by revoking the session", async () => {
    const login = await request(app).post("/api/auth/login").send({ email: asha.email, password: asha.password });
    const cookie = cookieOf(login)!.split(";")[0]!;
    const out = await request(app).post("/api/auth/logout").set("Cookie", cookie).set(CSRF).expect(204);
    expect(cookieOf(out)).toMatch(/ks_refresh=;/);
    await request(app).post("/api/auth/refresh").set("Cookie", cookie).set(CSRF).expect(401);
  });

  it("locks the account after 5 wrong passwords", async () => {
    await request(app).post("/api/auth/register").send({ ...asha, email: "lock@x.in" }).expect(201);
    for (let i = 0; i < 5; i++) {
      await request(app).post("/api/auth/login").send({ email: "lock@x.in", password: "wrong1234" }).expect(401);
    }
    const locked = await request(app).post("/api/auth/login").send({ email: "lock@x.in", password: asha.password }).expect(429);
    expect(locked.body.error).toMatch(/locked/);
  });

  it("resets a password with a single-use emailed link and signs out other sessions", async () => {
    const before = await request(app).post("/api/auth/login").send({ email: asha.email, password: asha.password });
    const oldCookie = cookieOf(before)!.split(";")[0]!;

    const ghost = await request(app).post("/api/auth/forgot-password").send({ email: "ghost@x.in" }).expect(200);
    const real = await request(app).post("/api/auth/forgot-password").send({ email: "ASHA@example.in" }).expect(200);
    expect(real.body).toEqual(ghost.body); // no account enumeration
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.to).toBe("asha@example.in");
    const link = /https:\/\/kisan\.example\/reset-password\?token=([\w-]+)/.exec(outbox[0]!.text)!;
    expect(link).toBeTruthy();

    const { rows } = await pool.query("SELECT token_hash FROM password_resets ORDER BY created_at DESC LIMIT 1");
    expect(rows[0].token_hash).not.toBe(link[1]); // only the hash is stored

    await request(app).post("/api/auth/reset-password").send({ token: link[1], password: "short" }).expect(400);
    const reset = await request(app).post("/api/auth/reset-password").send({ token: link[1], password: "newkheti2027" }).expect(200);
    expect(reset.body.accessToken).toBeTruthy();

    await request(app).post("/api/auth/reset-password").send({ token: link[1], password: "another2028" }).expect(400);
    await request(app).post("/api/auth/refresh").set("Cookie", oldCookie).set(CSRF).expect(401);
    await request(app).post("/api/auth/login").send({ email: asha.email, password: asha.password }).expect(401);
    await request(app).post("/api/auth/login").send({ email: asha.email, password: "newkheti2027" }).expect(200);
  });

  it("answers forgot-password at once even when the mail server hangs or fails", async () => {
    const slowLogs: string[] = [];
    let reject!: (error: Error) => void;
    const hanging = createApp({
      repo: {} as MandiRepository,
      defaultState: "Madhya Pradesh",
      corsOrigins: [],
      auth: {
        repo: createAuthRepository(pool),
        signer,
        sendEmail: () => new Promise<void>((_, r) => (reject = r)),
        siteUrl: "https://kisan.example",
        secureCookies: true,
        bcryptCost: 4,
        log: (m) => slowLogs.push(m),
      },
    });
    await pool.query("DELETE FROM password_resets");
    const started = Date.now();
    const res = await request(hanging).post("/api/auth/forgot-password").send({ email: asha.email }).expect(200);
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(res.body.message).toMatch(/reset link/);

    reject(new Error("Connection timeout"));
    await new Promise((resolve) => setImmediate(resolve));
    expect(slowLogs).toContain("password reset email failed: Connection timeout");
  });

  it("protects other features with the same access token", async () => {
    const login = await request(app).post("/api/auth/login").send({ email: asha.email, password: "newkheti2027" });
    await request(app).get("/api/alerts").expect(401);
    await request(app).get("/api/alerts").set("Authorization", `Bearer ${login.body.accessToken}`).expect(200);
    await request(app).get("/api/alerts").set("Authorization", "Bearer forged.token.value").expect(401);
  });
});
