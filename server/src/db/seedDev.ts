/**
 * LOCAL DEVELOPMENT ONLY: fills an empty database with 21 days of made-up
 * prices so the UI can be worked on without a data.gov.in key.
 * Refuses to run when NODE_ENV=production or when real data already exists.
 */
import { loadConfig } from "../config.js";
import type { MandiPriceRow } from "../ingest/normalize.js";
import { upsertPrices } from "../ingest/store.js";
import { migrate } from "./migrate.js";
import { createPool } from "./pool.js";

const config = loadConfig();
if (config.NODE_ENV === "production") {
  console.error("seed:dev must not run in production");
  process.exit(1);
}

const STATE = config.DEFAULT_STATE;
const MARKETS: [string, string][] = [
  ["Indore", "Indore"],
  ["Bhopal", "Bhopal"],
  ["Ujjain", "Ujjain"],
  ["Dewas", "Dewas"],
  ["Jabalpur", "Jabalpur"],
  ["Gwalior", "Lashkar"],
];
const CROPS: [string, string, number][] = [
  ["Wheat", "Lokwan", 2450],
  ["Soyabean", "Yellow", 4300],
  ["Gram", "Desi", 5600],
  ["Maize", "Hybrid", 2100],
  ["Mustard", "Black", 5400],
];

// Deterministic pseudo-random numbers so every run produces the same data.
let seed = 42;
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

const rows: MandiPriceRow[] = [];
const today = new Date();
for (let dayAgo = 20; dayAgo >= 0; dayAgo--) {
  const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - dayAgo));
  const arrivalDate = date.toISOString().slice(0, 10);
  for (const [district, market] of MARKETS) {
    for (const [commodity, variety, base] of CROPS) {
      if (random() < 0.15) continue; // not every mandi reports every crop every day
      const drift = 1 + (20 - dayAgo) * 0.002 * (commodity === "Gram" ? -1 : 1);
      const modal = Math.round(base * drift * (0.97 + random() * 0.06));
      rows.push({
        arrivalDate,
        state: STATE,
        district,
        market,
        commodity,
        variety,
        grade: "FAQ",
        minPrice: Math.round(modal * 0.93),
        maxPrice: Math.round(modal * 1.05),
        modalPrice: modal,
      });
    }
  }
}

const pool = createPool(config);
try {
  await migrate(pool);
  const { rows: existing } = await pool.query("SELECT 1 FROM mandi_prices LIMIT 1");
  if (existing.length) {
    console.error("mandi_prices already has data; seed:dev only fills an empty database");
    process.exitCode = 1;
  } else {
    await upsertPrices(pool, rows);
    await pool.query(
      `INSERT INTO ingestion_runs (status, finished_at, records_fetched, records_upserted)
       VALUES ('succeeded', now(), $1, $1)`,
      [rows.length],
    );
    console.log(`seeded ${rows.length} sample rows for ${STATE}`);
  }
} finally {
  await pool.end();
}
