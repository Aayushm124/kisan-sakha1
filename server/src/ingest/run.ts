import { fileURLToPath } from "node:url";
import type pg from "pg";
import { loadConfig } from "../config.js";
import { createPool } from "../db/pool.js";
import { fetchAgmarknetRecords } from "./agmarknet.js";
import { normalizeRecords, type RawRecord } from "./normalize.js";
import { upsertPrices } from "./store.js";
import { checkAlerts } from "../alerts/check.js";
import { smtpSender } from "../alerts/email.js";
import { createAlertRepository } from "../alerts/repository.js";

export interface IngestOptions {
  pool: pg.Pool;
  fetchRecords: (state?: string) => Promise<RawRecord[]>;
  states: string[];
  /** Delete prices older than this many days after a successful import. */
  retentionDays?: number;
  log?: (message: string) => void;
}

/**
 * Fetches today's prices for each configured state, normalises them and
 * upserts them in one transaction. Every run is recorded in ingestion_runs.
 */
export async function ingest({ pool, fetchRecords, states, retentionDays, log = console.log }: IngestOptions) {
  const {
    rows: [run],
  } = await pool.query<{ id: string }>("INSERT INTO ingestion_runs DEFAULT VALUES RETURNING id");
  const runId = run!.id;

  try {
    const raw: RawRecord[] = [];
    const failures: string[] = [];
    const targets = states.length ? states : [undefined];
    // One state failing (API hiccup, odd data) should not throw away the others.
    for (const state of targets) {
      try {
        const records = await fetchRecords(state);
        log(`fetched ${records.length} records for ${state ?? "all states"}`);
        raw.push(...records);
      } catch (error) {
        const message = `${state ?? "all states"}: ${(error as Error).message}`;
        log(`failed to fetch ${message}`);
        failures.push(message);
      }
    }
    if (failures.length === targets.length) {
      throw new Error(`every state failed: ${failures.join("; ")}`);
    }

    const { rows, skipped, skippedCount } = normalizeRecords(raw);
    if (skippedCount) log(`skipped ${skippedCount} records: ${JSON.stringify(skipped)}`);

    const client = await pool.connect();
    let upserted = 0;
    try {
      await client.query("BEGIN");
      upserted = await upsertPrices(client, rows);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    let deleted = 0;
    if (retentionDays) {
      const result = await pool.query(
        "DELETE FROM mandi_prices WHERE arrival_date < current_date - $1::int",
        [retentionDays],
      );
      deleted = result.rowCount ?? 0;
      if (deleted) log(`deleted ${deleted} rows older than ${retentionDays} days`);
    }

    await pool.query(
      `UPDATE ingestion_runs
          SET status = 'succeeded', finished_at = now(),
              records_fetched = $2, records_upserted = $3, records_skipped = $4, error = $5
        WHERE id = $1`,
      [runId, raw.length, upserted, skippedCount, failures.length ? `partial: ${failures.join("; ")}`.slice(0, 1000) : null],
    );
    log(`upserted ${upserted} rows (${rows.length} valid, ${skippedCount} skipped)`);
    return { fetched: raw.length, valid: rows.length, upserted, skipped: skippedCount, deleted, failedStates: failures.length };
  } catch (error) {
    await pool.query(
      `UPDATE ingestion_runs SET status = 'failed', finished_at = now(), error = $2 WHERE id = $1`,
      [runId, (error as Error).message.slice(0, 1000)],
    );
    throw error;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const config = loadConfig();
  if (!config.DATA_GOV_API_KEY) {
    console.error("DATA_GOV_API_KEY is required to ingest. Get one free at https://data.gov.in");
    process.exit(1);
  }
  const apiKey = config.DATA_GOV_API_KEY;
  const proxy =
    config.AGMARKNET_PROXY_URL && config.AGMARKNET_PROXY_TOKEN
      ? { url: config.AGMARKNET_PROXY_URL, token: config.AGMARKNET_PROXY_TOKEN }
      : undefined;
  console.log(proxy ? `fetching via proxy ${new URL(proxy.url).host}` : "fetching from data.gov.in directly");
  const pool = createPool(config);
  ingest({
    pool,
    states: config.INGEST_STATES,
    retentionDays: config.RETENTION_DAYS,
    fetchRecords: (state) => fetchAgmarknetRecords({ apiKey, state, proxy, pauseMs: 200 }),
  })
    .then(() =>
      // Alerts run after a successful import only; an email problem is logged, not fatal.
      checkAlerts({
        repo: createAlertRepository(pool),
        send: config.SMTP_URL ? smtpSender(config.SMTP_URL, config.MAIL_FROM) : null,
        siteUrl: config.SITE_URL,
      }).catch((error) => console.error("price alert check failed:", error)),
    )
    .catch((error) => {
      console.error("ingestion failed:", error);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
