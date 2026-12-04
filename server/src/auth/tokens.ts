import { createHash, randomBytes } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";

export interface AccessClaims {
  sub: string;
  email: string;
  name: string;
  role: "farmer" | "consumer";
}

const ISSUER = "kisan-sakha-api";
const AUDIENCE = "kisan-sakha-web";
export const ACCESS_TOKEN_SECONDS = 15 * 60;

export function createTokenSigner(secret: string) {
  if (secret.length < 32) throw new Error("JWT_SECRET must be at least 32 characters");
  const key = new TextEncoder().encode(secret);

  return {
    async sign(claims: AccessClaims, now = Date.now()) {
      return new SignJWT({ email: claims.email, name: claims.name, role: claims.role })
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(claims.sub)
        .setIssuer(ISSUER)
        .setAudience(AUDIENCE)
        .setIssuedAt(Math.floor(now / 1000))
        .setExpirationTime(Math.floor(now / 1000) + ACCESS_TOKEN_SECONDS)
        .sign(key);
    },

    /** Returns the claims, or null for any invalid, expired or tampered token. */
    async verify(token: string): Promise<AccessClaims | null> {
      try {
        const { payload } = await jwtVerify(token, key, { issuer: ISSUER, audience: AUDIENCE, algorithms: ["HS256"] });
        if (!payload.sub || typeof payload.email !== "string") return null;
        return {
          sub: payload.sub,
          email: payload.email,
          name: String(payload.name ?? ""),
          role: payload.role === "farmer" ? "farmer" : "consumer",
        };
      } catch {
        return null;
      }
    },
  };
}

export type TokenSigner = ReturnType<typeof createTokenSigner>;

/** A random, URL-safe secret (refresh tokens, reset links) and the hash we store. */
export function newOpaqueToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
