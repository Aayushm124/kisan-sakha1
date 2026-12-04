import { randomUUID } from "node:crypto";
import cookieParser from "cookie-parser";
import express, { Router, type CookieOptions, type Request, type RequestHandler, type Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import type { SendEmail } from "../alerts/email.js";
import { hashPassword, verifyPassword } from "./passwords.js";
import { requireUser, createJwtVerifier } from "./middleware.js";
import type { AuthRepository, User } from "./repository.js";
import { ACCESS_TOKEN_SECONDS, hashToken, newOpaqueToken, type TokenSigner } from "./tokens.js";

export interface AuthDeps {
  repo: AuthRepository;
  signer: TokenSigner;
  /** Null when SMTP isn't configured: reset links are logged (outside production) instead. */
  sendEmail: SendEmail | null;
  siteUrl: string;
  /** Secure cookies need HTTPS; off for local development over http. */
  secureCookies: boolean;
  /** bcrypt cost; tests lower it for speed. */
  bcryptCost?: number;
  log?: (message: string) => void;
}

export const REFRESH_COOKIE = "ks_refresh";
/** Sent by our frontend on cookie-authenticated calls; a cross-site form can't add it. */
export const CSRF_HEADER = "x-requested-with";
const REFRESH_DAYS = 30;
const LOCK_AFTER_FAILURES = 5;
const LOCK_MINUTES = 15;
const RESET_LINK_MINUTES = 60;

const email = z.string().trim().toLowerCase().email("Enter a valid email address").max(254);
const password = z
  .string()
  .min(8, "Use at least 8 characters")
  .max(72, "Use at most 72 characters") // bcrypt ignores anything past 72 bytes
  .refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), "Use at least one letter and one number");

const registerBody = z.object({
  fullName: z.string().trim().min(2, "Enter your name").max(80),
  email,
  password,
  role: z.enum(["farmer", "consumer"]),
  phone: z
    .string()
    .trim()
    .max(20)
    .optional()
    .transform((v) => v || null),
  location: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => v || null),
});

const loginBody = z.object({ email, password: z.string().min(1, "Enter your password").max(200) });
const forgotBody = z.object({ email });
const resetBody = z.object({ token: z.string().min(20).max(200), password });

const publicUser = (user: User) => ({
  id: user.id,
  email: user.email,
  fullName: user.fullName,
  phone: user.phone,
  location: user.location,
  role: user.role,
});

const limiter = (limit: number, minutes: number, message: string) =>
  rateLimit({
    windowMs: minutes * 60_000,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: message },
  });

export function authRouter(deps: AuthDeps | null) {
  const router = Router();
  if (!deps) {
    router.use((_req, res) => {
      res.status(503).json({ error: "Accounts are not set up on this server yet." });
    });
    return router;
  }
  const log = deps.log ?? console.log;
  const cost = deps.bcryptCost;

  const cookieOptions: CookieOptions = {
    httpOnly: true,
    secure: deps.secureCookies,
    sameSite: "lax",
    path: "/",
    maxAge: REFRESH_DAYS * 86_400_000,
  };

  router.use(express.json({ limit: "10kb" }));
  router.use(cookieParser());
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  const requireCsrfHeader: RequestHandler = (req, res, next) => {
    if (!req.get(CSRF_HEADER)) {
      res.status(403).json({ error: "Missing request header." });
      return;
    }
    next();
  };

  /** Starts (or continues) a session: new refresh cookie + new access token. */
  async function issueSession(res: Response, req: Request, user: User, familyId: string = randomUUID()) {
    const refresh = newOpaqueToken();
    await deps!.repo.createSession({
      userId: user.id,
      familyId,
      tokenHash: refresh.hash,
      userAgent: req.get("user-agent"),
      expiresAt: new Date(Date.now() + REFRESH_DAYS * 86_400_000),
    });
    res.cookie(REFRESH_COOKIE, refresh.token, cookieOptions);
    const accessToken = await deps!.signer.sign({
      sub: user.id,
      email: user.email,
      name: user.fullName,
      role: user.role,
    });
    return { accessToken, expiresIn: ACCESS_TOKEN_SECONDS, user: publicUser(user) };
  }

  const clearCookie = (res: Response) => res.clearCookie(REFRESH_COOKIE, { ...cookieOptions, maxAge: undefined });

  router.post("/register", limiter(10, 60, "Too many sign-ups from this network. Try again later."), async (req, res) => {
    const body = registerBody.parse(req.body);
    const user = await deps.repo.createUser({ ...body, passwordHash: await hashPassword(body.password, cost) });
    if (!user) {
      res.status(409).json({ error: "An account with this email already exists. Log in instead." });
      return;
    }
    res.status(201).json(await issueSession(res, req, user));
  });

  router.post("/login", limiter(20, 15, "Too many login attempts. Try again in a few minutes."), async (req, res) => {
    const body = loginBody.parse(req.body);
    const user = await deps.repo.findByEmail(body.email);

    if (user?.lockedUntil && user.lockedUntil > new Date()) {
      res.status(429).json({ error: "Too many wrong passwords. This account is locked for 15 minutes." });
      return;
    }
    // Always run bcrypt, so the response time doesn't reveal whether the email exists.
    const ok = await verifyPassword(body.password, user?.passwordHash ?? null);
    if (!user || !ok) {
      if (user) await deps.repo.recordFailedLogin(user.id, LOCK_AFTER_FAILURES, LOCK_MINUTES);
      res.status(401).json({ error: "Wrong email or password." });
      return;
    }
    if (user.failedLogins) await deps.repo.clearFailedLogins(user.id);
    res.json(await issueSession(res, req, user));
  });

  router.post("/refresh", requireCsrfHeader, async (req, res) => {
    const token: string | undefined = req.cookies?.[REFRESH_COOKIE];
    if (!token) {
      res.status(401).json({ error: "Not logged in." });
      return;
    }
    const result = await deps.repo.consumeRefreshToken(hashToken(token));
    if (result.status !== "ok") {
      if (result.status === "reused") log(`refresh token reuse detected for user ${result.userId}; family revoked`);
      clearCookie(res);
      res.status(401).json({ error: "Your session has ended. Please log in again." });
      return;
    }
    const user = await deps.repo.findById(result.userId);
    if (!user) {
      clearCookie(res);
      res.status(401).json({ error: "Not logged in." });
      return;
    }
    res.json(await issueSession(res, req, user, result.familyId));
  });

  router.post("/logout", requireCsrfHeader, async (req, res) => {
    const token: string | undefined = req.cookies?.[REFRESH_COOKIE];
    if (token) await deps.repo.revokeByTokenHash(hashToken(token));
    clearCookie(res);
    res.status(204).end();
  });

  router.get("/me", requireUser(createJwtVerifier(deps.signer)), async (req, res) => {
    const user = await deps.repo.findById(req.user!.id);
    if (!user) {
      res.status(401).json({ error: "Not logged in." });
      return;
    }
    res.json({ user: publicUser(user) });
  });

  router.post(
    "/forgot-password",
    limiter(5, 60, "Too many reset requests. Try again later."),
    async (req, res) => {
      const body = forgotBody.parse(req.body);
      const user = await deps.repo.findByEmail(body.email);
      // Same answer either way, so this endpoint can't reveal who has an account.
      const answer = { message: "If an account exists for that email, a reset link is on its way." };
      if (!user) {
        res.json(answer);
        return;
      }
      if ((await deps.repo.countRecentResets(user.id, new Date(Date.now() - 3_600_000))) >= 3) {
        res.json(answer);
        return;
      }

      const link = newOpaqueToken();
      await deps.repo.createPasswordReset({
        userId: user.id,
        tokenHash: link.hash,
        expiresAt: new Date(Date.now() + RESET_LINK_MINUTES * 60_000),
      });
      const url = `${deps.siteUrl.replace(/\/$/, "")}/reset-password?token=${link.token}`;

      if (!deps.sendEmail) {
        log(
          deps.secureCookies
            ? "password reset requested but no mail sender is configured; no email sent"
            : `password reset link (SMTP not set, dev only): ${url}`,
        );
      } else {
        // Answer first and send in the background: a slow mail server must not
        // time out the request, and the reply time must not reveal whether the
        // account exists.
        void deps
          .sendEmail({
            to: user.email,
            subject: "Reset your Kisan Sakha password",
            text: [
              `Hi ${user.fullName},`,
              "",
              "Someone asked to reset the password for your Kisan Sakha account.",
              `Set a new password here (the link works once and expires in ${RESET_LINK_MINUTES} minutes):`,
              url,
              "",
              "If it wasn't you, ignore this email; your password stays the same.",
              "— Kisan Sakha",
            ].join("\n"),
            html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1f2d24;max-width:520px">
  <p>Hi ${user.fullName.replace(/[<>&"]/g, "")},</p>
  <p>Someone asked to reset the password for your Kisan Sakha account.</p>
  <p><a href="${url}" style="background:#2d6a3e;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">Set a new password</a></p>
  <p style="font-size:13px;color:#5b6b60">The link works once and expires in ${RESET_LINK_MINUTES} minutes. If it wasn't you, ignore this email; your password stays the same.</p>
</div>`,
          })
          .catch((error: Error) => log(`password reset email failed: ${error.message}`));
      }
      res.json(answer);
    },
  );

  router.post("/reset-password", limiter(10, 15, "Too many attempts. Try again in a few minutes."), async (req, res) => {
    const body = resetBody.parse(req.body);
    const userId = await deps.repo.consumePasswordReset(hashToken(body.token));
    const user = userId ? await deps.repo.findById(userId) : null;
    if (!user) {
      res.status(400).json({ error: "This reset link has expired or was already used. Request a new one." });
      return;
    }
    await deps.repo.setPassword(user.id, await hashPassword(body.password, cost));
    // Anyone who knew the old password is signed out everywhere.
    await deps.repo.revokeAllSessions(user.id);
    res.json(await issueSession(res, req, user));
  });

  return router;
}
