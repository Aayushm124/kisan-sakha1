/**
 * Turns raw records from data.gov.in into clean rows for the mandi_prices table.
 *
 * Two Agmarknet datasets on data.gov.in use different field names for the same
 * data ("min_price" vs "Min_x0020_Price", "arrival_date" vs "Arrival_Date"),
 * so field lookup is case-insensitive and ignores the "_x0020_" space encoding.
 */

export interface MandiPriceRow {
  arrivalDate: string; // YYYY-MM-DD
  state: string;
  district: string;
  market: string;
  commodity: string;
  variety: string;
  grade: string;
  minPrice: number;
  maxPrice: number;
  modalPrice: number;
}

export type RawRecord = Record<string, unknown>;

export type NormalizeResult =
  | { ok: true; row: MandiPriceRow }
  | { ok: false; reason: string };

function fieldKey(name: string) {
  return name.toLowerCase().replace(/_x0020_/g, "_").replace(/[^a-z]/g, "");
}

function pick(record: RawRecord, name: string): unknown {
  const wanted = fieldKey(name);
  for (const [key, value] of Object.entries(record)) {
    if (fieldKey(key) === wanted) return value;
  }
  return undefined;
}

/** Collapses whitespace so "Indore  " and "Indore" are stored as one mandi. */
export function cleanText(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).replace(/\s+/g, " ").trim();
}

/** Accepts "02/12/2026", "02-12-2026" or "2026-12-02" and returns "2026-12-02". */
export function parseArrivalDate(value: unknown): string | null {
  const text = cleanText(value);
  let year: number, month: number, day: number;

  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);
  const ymd = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  if (dmy) {
    [day, month, year] = [Number(dmy[1]), Number(dmy[2]), Number(dmy[3])];
  } else if (ymd) {
    [year, month, day] = [Number(ymd[1]), Number(ymd[2]), Number(ymd[3])];
  } else {
    return null;
  }

  const date = new Date(Date.UTC(year, month - 1, day));
  const valid =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return valid ? date.toISOString().slice(0, 10) : null;
}

/** Parses "2,450", "2450.00" or 2450. Returns null for blanks and non-numbers. */
export function parsePrice(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : null;
  const text = cleanText(value).replace(/,/g, "");
  if (text === "" || text.toUpperCase() === "NR" || text.toUpperCase() === "NA") return null;
  const price = Number(text);
  return Number.isFinite(price) && price >= 0 ? price : null;
}

export function normalizeRecord(record: RawRecord): NormalizeResult {
  const arrivalDate = parseArrivalDate(pick(record, "arrival_date"));
  if (!arrivalDate) return { ok: false, reason: "invalid arrival_date" };

  const state = cleanText(pick(record, "state"));
  const district = cleanText(pick(record, "district"));
  const market = cleanText(pick(record, "market"));
  const commodity = cleanText(pick(record, "commodity"));
  if (!state || !district || !market || !commodity) {
    return { ok: false, reason: "missing state, district, market or commodity" };
  }

  let minPrice = parsePrice(pick(record, "min_price"));
  let maxPrice = parsePrice(pick(record, "max_price"));
  const modalPrice = parsePrice(pick(record, "modal_price"));
  if (modalPrice === null || modalPrice === 0) {
    return { ok: false, reason: "missing modal_price" };
  }
  // A few mandis report only the modal price; fall back to it for the range.
  minPrice = minPrice || modalPrice;
  maxPrice = maxPrice || modalPrice;
  if (minPrice > maxPrice) [minPrice, maxPrice] = [maxPrice, minPrice];

  return {
    ok: true,
    row: {
      arrivalDate,
      state,
      district,
      market,
      commodity,
      variety: cleanText(pick(record, "variety")),
      grade: cleanText(pick(record, "grade")),
      minPrice,
      maxPrice,
      modalPrice,
    },
  };
}

/** Normalises a batch and drops duplicates of the same natural key (last one wins). */
export function normalizeRecords(records: RawRecord[]) {
  const rows = new Map<string, MandiPriceRow>();
  const skipped: Record<string, number> = {};

  for (const record of records) {
    const result = normalizeRecord(record);
    if (!result.ok) {
      skipped[result.reason] = (skipped[result.reason] ?? 0) + 1;
      continue;
    }
    const r = result.row;
    const key = [r.arrivalDate, r.state, r.district, r.market, r.commodity, r.variety, r.grade].join("|");
    rows.set(key, r);
  }

  const skippedCount = records.length - rows.size;
  return { rows: [...rows.values()], skipped, skippedCount };
}
