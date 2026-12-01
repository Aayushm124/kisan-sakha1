import type { RawRecord } from "./normalize.js";

/**
 * "Current Daily Price of Various Commodities from Various Markets (Mandi)"
 * on data.gov.in, sourced from Agmarknet. It holds the latest day's prices,
 * so history builds up by running the ingestion job every day.
 */
export const AGMARKNET_RESOURCE_ID = "9ef84268-d588-465a-a308-a864a43d0070";
const DIRECT_URL = `https://api.data.gov.in/resource/${AGMARKNET_RESOURCE_ID}`;
/** Records asked for per request. Personal keys get this many; the public sample key is capped at 10. */
const PAGE_SIZE = 1000;
/** Safety stop so a misbehaving API can never loop forever. */
const MAX_REQUESTS = 1000;

interface ApiResponse {
  records?: RawRecord[];
  total?: number | string;
  status?: string;
  message?: string;
}

export interface FetchOptions {
  apiKey: string;
  /**
   * data.gov.in refuses servers outside India. When set, requests go through
   * this proxy (api/agmarknet.ts, a Vercel Function in Mumbai) instead.
   */
  proxy?: { url: string; token: string };
  state?: string;
  fetchImpl?: typeof fetch;
  retries?: number;
  retryDelayMs?: number;
  /** Pause between page requests, to stay polite to the API. */
  pauseMs?: number;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchPage(url: URL, options: FetchOptions): Promise<ApiResponse> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const retries = options.retries ?? 3;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const headers: Record<string, string> = options.proxy ? { "x-proxy-token": options.proxy.token } : {};
      const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(60_000) });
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

/**
 * Fetches every record for one state (or all states). Pages by the number of
 * records actually returned, so it works whether the key gets 1000 per
 * request or the sample key's 10.
 */
export async function fetchAgmarknetRecords(options: FetchOptions): Promise<RawRecord[]> {
  const all: RawRecord[] = [];

  for (let request = 0; request < MAX_REQUESTS; request++) {
    const url = new URL(options.proxy?.url ?? DIRECT_URL);
    url.searchParams.set("api-key", options.apiKey);
    url.searchParams.set("format", "json");
    url.searchParams.set("limit", String(PAGE_SIZE));
    url.searchParams.set("offset", String(all.length));
    if (options.state) url.searchParams.set("filters[state.keyword]", options.state);

    const body = await fetchPage(url, options);
    const records = body.records ?? [];
    all.push(...records);

    const total = Number(body.total);
    const done = records.length === 0 || (Number.isFinite(total) ? all.length >= total : records.length < PAGE_SIZE);
    if (done) return all;
    if (options.pauseMs) await sleep(options.pauseMs);
  }

  throw new Error(`Stopped after ${MAX_REQUESTS} requests; refusing to fetch more`);
}
