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

export interface BestMandiQuery {
  state: string;
  commodity: string;
  /** The farmer's own district, to compare against the best price in the state. */
  district?: string;
  /** Only mandis that reported within this many days of the latest report count. */
  days: number;
  limit: number;
  /**
   * A variety to compare like for like. Omitted: the most-reported variety.
   * "all": every variety, averaged per mandi.
   */
  variety?: string;
}

export interface VarietyOption {
  variety: string;
  /** Mandis that reported this variety in the window. */
  markets: number;
}

export interface BestMandiItem {
  market: string;
  district: string;
  /** Date of this mandi's latest report for the crop. */
  date: string;
  /** Average modal price across varieties that day, ₹/quintal. */
  modalPrice: number;
  minPrice: number;
  maxPrice: number;
  /** Change since this mandi's previous report, in percent. */
  changePct: number | null;
}

export interface BestMandiResult {
  commodity: string | null;
  /** The variety ranked, or "all" when varieties are averaged. */
  variety: string | null;
  /** Varieties reported in the window, most-reported first. */
  varieties: VarietyOption[];
  latestDate: string | null;
  /** How many mandis reported the crop in the window. */
  markets: number;
  stateAverage: number | null;
  items: BestMandiItem[];
  /** Best mandi in the farmer's district, if a district was given and it reported. */
  bestInDistrict: BestMandiItem | null;
}

/** Everything the HTTP layer needs from the database. Faked in tests. */
export interface SeriesQuery {
  state: string;
  district?: string;
  commodity: string;
  /** A variety, "all", or omitted for the most-reported variety. */
  variety?: string;
  days: number;
}

export interface PriceSeries {
  commodity: string | null;
  variety: string | null;
  varieties: { variety: string; markets: number }[];
  /** One price per day: the median of each reporting mandi's modal price. */
  points: { date: string; price: number; markets: number }[];
}

export interface MandiRepository {
  listPrices(query: PriceQuery): Promise<PricePage>;
  trend(query: TrendQuery): Promise<TrendResult>;
  summary(query: { state: string; district?: string }): Promise<Summary>;
  filters(query: { state: string }): Promise<FilterOptions>;
  bestMandis(query: BestMandiQuery): Promise<BestMandiResult>;
  priceSeries(query: SeriesQuery): Promise<PriceSeries>;
  ping(): Promise<void>;
}
