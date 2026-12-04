import type pg from "pg";

export interface PriceAlert {
  id: string;
  state: string;
  district: string | null;
  commodity: string;
  direction: "above" | "below";
  targetPrice: number;
  active: boolean;
  lastNotifiedDate: string | null;
  createdAt: string;
}

export interface NewPriceAlert {
  userId: string;
  email: string;
  state: string;
  district: string | null;
  commodity: string;
  direction: "above" | "below";
  targetPrice: number;
}

/** An alert whose condition the latest prices meet, with the mandi that met it. */
export interface TriggeredAlert extends PriceAlert {
  email: string;
  market: string;
  marketDistrict: string;
  modalPrice: number;
  priceDate: string;
}

export interface AlertRepository {
  list(userId: string): Promise<PriceAlert[]>;
  count(userId: string): Promise<number>;
  create(input: NewPriceAlert): Promise<PriceAlert>;
  setActive(userId: string, id: string, active: boolean): Promise<PriceAlert | null>;
  remove(userId: string, id: string): Promise<boolean>;
  /** Alerts to send now: condition met on the latest price date, not yet sent for that date. */
  findTriggered(maxAgeDays: number): Promise<TriggeredAlert[]>;
  markNotified(id: string, priceDate: string): Promise<void>;
}

const COLUMNS = `id::text, state, district, commodity, direction, target_price, active,
                 last_notified_date, created_at`;

function toAlert(row: Record<string, unknown>): PriceAlert {
  return {
    id: row.id as string,
    state: row.state as string,
    district: row.district as string | null,
    commodity: row.commodity as string,
    direction: row.direction as "above" | "below",
    targetPrice: row.target_price as number,
    active: row.active as boolean,
    lastNotifiedDate: row.last_notified_date as string | null,
    createdAt: (row.created_at as Date).toISOString(),
  };
}

export function createAlertRepository(pool: pg.Pool): AlertRepository {
  return {
    async list(userId) {
      const { rows } = await pool.query(
        `SELECT ${COLUMNS} FROM price_alerts WHERE user_id = $1 ORDER BY created_at DESC`,
        [userId],
      );
      return rows.map(toAlert);
    },

    async count(userId) {
      const { rows } = await pool.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM price_alerts WHERE user_id = $1",
        [userId],
      );
      return rows[0]?.n ?? 0;
    },

    async create(input) {
      const { rows } = await pool.query(
        `INSERT INTO price_alerts (user_id, email, state, district, commodity, direction, target_price)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING ${COLUMNS}`,
        [input.userId, input.email, input.state, input.district, input.commodity, input.direction, input.targetPrice],
      );
      return toAlert(rows[0]);
    },

    async setActive(userId, id, active) {
      const { rows } = await pool.query(
        `UPDATE price_alerts SET active = $3 WHERE user_id = $1 AND id = $2 RETURNING ${COLUMNS}`,
        [userId, id, active],
      );
      return rows[0] ? toAlert(rows[0]) : null;
    },

    async remove(userId, id) {
      const { rowCount } = await pool.query("DELETE FROM price_alerts WHERE user_id = $1 AND id = $2", [userId, id]);
      return (rowCount ?? 0) > 0;
    },

    async findTriggered(maxAgeDays) {
      // For each active alert: the latest price date for its crop (and district),
      // then the best mandi that day: highest price for "above", lowest for "below".
      const { rows } = await pool.query(
        `SELECT a.id::text, a.state, a.district, a.commodity, a.direction, a.target_price, a.active,
                a.last_notified_date, a.created_at, a.email,
                m.market, m.district AS market_district, m.modal_price, m.arrival_date AS price_date
           FROM price_alerts a
           CROSS JOIN LATERAL (
             SELECT max(arrival_date) AS d
               FROM mandi_prices p
              WHERE p.state = a.state AND lower(p.commodity) = lower(a.commodity)
                AND (a.district IS NULL OR lower(p.district) = lower(a.district))
           ) latest
           CROSS JOIN LATERAL (
             SELECT p.market, p.district, p.modal_price, p.arrival_date
               FROM mandi_prices p
              WHERE p.state = a.state AND lower(p.commodity) = lower(a.commodity)
                AND (a.district IS NULL OR lower(p.district) = lower(a.district))
                AND p.arrival_date = latest.d
              ORDER BY CASE WHEN a.direction = 'above' THEN -p.modal_price ELSE p.modal_price END, p.market
              LIMIT 1
           ) m
          WHERE a.active
            AND latest.d >= current_date - $1::int
            AND (a.last_notified_date IS NULL OR a.last_notified_date < m.arrival_date)
            AND ((a.direction = 'above' AND m.modal_price >= a.target_price)
              OR (a.direction = 'below' AND m.modal_price <= a.target_price))
          ORDER BY a.created_at`,
        [maxAgeDays],
      );
      return rows.map((row) => ({
        ...toAlert(row),
        email: row.email,
        market: row.market,
        marketDistrict: row.market_district,
        modalPrice: row.modal_price,
        priceDate: row.price_date,
      }));
    },

    async markNotified(id, priceDate) {
      await pool.query(
        "UPDATE price_alerts SET last_notified_date = $2, last_notified_at = now() WHERE id = $1",
        [id, priceDate],
      );
    },
  };
}
