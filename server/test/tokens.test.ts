import { describe, expect, it } from "vitest";
import { createTokenSigner, hashToken, newOpaqueToken } from "../src/auth/tokens.js";

const SECRET = "test-secret-that-is-at-least-32-characters-long";
const claims = { sub: "11111111-1111-4111-8111-111111111111", email: "a@b.in", name: "Asha", role: "farmer" as const };

describe("access tokens", () => {
  const signer = createTokenSigner(SECRET);

  it("round-trips claims", async () => {
    expect(await signer.verify(await signer.sign(claims))).toEqual(claims);
  });

  it("rejects tampered, foreign, expired and garbage tokens", async () => {
    const token = await signer.sign(claims);
    const [h, p, s] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p!, "base64url").toString()), role: "admin", sub: "x" })).toString("base64url");
    expect(await signer.verify(`${h}.${forged}.${s}`)).toBeNull();
    expect(await createTokenSigner(SECRET + "-other").verify(token)).toBeNull();
    expect(await signer.verify(await signer.sign(claims, Date.now() - 16 * 60_000))).toBeNull();
    expect(await signer.verify("not.a.jwt")).toBeNull();
    // "alg: none" tokens must never be accepted.
    const none = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${p}.`;
    expect(await signer.verify(none)).toBeNull();
  });

  it("refuses short secrets", () => {
    expect(() => createTokenSigner("short")).toThrow("32 characters");
  });
});

describe("opaque tokens", () => {
  it("are random and stored only as a hash", () => {
    const a = newOpaqueToken();
    const b = newOpaqueToken();
    expect(a.token).not.toBe(b.token);
    expect(a.token.length).toBeGreaterThanOrEqual(43);
    expect(a.hash).toBe(hashToken(a.token));
    expect(a.hash).not.toContain(a.token);
  });
});
