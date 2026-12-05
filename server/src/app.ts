import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { ZodError } from "zod";
import { alertRouter, type AlertDeps } from "./alerts/routes.js";
import { authRouter, type AuthDeps } from "./auth/routes.js";
import { diagnosisRouter, type DiagnosisDeps } from "./diagnosis/routes.js";
import { listingRouter, type ListingDeps } from "./listings/routes.js";
import { mandiRouter } from "./mandi/routes.js";
import { weatherRouter, type WeatherDeps } from "./weather/routes.js";
import type { MandiRepository } from "./mandi/types.js";

export interface AppOptions {
  repo: MandiRepository;
  defaultState: string;
  corsOrigins: string[];
  /** Requests allowed per IP per minute. */
  rateLimitPerMinute?: number;
  /** Null when the AI key or Supabase settings are missing; the endpoints then answer 503. */
  diagnosis?: DiagnosisDeps | null;
  /** Null when Supabase settings are missing; the endpoints then answer 503. */
  alerts?: AlertDeps | null;
  /** Null when Supabase settings are missing; the endpoints then answer 503. */
  listings?: ListingDeps | null;
  /** Null when JWT_SECRET is missing; the endpoints then answer 503. */
  auth?: AuthDeps | null;
  /** Null to switch the weather endpoints off (they then answer 503). */
  weather?: WeatherDeps | null;
  /** Proxy hops in front of the app (Vercel rewrite + Render = 2). */
  trustProxy?: number;
}

export function createApp({
  repo,
  defaultState,
  corsOrigins,
  rateLimitPerMinute = 120,
  diagnosis = null,
  alerts = null,
  listings = null,
  auth = null,
  weather = null,
  trustProxy = 1,
}: AppOptions) {
  const app = express();

  app.disable("x-powered-by");
  // The frontend reaches the API through Vercel's /backend rewrite and Render's proxy;
  // trusting those hops gives rate limits the visitor's IP instead of Vercel's.
  app.set("trust proxy", trustProxy);
  app.use(helmet());
  app.use(
    cors({
      origin: corsOrigins.length ? corsOrigins : false,
      methods: ["GET", "POST", "PATCH", "DELETE"],
      allowedHeaders: ["Authorization", "Content-Type", "X-Requested-With"],
      credentials: true,
      maxAge: 86_400,
    }),
  );

  app.get("/health", async (_req, res) => {
    try {
      await repo.ping();
      res.json({ status: "ok" });
    } catch {
      res.status(503).json({ status: "unavailable" });
    }
  });

  app.use(
    "/api",
    rateLimit({
      windowMs: 60_000,
      limit: rateLimitPerMinute,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      message: { error: "Too many requests, please slow down." },
    }),
  );
  app.use("/api/mandi", (_req, res, next) => {
    // Prices change once a day; let browsers and CDNs reuse responses briefly.
    res.set("Cache-Control", "public, max-age=300");
    next();
  });
  app.use("/api/mandi", mandiRouter(repo, defaultState));
  app.use(
    "/api/diagnoses",
    // AI calls are the expensive part: a tighter per-IP limit on top of the per-user daily cap.
    rateLimit({
      windowMs: 60_000,
      limit: 10,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      skip: (req) => req.method !== "POST",
      message: { error: "Too many scans at once. Please wait a minute." },
    }),
    diagnosisRouter(diagnosis),
  );
  app.use("/api/auth", authRouter(auth));
  if (weather) {
    app.use("/api/weather", weatherRouter(weather));
  } else {
    app.use("/api/weather", (_req, res) => {
      res.status(503).json({ error: "Weather isn't set up on this server." });
    });
  }
  app.use("/api/alerts", alertRouter(alerts));
  app.use(
    "/api/listings",
    rateLimit({
      windowMs: 60_000,
      limit: 20,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      skip: (req) => req.method === "GET",
      message: { error: "Too many changes at once. Please wait a minute." },
    }),
    listingRouter(listings),
  );

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof ZodError) {
      res.status(400).json({
        error: "Invalid query parameters",
        details: error.issues.map((issue) => ({ field: issue.path.join("."), message: issue.message })),
      });
      return;
    }
    console.error(`[api] unhandled error on ${_req.method} ${_req.path}:`, error);
    res.status(500).json({ error: "Something went wrong" });
  };
  app.use(errorHandler);

  return app;
}
