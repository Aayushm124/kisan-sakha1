import type pg from "pg";
import type { MandiPriceRow } from "./normalize.js";

const BATCH_SIZE = 500;

/**
 * Inserts rows, or updates prices when the same mandi/commodity/variety/grade
 * already has a row for that date. Safe to run more than once a day.
 * Returns how many rows were inserted or changed.
 */
export async function upsertPrices(client: pg.PoolClient | pg.Pool, rows: MandiPriceRow[]) {
  let affected = 0;

  for (let start = 0; start < rows.length; start += BATCH_SIZE) {
    const batch = rows.slice(start, start + BATCH_SIZE);
    const column = <K extends keyof MandiPriceRow>(key: K) => batch.map((row) => row[key]);

    const result = await client.query(
      `INSERT INTO mandi_prices
         (arrival_date, state, district, market, commodity, variety, grade,
          min_price, max_price, modal_price)
       SELECT * FROM unnest(
         $1::date[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[],
         $8::numeric[], $9::numeric[], $10::numeric[])
       ON CONFLICT ON CONSTRAINT mandi_prices_natural_key DO UPDATE SET
         min_price   = EXCLUDED.min_price,
         max_price   = EXCLUDED.max_price,
         modal_price = EXCLUDED.modal_price,
         updated_at  = now()
       WHERE (mandi_prices.min_price, mandi_prices.max_price, mandi_prices.modal_price)
         IS DISTINCT FROM (EXCLUDED.min_price, EXCLUDED.max_price, EXCLUDED.modal_price)`,
      [
        column("arrivalDate"),
        column("state"),
        column("district"),
        column("market"),
        column("commodity"),
        column("variety"),
        column("grade"),
        column("minPrice"),
        column("maxPrice"),
        column("modalPrice"),
      ],
    );
    affected += result.rowCount ?? 0;
  }

  return affected;
}
