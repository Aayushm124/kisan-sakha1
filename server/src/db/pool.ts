import pg from "pg";
import type { Config } from "../config.js";

// Return DATE columns as plain "YYYY-MM-DD" strings instead of JS Dates,
// so no timezone shift can move a mandi's arrival date by a day.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);
// NUMERIC comes back as a string by default; prices fit safely in a double.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (value) => Number(value));

/**
 * TLS is configured with the `ssl` option below, so drop sslmode/channel_binding
 * from the URL: pg warns that it will change how it reads "sslmode=require".
 */
function withoutSslParams(url: string) {
  try {
    const parsed = new URL(url);
    for (const key of ["sslmode", "channel_binding", "uselibpqcompat"]) parsed.searchParams.delete(key);
    return parsed.toString();
  } catch {
    return url;
  }
}

export function createPool(config: Pick<Config, "DATABASE_URL" | "DATABASE_SSL">) {
  return new pg.Pool({
    connectionString: config.DATABASE_SSL ? withoutSslParams(config.DATABASE_URL) : config.DATABASE_URL,
    ssl: config.DATABASE_SSL ? { rejectUnauthorized: false } : undefined,
    max: 10,
  });
}
