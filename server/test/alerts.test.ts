import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { checkAlerts } from "../src/alerts/check.js";
import { alertEmail, relaySender } from "../src/alerts/email.js";
import type { AlertRepository, PriceAlert, TriggeredAlert } from "../src/alerts/repository.js";
import type { MandiRepository } from "../src/mandi/types.js";

const ASHA = { id: "11111111-1111-4111-8111-111111111111", email: "asha@example.in" };
const NO_EMAIL = { id: "33333333-3333-4333-8333-333333333333", email: null };
const ALERT_ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

const alert: PriceAlert = {
  id: ALERT_ID,
  state: "Madhya Pradesh",
  district: null,
  commodity: "Soyabean",
  direction: "above",
  targetPrice: 4800,
  active: true,
  lastNotifiedDate: null,
  createdAt: "2026-12-04T10:00:00.000Z",
};

const triggered: TriggeredAlert = {
  ...alert,
  email: "asha@example.in",
  market: "Indore APMC",
  marketDistrict: "Indore",
  modalPrice: 4950,
  priceDate: "2026-12-04",
};

function fakeRepo(): AlertRepository {
  return {
    list: vi.fn().mockResolvedValue([alert]),
    count: vi.fn().mockResolvedValue(0),
    create: vi.fn().mockResolvedValue(alert),
    setActive: vi.fn().mockResolvedValue({ ...alert, active: false }),
    remove: vi.fn().mockResolvedValue(true),
    findTriggered: vi.fn().mockResolvedValue([]),
    markNotified: vi.fn().mockResolvedValue(undefined),
  };
}

describe("/api/alerts", () => {
  let repo: AlertRepository;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    repo = fakeRepo();
    app = createApp({
      repo: {} as MandiRepository,
      defaultState: "Madhya Pradesh",
      corsOrigins: ["https://kisan.example"],
      alerts: {
        repo,
        defaultState: "Madhya Pradesh",
        maxPerUser: 2,
        verifyToken: async (t) => (t === "asha" ? ASHA : t === "noemail" ? NO_EMAIL : null),
      },
    });
  });

  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  it("requires login", async () => {
    await request(app).get("/api/alerts").expect(401, { error: "Please log in to manage price alerts." });
    await request(app).post("/api/alerts").send({}).expect(401);
  });

  it("creates an alert with the user's email and the default state", async () => {
    await request(app)
      .post("/api/alerts")
      .set(as("asha"))
      .send({ commodity: "Soyabean", direction: "above", targetPrice: "4800", district: "all" })
      .expect(201);
    expect(repo.create).toHaveBeenCalledWith({
      userId: ASHA.id,
      email: ASHA.email,
      state: "Madhya Pradesh",
      district: null,
      commodity: "Soyabean",
      direction: "above",
      targetPrice: 4800,
    });
  });

  it("validates input, the per-user limit and the email address", async () => {
    const bad = await request(app)
      .post("/api/alerts")
      .set(as("asha"))
      .send({ commodity: "", direction: "sideways", targetPrice: -5 })
      .expect(400);
    expect(bad.body.details.map((d: { field: string }) => d.field).sort()).toEqual([
      "commodity",
      "direction",
      "targetPrice",
    ]);

    vi.mocked(repo.count).mockResolvedValueOnce(2);
    const full = await request(app)
      .post("/api/alerts")
      .set(as("asha"))
      .send({ commodity: "Wheat", direction: "below", targetPrice: 2000 })
      .expect(400);
    expect(full.body.error).toMatch(/up to 2 alerts/);

    await request(app)
      .post("/api/alerts")
      .set(as("noemail"))
      .send({ commodity: "Wheat", direction: "below", targetPrice: 2000 })
      .expect(400);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it("lists, pauses and deletes only the user's alerts", async () => {
    expect((await request(app).get("/api/alerts").set(as("asha")).expect(200)).body.items).toHaveLength(1);
    await request(app).patch(`/api/alerts/${ALERT_ID}`).set(as("asha")).send({ active: false }).expect(200);
    expect(repo.setActive).toHaveBeenCalledWith(ASHA.id, ALERT_ID, false);
    await request(app).patch(`/api/alerts/${ALERT_ID}`).set(as("asha")).send({ active: "no" }).expect(400);

    vi.mocked(repo.remove).mockResolvedValueOnce(false);
    await request(app).delete(`/api/alerts/${ALERT_ID}`).set(as("asha")).expect(404);
    await request(app).delete(`/api/alerts/${ALERT_ID}`).set(as("asha")).expect(204);
    await request(app).delete("/api/alerts/not-a-uuid").set(as("asha")).expect(400);
  });

  it("answers 503 when not configured", async () => {
    const off = createApp({ repo: {} as MandiRepository, defaultState: "MP", corsOrigins: [] });
    await request(off).get("/api/alerts").expect(503);
  });
});

describe("alertEmail", () => {
  it("states the crop, price, mandi, date and target, and links to the site", () => {
    const email = alertEmail({ ...triggered, market: "Indore <APMC>" }, "https://kisan.example/");
    expect(email.to).toBe("asha@example.in");
    expect(email.subject).toBe("Soyabean is ₹4,950/qtl at Indore <APMC>: above your ₹4,800 alert");
    expect(email.text).toContain("on 4 Dec 2026");
    expect(email.text).toContain("https://kisan.example/mandi-prices");
    expect(email.html).toContain("Indore &lt;APMC&gt;");
    expect(email.html).not.toContain("<APMC>");
  });
});

describe("checkAlerts", () => {
  it("emails each match once and marks it sent; one failure does not stop the rest", async () => {
    const repo = fakeRepo();
    vi.mocked(repo.findTriggered).mockResolvedValue([triggered, { ...triggered, id: "second", email: "bad@x" }]);
    const send = vi.fn(async (m: { to: string }) => {
      if (m.to === "bad@x") throw new Error("mailbox unavailable");
    });
    const result = await checkAlerts({ repo, send, siteUrl: "https://k.example", log: () => {} });
    expect(result).toEqual({ matched: 2, sent: 1, failed: 1 });
    expect(repo.markNotified).toHaveBeenCalledTimes(1);
    expect(repo.markNotified).toHaveBeenCalledWith(ALERT_ID, "2026-12-04");
  });

  it("does not mark alerts as sent when email is not configured", async () => {
    const repo = fakeRepo();
    vi.mocked(repo.findTriggered).mockResolvedValue([triggered]);
    const result = await checkAlerts({ repo, send: null, siteUrl: "https://k.example", log: () => {} });
    expect(result).toEqual({ matched: 1, sent: 0, failed: 0 });
    expect(repo.markNotified).not.toHaveBeenCalled();
  });
});

describe("config", () => {
  it("treats empty variables (unset CI secrets) as not set", async () => {
    const { loadConfig } = await import("../src/config.js");
    const config = loadConfig({ DATABASE_URL: "postgres://x", SMTP_URL: "", MAIL_FROM: "", GEMINI_MODEL: "" });
    expect(config.SMTP_URL).toBeUndefined();
    expect(config.MAIL_FROM).toBeUndefined();
    expect(config.GEMINI_MODEL).toBe("gemini-3.8-flash");
  });
});

describe("smtpSender", () => {
  it("sends from the SMTP login when MAIL_FROM is not set", async () => {
    const nodemailer = (await import("nodemailer")).default;
    const sendMail = vi.fn().mockResolvedValue({});
    const spy = vi.spyOn(nodemailer, "createTransport").mockReturnValue({ sendMail } as never);
    const { smtpSender } = await import("../src/alerts/email.js");
    await smtpSender("smtps://kisan%40gmail.com:app-pass@smtp.gmail.com:465")({ to: "a@b.in", subject: "s", text: "t", html: "h" });
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ from: "Kisan Sakha <kisan@gmail.com>", to: "a@b.in" }));
    spy.mockRestore();
  });
});

describe("relaySender", () => {
  const message = { to: "asha@example.in", subject: "Hi", text: "t", html: "<p>t</p>" };

  it("POSTs the message with the proxy token", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const send = relaySender("https://relay.example/api/send-email", "token-0123456789abcdef", (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ sent: true }), { status: 200 });
    }) as unknown as typeof fetch);
    await send(message);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://relay.example/api/send-email");
    expect((calls[0]!.init.headers as Record<string, string>)["x-proxy-token"]).toBe("token-0123456789abcdef");
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual(message);
  });

  it("throws with the relay's status when it refuses", async () => {
    const send = relaySender("https://relay.example/api/send-email", "token-0123456789abcdef", (async () =>
      new Response('{"error":"Unauthorized"}', { status: 401 })) as unknown as typeof fetch);
    await expect(send(message)).rejects.toThrow(/401.*Unauthorized/);
  });
});
