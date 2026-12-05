import { z } from "zod";

const csv = z
  .string()
  .optional()
  .transform((value) =>
    (value ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
  );

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DATABASE_SSL: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  /** Comma-separated list of origins allowed to call the API from a browser. */
  CORS_ORIGINS: csv,
  /** State shown when a request does not name one. */
  DEFAULT_STATE: z.string().default("Madhya Pradesh"),
  /** data.gov.in API key, only needed by the ingestion job. */
  DATA_GOV_API_KEY: z.string().optional(),
  /** Optional proxy in India for data.gov.in (see api/agmarknet.ts). Needs both values. */
  AGMARKNET_PROXY_URL: z.string().url().optional(),
  AGMARKNET_PROXY_TOKEN: z.string().min(16).optional(),
  /** Google AI Studio key for crop disease detection. Without it the feature is off. */
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default("gemini-3.8-flash"),
  /** Tried in order when the main model is busy, out of free quota or missing. */
  GEMINI_FALLBACK_MODELS: z
    .string()
    .default("gemini-3.6-flash")
    .transform((value) => value.split(",").map((item) => item.trim()).filter(Boolean)),
  /**
   * Optional proxy for Gemini calls (api/gemini.ts on Vercel, Mumbai).
   * Gemini rejects some server regions, including Render Singapore.
   */
  GEMINI_PROXY_URL: z.string().url().optional(),
  GEMINI_PROXY_TOKEN: z.string().min(16).optional(),
  /** Signs access tokens. Accounts, alerts, scans and selling are off without it. */
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters").optional(),
  /** Proxy hops in front of the app: Vercel's /backend rewrite + Render's router. */
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(2),
  DIAGNOSIS_DAILY_LIMIT: z.coerce.number().int().min(1).default(15),
  /** Price-alert emails, sent by the ingestion job. Any SMTP server works. */
  SMTP_URL: z.string().optional(),
  /** Defaults to the SMTP login address, which Gmail requires anyway. */
  MAIL_FROM: z.string().optional(),
  /**
   * The api/send-email Vercel function. When set, the API sends mail through it
   * instead of SMTP_URL, because Render's free plan blocks SMTP ports.
   */
  MAIL_RELAY_URL: z.string().url().optional(),
  /** Token for MAIL_RELAY_URL; falls back to GEMINI_PROXY_TOKEN (same Vercel project). */
  MAIL_RELAY_TOKEN: z.string().min(16).optional(),
  SITE_URL: z.string().url().default("https://kisan-sakha1.vercel.app"),
  /**
   * The api/weather Vercel function, used when Open-Meteo rate-limits Render's
   * shared IP. Defaults to SITE_URL/api/weather. Token falls back to GEMINI_PROXY_TOKEN.
   */
  WEATHER_PROXY_URL: z.string().url().optional(),
  WEATHER_PROXY_TOKEN: z.string().min(16).optional(),
  /** States to ingest. Empty means every state. */
  INGEST_STATES: csv,
  /** Prices older than this are deleted after each import, to stay inside a free database. */
  RETENTION_DAYS: z.coerce.number().int().min(30).default(180),
});

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // CI passes unset secrets as empty strings; treat those as "not set" so defaults apply.
  const present = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ""));
  const parsed = envSchema.safeParse(present);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}
