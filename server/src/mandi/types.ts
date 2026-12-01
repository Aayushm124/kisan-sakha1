export interface PriceQuery {
  state: string;
  district?: string;
  commodity?: string;
  search?: string;
  limit: number;
  offset: number;
}

export interface PriceItem {
  id: string;
  commodity: string;
  variety: string;
  grade: string;
  district: string;
  market: string;
  minPrice: number;
  maxPrice: number;
  modalPrice: number;
  /** Modal price change since this mandi's previous report, in percent. Null if no earlier report. */
  changePct: number | null;
  previousDate: string | null;
}

export interface PricePage {
  date: string | null;
  total: number;
  items: PriceItem[];
}

export interface TrendQuery {
  state: string;
  district?: string;
  commodity?: string;
  days: number;
}

export interface TrendPoint {
  date: string;
  commodity: string;
  avgModalPrice: number;
  markets: number;
}

export interface TrendResult {
  commodities: string[];
  points: TrendPoint[];
}

export interface SummaryCard {
  commodity: string;
  avgModalPrice: number;
  previousAvgModalPrice: number | null;
  changePct: number | null;
}

export interface Summary {
  latestDate: string | null;
  lastUpdatedAt: string | null;
  markets: number;
  commodities: number;
  cards: SummaryCard[];
}

export interface FilterOptions {
  states: string[];
  districts: string[];
  commodities: string[];
}

/** Everything the HTTP layer needs from the database. Faked in tests. */
export interface MandiRepository {
  listPrices(query: PriceQuery): Promise<PricePage>;
  trend(query: TrendQuery): Promise<TrendResult>;
  summary(query: { state: string; district?: string }): Promise<Summary>;
  filters(query: { state: string }): Promise<FilterOptions>;
  ping(): Promise<void>;
}
