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
  /** Supabase project the frontend signs users in with; used to check their tokens. */
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_ANON_KEY: z.string().optional(),
  DIAGNOSIS_DAILY_LIMIT: z.coerce.number().int().min(1).default(15),
  /** States to ingest. Empty means every state. */
  INGEST_STATES: csv,
});

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}
