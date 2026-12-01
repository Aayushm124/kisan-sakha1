import { describe, expect, it } from "vitest";
import { normalizeRecord, normalizeRecords, parseArrivalDate, parsePrice } from "../src/ingest/normalize.js";

const record = {
  state: "Madhya Pradesh",
  district: "Indore",
  market: "Indore ",
  commodity: "Wheat",
  variety: "Lokwan",
  grade: "FAQ",
  arrival_date: "02/12/2026",
  min_price: "2300",
  max_price: "2600",
  modal_price: "2450",
};

describe("parseArrivalDate", () => {
  it("reads dd/mm/yyyy, dd-mm-yyyy and ISO dates", () => {
    expect(parseArrivalDate("02/12/2026")).toBe("2026-12-02");
    expect(parseArrivalDate("2-1-2026")).toBe("2026-01-02");
    expect(parseArrivalDate("2026-12-02T00:00:00Z")).toBe("2026-12-02");
  });

  it("rejects impossible or malformed dates", () => {
    expect(parseArrivalDate("31/02/2026")).toBeNull();
    expect(parseArrivalDate("12/2026")).toBeNull();
    expect(parseArrivalDate(undefined)).toBeNull();
  });
});

describe("parsePrice", () => {
  it("handles commas, numbers and blanks", () => {
    expect(parsePrice("2,450")).toBe(2450);
    expect(parsePrice(2450.5)).toBe(2450.5);
    expect(parsePrice("")).toBeNull();
    expect(parsePrice("NR")).toBeNull();
    expect(parsePrice("-5")).toBeNull();
  });
});

describe("normalizeRecord", () => {
  it("maps the current-daily-price dataset fields", () => {
    const result = normalizeRecord(record);
    expect(result).toEqual({
      ok: true,
      row: {
        arrivalDate: "2026-12-02",
        state: "Madhya Pradesh",
        district: "Indore",
        market: "Indore",
        commodity: "Wheat",
        variety: "Lokwan",
        grade: "FAQ",
        minPrice: 2300,
        maxPrice: 2600,
        modalPrice: 2450,
      },
    });
  });

  it("maps the variety-wise dataset's encoded field names", () => {
    const result = normalizeRecord({
      State: "Madhya Pradesh",
      District: "Indore",
      Market: "Indore",
      Commodity: "Wheat",
      Variety: "Lokwan",
      Grade: "FAQ",
      Arrival_Date: "02/12/2026",
      Min_x0020_Price: "2300",
      Max_x0020_Price: "2600",
      Modal_x0020_Price: "2450",
    });
    expect(result.ok && result.row.modalPrice).toBe(2450);
  });

  it("falls back to the modal price when min or max is missing, and orders the range", () => {
    const onlyModal = normalizeRecord({ ...record, min_price: "", max_price: "0" });
    expect(onlyModal.ok && [onlyModal.row.minPrice, onlyModal.row.maxPrice]).toEqual([2450, 2450]);

    const swapped = normalizeRecord({ ...record, min_price: "2600", max_price: "2300" });
    expect(swapped.ok && [swapped.row.minPrice, swapped.row.maxPrice]).toEqual([2300, 2600]);
  });

  it("rejects records without a modal price or location", () => {
    expect(normalizeRecord({ ...record, modal_price: "" })).toEqual({ ok: false, reason: "missing modal_price" });
    expect(normalizeRecord({ ...record, market: " " }).ok).toBe(false);
    expect(normalizeRecord({ ...record, arrival_date: "soon" }).ok).toBe(false);
  });
});

describe("real data.gov.in response (resource 9ef84268, fetched 2026-12-02)", () => {
  // Copied verbatim from the API with filters[state.keyword]=Madhya Pradesh.
  const records = [
    { state: "Madhya Pradesh", district: "Mandla", market: "Krishi Upaj Mandi Samiti Bichhiya", commodity: "Paddy(Common)", variety: "Common", grade: "FAQ", arrival_date: "01/12/2026", min_price: 2135, max_price: 2151, modal_price: 2145 },
    { state: "Madhya Pradesh", district: "Mandsaur", market: "Sitamau APMC", commodity: "Wheat", variety: "Lokwan", grade: "FAQ", arrival_date: "01/12/2026", min_price: 2841, max_price: 2902, modal_price: 2902 },
    { state: "Madhya Pradesh", district: "Mandsaur", market: "Sitamau APMC", commodity: "Soyabean", variety: "Soyabeen", grade: "FAQ", arrival_date: "01/12/2026", min_price: 7000, max_price: 7051, modal_price: 7000 },
    { state: "Madhya Pradesh", district: "Rajgarh", market: "Sarangpur APMC", commodity: "Soyabean", variety: "Yellow", grade: "FAQ", arrival_date: "01/12/2026", min_price: 3550, max_price: 7400, modal_price: 7271 },
    { state: "Madhya Pradesh", district: "Balaghat", market: "Balaghat APMC", commodity: "Paddy(Common)", variety: "Common", grade: "FAQ", arrival_date: "01/12/2026", min_price: 1800, max_price: 2003, modal_price: 2003 },
  ];

  it("normalises every record without skipping any", () => {
    const { rows, skippedCount } = normalizeRecords(records);
    expect(skippedCount).toBe(0);
    expect(rows).toHaveLength(5);
    expect(rows[1]).toEqual({
      arrivalDate: "2026-12-01",
      state: "Madhya Pradesh",
      district: "Mandsaur",
      market: "Sitamau APMC",
      commodity: "Wheat",
      variety: "Lokwan",
      grade: "FAQ",
      minPrice: 2841,
      maxPrice: 2902,
      modalPrice: 2902,
    });
  });
});

describe("normalizeRecords", () => {
  it("drops invalid records and keeps the last duplicate", () => {
    const { rows, skippedCount, skipped } = normalizeRecords([
      record,
      { ...record, modal_price: "2500" },
      { ...record, modal_price: "" },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.modalPrice).toBe(2500);
    expect(skippedCount).toBe(2);
    expect(skipped).toEqual({ "missing modal_price": 1 });
  });
});
