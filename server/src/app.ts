import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { ZodError } from "zod";
import { mandiRouter } from "./mandi/routes.js";
import type { MandiRepository } from "./mandi/types.js";

export interface AppOptions {
  repo: MandiRepository;
  defaultState: string;
  corsOrigins: string[];
  /** Requests allowed per IP per minute. */
  rateLimitPerMinute?: number;
}

export function createApp({ repo, defaultState, corsOrigins, rateLimitPerMinute = 120 }: AppOptions) {
  const app = express();

  app.disable("x-powered-by");
  // Render, Railway and similar hosts sit behind one proxy; trust it for client IPs.
  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(
    cors({
      origin: corsOrigins.length ? corsOrigins : false,
      methods: ["GET"],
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
  app.use("/api", (_req, res, next) => {
    // Prices change once a day; let browsers and CDNs reuse responses briefly.
    res.set("Cache-Control", "public, max-age=300");
    next();
  });
  app.use("/api/mandi", mandiRouter(repo, defaultState));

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
    console.error(error);
    res.status(500).json({ error: "Something went wrong" });
  };
  app.use(errorHandler);

  return app;
}
