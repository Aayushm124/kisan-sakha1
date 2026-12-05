import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { migrate } from "./db/migrate.js";
import { createPool } from "./db/pool.js";
import { createAlertRepository } from "./alerts/repository.js";
import { createListingRepository } from "./listings/repository.js";
import { relaySender, smtpSender } from "./alerts/email.js";
import { createWeatherCache } from "./weather/repository.js";
import { createJwtVerifier } from "./auth/middleware.js";
import { createAuthRepository } from "./auth/repository.js";
import { createTokenSigner } from "./auth/tokens.js";
import { createDiagnoser, geminiGenerateJson } from "./diagnosis/gemini.js";
import { createDiagnosisRepository } from "./diagnosis/repository.js";
import { createMandiRepository } from "./mandi/repository.js";

const config = loadConfig();
const pool = createPool(config);

await migrate(pool);

const signer = config.JWT_SECRET ? createTokenSigner(config.JWT_SECRET) : null;
const verifyToken = signer ? createJwtVerifier(signer) : null;
if (!signer) console.warn("Accounts are off: set JWT_SECRET (32+ random characters) to enable them.");

const diagnosisReady = Boolean(config.GEMINI_API_KEY && verifyToken);
if (diagnosisReady) {
  console.log(
    `Disease detection on (models ${[config.GEMINI_MODEL, ...config.GEMINI_FALLBACK_MODELS].join(" → ")}, ${config.GEMINI_PROXY_URL ? `via ${new URL(config.GEMINI_PROXY_URL).host}` : "direct to Google"})`,
  );
} else {
  console.warn("Disease detection is off: set GEMINI_API_KEY and JWT_SECRET to enable it.");
}
const relayToken = config.MAIL_RELAY_TOKEN ?? config.GEMINI_PROXY_TOKEN;
const sendEmail =
  config.MAIL_RELAY_URL && relayToken
    ? relaySender(config.MAIL_RELAY_URL, relayToken)
    : config.SMTP_URL
      ? smtpSender(config.SMTP_URL, config.MAIL_FROM)
      : null;
if (signer) {
  if (config.MAIL_RELAY_URL && relayToken) console.log(`Reset emails via ${new URL(config.MAIL_RELAY_URL).host}`);
  else if (config.MAIL_RELAY_URL) console.warn("MAIL_RELAY_URL is set but has no token: set MAIL_RELAY_TOKEN.");
  else if (config.SMTP_URL) console.log("Reset emails via SMTP (blocked on Render's free plan: set MAIL_RELAY_URL)");
  else console.warn("No mail sender: password reset emails can't be sent. Set MAIL_RELAY_URL or SMTP_URL.");
}

const weatherCache = createWeatherCache(pool);
const weatherToken = config.WEATHER_PROXY_TOKEN ?? config.GEMINI_PROXY_TOKEN;
const weatherRoute = weatherToken
  ? { proxyUrl: config.WEATHER_PROXY_URL ?? `${config.SITE_URL.replace(/\/$/, "")}/api/weather`, proxyToken: weatherToken }
  : {};
console.log(
  weatherRoute.proxyUrl
    ? `Weather: Open-Meteo, falling back to ${new URL(weatherRoute.proxyUrl).host} when refused`
    : "Weather: Open-Meteo direct only (set WEATHER_PROXY_TOKEN or GEMINI_PROXY_TOKEN for a fallback route)",
);

const app = createApp({
  repo: createMandiRepository(pool),
  defaultState: config.DEFAULT_STATE,
  corsOrigins: config.CORS_ORIGINS,
  trustProxy: config.TRUST_PROXY,
  auth: signer
    ? {
        repo: createAuthRepository(pool),
        signer,
        sendEmail,
        siteUrl: config.SITE_URL,
        secureCookies: config.NODE_ENV === "production",
      }
    : null,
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
  weather: { cache: weatherCache, route: weatherRoute },
});

// Old forecasts are useless; keep the cache table small.
setInterval(() => {
  weatherCache.prune(new Date(Date.now() - 2 * 86_400_000)).catch((error: Error) => console.warn(`[weather] prune failed: ${error.message}`));
}, 6 * 3_600_000).unref();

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
