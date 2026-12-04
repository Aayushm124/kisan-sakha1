import type { RequestHandler } from "express";
import type { TokenSigner } from "./tokens.js";

export interface AuthUser {
  id: string;
  email: string | null;
  name?: string;
  role?: "farmer" | "consumer";
}

/** Resolves an access token to its user, or null if it isn't valid. */
export type VerifyToken = (accessToken: string) => Promise<AuthUser | null>;

/** Access tokens are JWTs signed by this API, so checking one needs no network call. */
export function createJwtVerifier(signer: TokenSigner): VerifyToken {
  return async (token) => {
    const claims = await signer.verify(token);
    return claims ? { id: claims.sub, email: claims.email, name: claims.name, role: claims.role } : null;
  };
}

declare module "express-serve-static-core" {
  interface Request {
    user?: AuthUser;
  }
}

const bearer = (header: string | undefined) => /^Bearer (.+)$/.exec(header ?? "")?.[1];

/** Rejects requests without a valid `Authorization: Bearer <access token>`. */
export function requireUser(verify: VerifyToken, message = "Please log in to continue."): RequestHandler {
  return async (req, res, next) => {
    const token = bearer(req.get("authorization"));
    const user = token ? await verify(token) : null;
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
    const token = bearer(req.get("authorization"));
    if (token) req.user = (await verify(token)) ?? undefined;
    next();
  };
}
