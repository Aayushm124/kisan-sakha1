import type pg from "pg";

export const CATEGORIES = ["Grains", "Pulses", "Oilseeds", "Vegetables", "Fruits", "Spices", "Other"] as const;
export const UNITS = ["kg", "quintal", "ton", "dozen", "piece"] as const;

export type Category = (typeof CATEGORIES)[number];
export type Unit = (typeof UNITS)[number];
export type ListingStatus = "available" | "sold";

export interface Listing {
  id: string;
  sellerName: string;
  category: Category;
  commodity: string;
  variety: string;
  quantity: number;
  unit: Unit;
  price: number;
  organic: boolean;
  state: string;
  district: string;
  description: string;
  status: ListingStatus;
  isSample: boolean;
  hasPhoto: boolean;
  createdAt: string;
  updatedAt: string;
  /** Only filled for signed-in viewers. */
  phone?: string | null;
  /** True when the viewer is the seller. */
  mine?: boolean;
}

export interface ListingInput {
  sellerName: string;
  phone: string;
  category: Category;
  commodity: string;
  variety: string;
  quantity: number;
  unit: Unit;
  price: number;
  organic: boolean;
  state: string;
  district: string;
  description: string;
}

export interface ListingFilters {
  state?: string;
  district?: string;
  category?: Category;
  search?: string;
  sort: "newest" | "price_asc" | "price_desc";
  includeSold: boolean;
  limit: number;
  offset: number;
}

export interface ListingPage {
  total: number;
  items: Listing[];
}

export type ListingUpdate = Partial<Pick<ListingInput, "price" | "quantity" | "description">> & {
  status?: ListingStatus;
};

export interface ListingRepository {
  browse(filters: ListingFilters): Promise<ListingPage>;
  get(id: string): Promise<(Listing & { sellerId: string | null; phone: string | null }) | null>;
  mine(sellerId: string): Promise<Listing[]>;
  create(sellerId: string, input: ListingInput, photo: { image: Buffer; thumbnail: Buffer } | null): Promise<Listing>;
  update(sellerId: string, id: string, changes: ListingUpdate): Promise<Listing | null>;
  remove(sellerId: string, id: string): Promise<boolean>;
  image(id: string, size: "full" | "thumb"): Promise<Buffer | null>;
  countAvailable(sellerId: string): Promise<number>;
  countCreatedSince(sellerId: string, since: Date): Promise<number>;
  facets(): Promise<{ states: string[]; categories: string[] }>;
}

const COLUMNS = `id::text, seller_id::text, seller_name, phone, category, commodity, variety, quantity, unit,
                 price, organic, state, district, description, status, is_sample,
                 image IS NOT NULL AS has_photo, created_at, updated_at`;

const escapeLike = (text: string) => text.replace(/[\\%_]/g, (char) => `\\${char}`);

function toListing(row: Record<string, unknown>): Listing {
  return {
    id: row.id as string,
    sellerName: row.seller_name as string,
    category: row.category as Category,
    commodity: row.commodity as string,
    variety: row.variety as string,
    quantity: row.quantity as number,
    unit: row.unit as Unit,
    price: row.price as number,
    organic: row.organic as boolean,
    state: row.state as string,
    district: row.district as string,
    description: row.description as string,
    status: row.status as ListingStatus,
    isSample: row.is_sample as boolean,
    hasPhoto: row.has_photo as boolean,
    createdAt: (row.created_at as Date).toISOString(),
    updatedAt: (row.updated_at as Date).toISOString(),
  };
}

export function createListingRepository(pool: pg.Pool): ListingRepository {
  return {
    async browse(filters) {
      const params: unknown[] = [];
      const where: string[] = [];
      const add = (sql: string, value: unknown) => {
        params.push(value);
        where.push(sql.replace("?", `$${params.length}`));
      };
      if (!filters.includeSold) where.push("status = 'available'");
      if (filters.state) add("lower(state) = lower(?)", filters.state);
      if (filters.district) add("lower(district) = lower(?)", filters.district);
      if (filters.category) add("category = ?", filters.category);
      if (filters.search) {
        params.push(`%${escapeLike(filters.search)}%`);
        const n = params.length;
        where.push(`(commodity ILIKE $${n} OR variety ILIKE $${n} OR district ILIKE $${n} OR description ILIKE $${n})`);
      }
      // Real listings before samples, then the chosen order.
      const order = {
        newest: "created_at DESC",
        price_asc: "price ASC, created_at DESC",
        price_desc: "price DESC, created_at DESC",
      }[filters.sort];
      params.push(filters.limit, filters.offset);

      const { rows } = await pool.query(
        `SELECT ${COLUMNS}, count(*) OVER () AS total
           FROM listings
          ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
          ORDER BY is_sample, ${order}
          LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      );
      return { total: rows.length ? Number(rows[0].total) : 0, items: rows.map(toListing) };
    },

    async get(id) {
      const { rows } = await pool.query(`SELECT ${COLUMNS} FROM listings WHERE id = $1`, [id]);
      const row = rows[0];
      return row ? { ...toListing(row), sellerId: row.seller_id, phone: row.phone } : null;
    },

    async mine(sellerId) {
      const { rows } = await pool.query(
        `SELECT ${COLUMNS} FROM listings WHERE seller_id = $1 ORDER BY status, created_at DESC`,
        [sellerId],
      );
      return rows.map((row) => ({ ...toListing(row), phone: row.phone, mine: true }));
    },

    async create(sellerId, input, photo) {
      const { rows } = await pool.query(
        `INSERT INTO listings
           (seller_id, seller_name, phone, category, commodity, variety, quantity, unit, price, organic,
            state, district, description, image, thumbnail)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         RETURNING ${COLUMNS}`,
        [
          sellerId,
          input.sellerName,
          input.phone,
          input.category,
          input.commodity,
          input.variety,
          input.quantity,
          input.unit,
          input.price,
          input.organic,
          input.state,
          input.district,
          input.description,
          photo?.image ?? null,
          photo?.thumbnail ?? null,
        ],
      );
      return { ...toListing(rows[0]), phone: rows[0].phone, mine: true };
    },

    async update(sellerId, id, changes) {
      const sets: string[] = [];
      const params: unknown[] = [sellerId, id];
      const columns = { price: "price", quantity: "quantity", description: "description", status: "status" } as const;
      for (const [key, column] of Object.entries(columns)) {
        const value = changes[key as keyof ListingUpdate];
        if (value === undefined) continue;
        params.push(value);
        sets.push(`${column} = $${params.length}`);
      }
      if (!sets.length) {
        const current = await this.get(id);
        return current && current.sellerId === sellerId ? { ...current, mine: true } : null;
      }
      const { rows } = await pool.query(
        `UPDATE listings SET ${sets.join(", ")}, updated_at = now()
          WHERE seller_id = $1 AND id = $2
          RETURNING ${COLUMNS}`,
        params,
      );
      return rows[0] ? { ...toListing(rows[0]), phone: rows[0].phone, mine: true } : null;
    },

    async remove(sellerId, id) {
      const { rowCount } = await pool.query("DELETE FROM listings WHERE seller_id = $1 AND id = $2", [sellerId, id]);
      return (rowCount ?? 0) > 0;
    },

    async image(id, size) {
      const column = size === "thumb" ? "thumbnail" : "image";
      const { rows } = await pool.query<{ data: Buffer | null }>(`SELECT ${column} AS data FROM listings WHERE id = $1`, [id]);
      return rows[0]?.data ?? null;
    },

    async countAvailable(sellerId) {
      const { rows } = await pool.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM listings WHERE seller_id = $1 AND status = 'available'",
        [sellerId],
      );
      return rows[0]?.n ?? 0;
    },

    async countCreatedSince(sellerId, since) {
      const { rows } = await pool.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM listings WHERE seller_id = $1 AND created_at >= $2",
        [sellerId, since],
      );
      return rows[0]?.n ?? 0;
    },

    async facets() {
      const { rows } = await pool.query<{ kind: string; value: string }>(
        `SELECT DISTINCT 'state' AS kind, state AS value FROM listings WHERE status = 'available'
         UNION
         SELECT DISTINCT 'category', category FROM listings WHERE status = 'available'
         ORDER BY 1, 2`,
      );
      return {
        states: rows.filter((r) => r.kind === "state").map((r) => r.value),
        categories: rows.filter((r) => r.kind === "category").map((r) => r.value),
      };
    },
  };
}
