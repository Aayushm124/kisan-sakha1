import type pg from "pg";
import type {
  PriceSeries,
  SeriesQuery,
  BestMandiItem,
  BestMandiQuery,
  BestMandiResult,
  FilterOptions,
  MandiRepository,
  PricePage,
  PriceQuery,
  Summary,
  TrendQuery,
  TrendResult,
} from "./types.js";

/** How many commodities the chart and stat cards show when none is chosen. */
const TOP_COMMODITIES = 4;
/** Window for the stat cards: this week vs the week before. */
const SUMMARY_DAYS = 7;
/** Dropdowns list places and crops seen in this many recent days. */
const FILTER_DAYS = 30;

const escapeLike = (text: string) => text.replace(/[\\%_]/g, (char) => `\\${char}`);

const pctChange = (current: number, previous: number | null) =>
  previous ? Math.round(((current - previous) / previous) * 1000) / 10 : null;

/**
 * Optional filters shared by every query. $1 is always the state; the rest are
 * appended in order, so callers pass `params` straight to pool.query.
 */
function scope(state: string, district?: string, commodity?: string, alias = "") {
  const col = (name: string) => (alias ? `${alias}.${name}` : name);
  const params: unknown[] = [state];
  const where = [`${col("state")} = $1`];
  if (district) {
    params.push(district);
    where.push(`lower(${col("district")}) = lower($${params.length})`);
  }
  if (commodity) {
    params.push(commodity);
    where.push(`lower(${col("commodity")}) = lower($${params.length})`);
  }
  return { params, where };
}

export function createMandiRepository(pool: pg.Pool): MandiRepository {
  async function latestDate(state: string, district?: string, commodity?: string) {
    const { params, where } = scope(state, district, commodity);
    const { rows } = await pool.query<{ date: string | null }>(
      `SELECT max(arrival_date) AS date FROM mandi_prices WHERE ${where.join(" AND ")}`,
      params,
    );
    return rows[0]?.date ?? null;
  }

  /** The most-reported commodities in a window, used when no commodity is chosen. */
  async function topCommodities(state: string, district: string | undefined, from: string, to: string) {
    const { params, where } = scope(state, district);
    params.push(from, to);
    const { rows } = await pool.query<{ commodity: string }>(
      `SELECT commodity FROM mandi_prices
        WHERE ${where.join(" AND ")}
          AND arrival_date BETWEEN $${params.length - 1} AND $${params.length}
        GROUP BY commodity
        ORDER BY count(*) DESC, commodity
        LIMIT ${TOP_COMMODITIES}`,
      params,
    );
    return rows.map((row) => row.commodity);
  }

  return {
    async ping() {
      await pool.query("SELECT 1");
    },

    async listPrices(query: PriceQuery): Promise<PricePage> {
      const date = await latestDate(query.state, query.district, query.commodity);
      if (!date) return { date: null, total: 0, items: [] };

      const { params, where } = scope(query.state, query.district, query.commodity, "p");
      params.push(date);
      where.push(`p.arrival_date = $${params.length}`);
      if (query.search) {
        params.push(`%${escapeLike(query.search)}%`);
        const n = params.length;
        where.push(`(p.market ILIKE $${n} OR p.commodity ILIKE $${n} OR p.district ILIKE $${n})`);
      }
      params.push(query.limit, query.offset);

      const { rows } = await pool.query(
        `SELECT p.id::text, p.commodity, p.variety, p.grade, p.district, p.market,
                p.min_price, p.max_price, p.modal_price,
                prev.modal_price  AS previous_modal_price,
                prev.arrival_date AS previous_date,
                count(*) OVER ()  AS total
           FROM mandi_prices p
           LEFT JOIN LATERAL (
             SELECT q.modal_price, q.arrival_date
               FROM mandi_prices q
              WHERE q.state = p.state AND q.district = p.district AND q.market = p.market
                AND q.commodity = p.commodity AND q.variety = p.variety AND q.grade = p.grade
                AND q.arrival_date < p.arrival_date
              ORDER BY q.arrival_date DESC
              LIMIT 1
           ) prev ON true
          WHERE ${where.join(" AND ")}
          ORDER BY p.commodity, p.district, p.market, p.variety
          LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      );

      return {
        date,
        total: rows.length ? Number(rows[0].total) : 0,
        items: rows.map((row) => ({
          id: row.id,
          commodity: row.commodity,
          variety: row.variety,
          grade: row.grade,
          district: row.district,
          market: row.market,
          minPrice: row.min_price,
          maxPrice: row.max_price,
          modalPrice: row.modal_price,
          changePct: pctChange(row.modal_price, row.previous_modal_price),
          previousDate: row.previous_date,
        })),
      };
    },

    async trend(query: TrendQuery): Promise<TrendResult> {
      const end = await latestDate(query.state, query.district, query.commodity);
      if (!end) return { commodities: [], points: [] };
      const { rows: startRows } = await pool.query<{ start: string }>(
        "SELECT ($1::date - $2::int + 1)::date::text AS start",
        [end, query.days],
      );
      const start = startRows[0]!.start;

      const commodities = query.commodity
        ? [query.commodity]
        : await topCommodities(query.state, query.district, start, end);
      if (!commodities.length) return { commodities: [], points: [] };

      const { params, where } = scope(query.state, query.district);
      params.push(start, end, commodities.map((c) => c.toLowerCase()));
      const n = params.length;
      const { rows } = await pool.query(
        `SELECT arrival_date AS date, commodity,
                round(avg(modal_price))::int AS avg_modal_price,
                count(DISTINCT market)::int  AS markets
           FROM mandi_prices
          WHERE ${where.join(" AND ")}
            AND arrival_date BETWEEN $${n - 2} AND $${n - 1}
            AND lower(commodity) = ANY($${n}::text[])
          GROUP BY arrival_date, commodity
          ORDER BY arrival_date, commodity`,
        params,
      );

      return {
        // Report names as stored, even if the request used different casing.
        commodities: [...new Set(rows.map((row) => row.commodity as string))],
        points: rows.map((row) => ({
          date: row.date,
          commodity: row.commodity,
          avgModalPrice: row.avg_modal_price,
          markets: row.markets,
        })),
      };
    },

    async summary({ state, district }): Promise<Summary> {
      const end = await latestDate(state, district);
      const { rows: runRows } = await pool.query<{ finished_at: Date | null }>(
        `SELECT max(finished_at) AS finished_at FROM ingestion_runs WHERE status = 'succeeded'`,
      );
      const lastUpdatedAt = runRows[0]?.finished_at?.toISOString() ?? null;
      if (!end) return { latestDate: null, lastUpdatedAt, markets: 0, commodities: 0, cards: [] };

      const { params, where } = scope(state, district);
      params.push(end);
      const n = params.length;
      const { rows: countRows } = await pool.query(
        `SELECT count(DISTINCT market)::int AS markets, count(DISTINCT commodity)::int AS commodities
           FROM mandi_prices WHERE ${where.join(" AND ")} AND arrival_date = $${n}`,
        params,
      );

      const weekStart = await pool.query<{ d: string }>(
        "SELECT ($1::date - $2::int + 1)::date::text AS d",
        [end, SUMMARY_DAYS],
      );
      const start = weekStart.rows[0]!.d;
      const commodities = await topCommodities(state, district, start, end);

      const cardParams = [...scope(state, district).params, end, SUMMARY_DAYS, commodities];
      const m = cardParams.length;
      const { rows: cardRows } = await pool.query(
        `SELECT commodity,
                round(avg(modal_price) FILTER (
                  WHERE arrival_date >  $${m - 2}::date - $${m - 1}::int))::int     AS current_avg,
                round(avg(modal_price) FILTER (
                  WHERE arrival_date <= $${m - 2}::date - $${m - 1}::int))::int     AS previous_avg
           FROM mandi_prices
          WHERE ${scope(state, district).where.join(" AND ")}
            AND arrival_date >  $${m - 2}::date - 2 * $${m - 1}::int
            AND arrival_date <= $${m - 2}::date
            AND commodity = ANY($${m}::text[])
          GROUP BY commodity`,
        cardParams,
      );
      const byCommodity = new Map(cardRows.map((row) => [row.commodity as string, row]));

      return {
        latestDate: end,
        lastUpdatedAt,
        markets: countRows[0]?.markets ?? 0,
        commodities: countRows[0]?.commodities ?? 0,
        cards: commodities.flatMap((commodity) => {
          const row = byCommodity.get(commodity);
          if (!row || row.current_avg === null) return [];
          return [
            {
              commodity,
              avgModalPrice: row.current_avg,
              previousAvgModalPrice: row.previous_avg,
              changePct: pctChange(row.current_avg, row.previous_avg),
            },
          ];
        }),
      };
    },

    async filters({ state }): Promise<FilterOptions> {
      const [states, rest] = await Promise.all([
        pool.query<{ state: string }>("SELECT DISTINCT state FROM mandi_prices ORDER BY state"),
        pool.query<{ kind: string; value: string }>(
          `WITH recent AS (
             SELECT district, commodity FROM mandi_prices
              WHERE state = $1
                AND arrival_date > (SELECT max(arrival_date) FROM mandi_prices WHERE state = $1) - $2::int
           )
           SELECT DISTINCT 'district' AS kind, district AS value FROM recent
           UNION
           SELECT DISTINCT 'commodity', commodity FROM recent
           ORDER BY 1, 2`,
          [state, FILTER_DAYS],
        ),
      ]);
      return {
        states: states.rows.map((row) => row.state),
        districts: rest.rows.filter((row) => row.kind === "district").map((row) => row.value),
        commodities: rest.rows.filter((row) => row.kind === "commodity").map((row) => row.value),
      };
    },

    async priceSeries(query: SeriesQuery): Promise<PriceSeries> {
      const empty: PriceSeries = { commodity: null, variety: null, varieties: [], points: [] };
      const latest = await latestDate(query.state, query.district, query.commodity);
      if (!latest) return empty;

      const { params, where } = scope(query.state, query.district, query.commodity);
      params.push(latest, query.days);
      const window = `${where.join(" AND ")} AND arrival_date > $${params.length - 1}::date - $${params.length}::int`;

      // Like the best-mandi ranking: one variety at a time, so a costly variety
      // reporting on some days doesn't look like a price jump.
      const { rows: varietyRows } = await pool.query<{ variety: string; markets: number; commodity: string }>(
        `SELECT variety, min(commodity) AS commodity, count(DISTINCT (market, district))::int AS markets
           FROM mandi_prices WHERE ${window}
          GROUP BY variety ORDER BY markets DESC, variety`,
        params,
      );
      const varieties = varietyRows.map((row) => ({ variety: row.variety, markets: row.markets }));
      const commodity = varietyRows[0]?.commodity ?? query.commodity;
      const requested = query.variety?.trim();
      const variety =
        requested?.toLowerCase() === "all"
          ? "all"
          : (varieties.find((v) => v.variety.toLowerCase() === requested?.toLowerCase())?.variety ??
            (requested ? null : (varieties[0]?.variety ?? null)));
      if (variety === null) return { ...empty, commodity, varieties };

      params.push(variety === "all" ? null : variety);
      const { rows } = await pool.query(
        `WITH per_market AS (
           SELECT arrival_date, market, district, avg(modal_price) AS modal
             FROM mandi_prices
            WHERE ${window} AND ($${params.length}::text IS NULL OR variety = $${params.length})
            GROUP BY arrival_date, market, district
         )
         SELECT arrival_date::text AS date,
                round(percentile_cont(0.5) WITHIN GROUP (ORDER BY modal))::int AS price,
                count(*)::int AS markets
           FROM per_market
          GROUP BY arrival_date
          ORDER BY arrival_date`,
        params,
      );
      return {
        commodity,
        variety,
        varieties,
        points: rows.map((row) => ({ date: row.date, price: row.price, markets: row.markets })),
      };
    },

    async bestMandis(query: BestMandiQuery): Promise<BestMandiResult> {
      const empty: BestMandiResult = {
        commodity: null,
        variety: null,
        varieties: [],
        latestDate: null,
        markets: 0,
        stateAverage: null,
        items: [],
        bestInDistrict: null,
      };
      const latest = await latestDate(query.state, undefined, query.commodity);
      if (!latest) return empty;

      // Varieties of one crop can differ a lot in price (Sharbati vs ordinary wheat),
      // so rank one variety at a time unless the caller asks for all of them.
      const { rows: varietyRows } = await pool.query<{ variety: string; markets: number }>(
        `SELECT variety, count(DISTINCT (market, district))::int AS markets
           FROM mandi_prices
          WHERE state = $1 AND lower(commodity) = lower($2)
            AND arrival_date > $3::date - $4::int
          GROUP BY variety
          ORDER BY markets DESC, variety`,
        [query.state, query.commodity, latest, query.days],
      );
      const varieties = varietyRows.map((row) => ({ variety: row.variety, markets: row.markets }));
      const requested = query.variety?.trim();
      const variety =
        requested?.toLowerCase() === "all"
          ? "all"
          : (varieties.find((v) => v.variety.toLowerCase() === requested?.toLowerCase())?.variety ??
            (requested ? null : (varieties[0]?.variety ?? null)));
      if (variety === null) return { ...empty, commodity: query.commodity, latestDate: latest, varieties };

      // One row per mandi per day (averaging varieties if "all"), then each mandi's
      // latest day in the window and the day before it for the change column.
      const { rows } = await pool.query(
        `WITH daily AS (
           SELECT market, district, commodity, arrival_date,
                  avg(modal_price) AS modal, min(min_price) AS low, max(max_price) AS high
             FROM mandi_prices
            WHERE state = $1 AND lower(commodity) = lower($2)
              AND arrival_date > $3::date - $4::int - 7
              AND ($5::text IS NULL OR variety = $5)
            GROUP BY market, district, commodity, arrival_date
         ), ordered AS (
           SELECT *,
                  row_number() OVER w AS rn,
                  lead(modal) OVER w  AS previous_modal
             FROM daily
           WINDOW w AS (PARTITION BY market, district ORDER BY arrival_date DESC)
         )
         SELECT market, district, commodity, arrival_date AS date,
                round(modal)::int AS modal, round(low)::int AS low, round(high)::int AS high,
                round(previous_modal)::int AS previous_modal
           FROM ordered
          WHERE rn = 1 AND arrival_date > $3::date - $4::int
          ORDER BY modal DESC, market`,
        [query.state, query.commodity, latest, query.days, variety === "all" ? null : variety],
      );
      if (!rows.length) return { ...empty, commodity: query.commodity, latestDate: latest, variety, varieties };

      const items: BestMandiItem[] = rows.map((row) => ({
        market: row.market,
        district: row.district,
        date: row.date,
        modalPrice: row.modal,
        minPrice: row.low,
        maxPrice: row.high,
        changePct: pctChange(row.modal, row.previous_modal),
      }));
      const district = query.district?.toLowerCase();
      const stateAverage = Math.round(items.reduce((sum, item) => sum + item.modalPrice, 0) / items.length);

      return {
        commodity: rows[0].commodity,
        variety,
        varieties,
        latestDate: latest,
        markets: items.length,
        stateAverage,
        items: items.slice(0, query.limit),
        bestInDistrict: district ? (items.find((item) => item.district.toLowerCase() === district) ?? null) : null,
      };
    },
  };
}
