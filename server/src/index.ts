import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { migrate } from "./db/migrate.js";
import { createPool } from "./db/pool.js";
import { createMandiRepository } from "./mandi/repository.js";

const config = loadConfig();
const pool = createPool(config);

await migrate(pool);

const app = createApp({
  repo: createMandiRepository(pool),
  defaultState: config.DEFAULT_STATE,
  corsOrigins: config.CORS_ORIGINS,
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
