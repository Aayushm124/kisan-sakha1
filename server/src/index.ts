import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { migrate } from "./db/migrate.js";
import { createPool } from "./db/pool.js";
import { createAlertRepository } from "./alerts/repository.js";
import { createListingRepository } from "./listings/repository.js";
import { createSupabaseVerifier } from "./auth/supabase.js";
import { createDiagnoser, geminiGenerateJson } from "./diagnosis/gemini.js";
import { createDiagnosisRepository } from "./diagnosis/repository.js";
import { createMandiRepository } from "./mandi/repository.js";

const config = loadConfig();
const pool = createPool(config);

await migrate(pool);

const diagnosisReady = Boolean(config.GEMINI_API_KEY && config.SUPABASE_URL && config.SUPABASE_ANON_KEY);
if (diagnosisReady) {
  console.log(
    `Disease detection on (models ${[config.GEMINI_MODEL, ...config.GEMINI_FALLBACK_MODELS].join(" → ")}, ${config.GEMINI_PROXY_URL ? `via ${new URL(config.GEMINI_PROXY_URL).host}` : "direct to Google"})`,
  );
} else {
  console.warn("Disease detection is off: set GEMINI_API_KEY, SUPABASE_URL and SUPABASE_ANON_KEY to enable it.");
}

const verifyToken =
  config.SUPABASE_URL && config.SUPABASE_ANON_KEY
    ? createSupabaseVerifier({ url: config.SUPABASE_URL, anonKey: config.SUPABASE_ANON_KEY })
    : null;

const app = createApp({
  repo: createMandiRepository(pool),
  defaultState: config.DEFAULT_STATE,
  corsOrigins: config.CORS_ORIGINS,
  diagnosis: diagnosisReady
    ? {
        repo: createDiagnosisRepository(pool),
        diagnoser: createDiagnoser({
          models: [config.GEMINI_MODEL, ...config.GEMINI_FALLBACK_MODELS.filter((m) => m !== config.GEMINI_MODEL)],
          generate: geminiGenerateJson(
            config.GEMINI_API_KEY!,
            config.GEMINI_PROXY_URL && config.GEMINI_PROXY_TOKEN
              ? { url: config.GEMINI_PROXY_URL, token: config.GEMINI_PROXY_TOKEN }
              : undefined,
          ),
        }),
        verifyToken: verifyToken!,
        dailyLimit: config.DIAGNOSIS_DAILY_LIMIT,
      }
    : null,
  alerts: verifyToken
    ? { repo: createAlertRepository(pool), verifyToken, defaultState: config.DEFAULT_STATE }
    : null,
  listings: verifyToken ? { repo: createListingRepository(pool), verifyToken } : null,
});

const server = app.listen(config.PORT, () => {
  console.log(`Kisan Sakha API listening on port ${config.PORT}`);
});

function shutdown(signal: string) {
  console.log(`${signal} received, shutting down`);
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
