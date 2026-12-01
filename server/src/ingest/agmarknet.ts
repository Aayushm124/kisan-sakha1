import type { RawRecord } from "./normalize.js";

/**
 * "Current Daily Price of Various Commodities from Various Markets (Mandi)"
 * on data.gov.in, sourced from Agmarknet. It holds the latest day's prices,
 * so history builds up by running the ingestion job every day.
 */
export const AGMARKNET_RESOURCE_ID = "9ef84268-d588-465a-a308-a864a43d0070";
const BASE_URL = "https://api.data.gov.in/resource";
const PAGE_SIZE = 1000;
const MAX_PAGES = 200;

interface ApiResponse {
  records?: RawRecord[];
  total?: number | string;
  status?: string;
  message?: string;
}

export interface FetchOptions {
  apiKey: string;
  state?: string;
  fetchImpl?: typeof fetch;
  retries?: number;
  retryDelayMs?: number;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchPage(url: URL, options: FetchOptions): Promise<ApiResponse> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const retries = options.retries ?? 3;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(30_000) });
      if (response.status >= 500 || response.status === 429) {
        throw new Error(`data.gov.in responded ${response.status}`);
      }
      if (!response.ok) {
        // 4xx other than 429 (bad key, bad filter) will not fix itself on retry.
        const body = await response.text();
        throw Object.assign(new Error(`data.gov.in responded ${response.status}: ${body.slice(0, 200)}`), {
          fatal: true,
        });
      }
      return (await response.json()) as ApiResponse;
    } catch (error) {
      lastError = error;
      if ((error as { fatal?: boolean }).fatal || attempt === retries) break;
      await sleep((options.retryDelayMs ?? 2000) * 2 ** attempt);
    }
  }
  throw lastError;
}

/** Fetches every record for one state (or all states), following pagination. */
export async function fetchAgmarknetRecords(options: FetchOptions): Promise<RawRecord[]> {
  const all: RawRecord[] = [];

  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL(`${BASE_URL}/${AGMARKNET_RESOURCE_ID}`);
    url.searchParams.set("api-key", options.apiKey);
    url.searchParams.set("format", "json");
    url.searchParams.set("limit", String(PAGE_SIZE));
    url.searchParams.set("offset", String(page * PAGE_SIZE));
    if (options.state) url.searchParams.set("filters[state.keyword]", options.state);

    const body = await fetchPage(url, options);
    const records = body.records ?? [];
    all.push(...records);

    const total = Number(body.total);
    const done = records.length < PAGE_SIZE || (Number.isFinite(total) && all.length >= total);
    if (done) return all;
  }

  throw new Error(`Stopped after ${MAX_PAGES} pages; refusing to fetch more`);
}
