import { createHash } from "node:crypto";
import type { RequestHandler } from "express";

export interface AuthUser {
  id: string;
  email: string | null;
}

export type VerifyToken = (accessToken: string) => Promise<AuthUser | null>;

const CACHE_MS = 5 * 60 * 1000;
const CACHE_MAX = 1000;

/**
 * Checks a Supabase access token by asking Supabase Auth who it belongs to.
 * This works whatever signing keys the project uses, and needs only the
 * public anon key. Answers are cached briefly so each request does not
 * cost a round trip.
 */
export function createSupabaseVerifier(options: {
  url: string;
  anonKey: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
}): VerifyToken {
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;
  const endpoint = `${options.url.replace(/\/$/, "")}/auth/v1/user`;
  const cache = new Map<string, { user: AuthUser | null; expires: number }>();

  return async (accessToken) => {
    const key = createHash("sha256").update(accessToken).digest("hex");
    const hit = cache.get(key);
    if (hit && hit.expires > now()) return hit.user;

    const response = await fetchImpl(endpoint, {
      headers: { apikey: options.anonKey, authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status >= 500) throw new Error(`Supabase Auth responded ${response.status}`);

    let user: AuthUser | null = null;
    if (response.ok) {
      const body = (await response.json()) as { id?: string; email?: string };
      if (body.id) user = { id: body.id, email: body.email ?? null };
    }

    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
    cache.set(key, { user, expires: now() + CACHE_MS });
    return user;
  };
}

declare module "express-serve-static-core" {
  interface Request {
    user?: AuthUser;
  }
}

/** Rejects requests without a valid `Authorization: Bearer <supabase access token>`. */
export function requireUser(verify: VerifyToken, message = "Please log in to continue."): RequestHandler {
  return async (req, res, next) => {
    const match = /^Bearer (.+)$/.exec(req.get("authorization") ?? "");
    const user = match ? await verify(match[1]!) : null;
    if (!user) {
      res.status(401).json({ error: message });
      return;
    }
    req.user = user;
    next();
  };
}

/** Sets req.user when a valid token is sent, but lets anonymous requests through. */
export function optionalUser(verify: VerifyToken): RequestHandler {
  return async (req, _res, next) => {
    const match = /^Bearer (.+)$/.exec(req.get("authorization") ?? "");
    if (match) {
      try {
        req.user = (await verify(match[1]!)) ?? undefined;
      } catch {
        // Supabase unreachable: treat the visitor as signed out rather than failing a public page.
      }
    }
    next();
  };
}
