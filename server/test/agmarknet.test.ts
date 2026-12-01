import { describe, expect, it, vi } from "vitest";
import { fetchAgmarknetRecords } from "../src/ingest/agmarknet.js";

const record = (i: number) => ({ state: "Madhya Pradesh", market: `M${i}` });

/** Fake data.gov.in that holds `total` records and returns at most `cap` per request. */
function fakeApi(total: number, cap: number, failFirst = 0) {
  let calls = 0;
  const fetchImpl = vi.fn(async (input: string | URL | Request, _init?: RequestInit) => {
    calls++;
    if (calls <= failFirst) return new Response("busy", { status: 503 });
    const url = new URL(String(input));
    const offset = Number(url.searchParams.get("offset"));
    const limit = Math.min(Number(url.searchParams.get("limit")), cap);
    const records = Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, k) => record(offset + k));
    return Response.json({ total, count: records.length, records });
  });
  return fetchImpl as unknown as typeof fetch & typeof fetchImpl;
}

describe("fetchAgmarknetRecords", () => {
  it("pages through with a personal key (1000 per request)", async () => {
    const fetchImpl = fakeApi(1738, 1000);
    const records = await fetchAgmarknetRecords({ apiKey: "k", state: "Madhya Pradesh", fetchImpl });
    expect(records).toHaveLength(1738);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const firstUrl = new URL(String(fetchImpl.mock.calls[0]![0]));
    expect(firstUrl.searchParams.get("filters[state.keyword]")).toBe("Madhya Pradesh");
  });

  it("pages through with the sample key's 10-record cap", async () => {
    const fetchImpl = fakeApi(35, 10);
    const records = await fetchAgmarknetRecords({ apiKey: "sample", fetchImpl });
    expect(records.map((r) => r.market)).toEqual(Array.from({ length: 35 }, (_, i) => `M${i}`));
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it("retries temporary server errors", async () => {
    const fetchImpl = fakeApi(5, 10, 2);
    const records = await fetchAgmarknetRecords({ apiKey: "k", fetchImpl, retryDelayMs: 1 });
    expect(records).toHaveLength(5);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("does not retry a rejected key", async () => {
    const fetchImpl = vi.fn(async () => new Response("invalid key", { status: 403 })) as unknown as typeof fetch;
    await expect(fetchAgmarknetRecords({ apiKey: "bad", fetchImpl, retryDelayMs: 1 })).rejects.toThrow("403");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe("fetchAgmarknetRecords via proxy", () => {
  it("calls the proxy URL with the token header and the same query", async () => {
    const fetchImpl = fakeApi(3, 1000);
    await fetchAgmarknetRecords({
      apiKey: "k",
      state: "Madhya Pradesh",
      proxy: { url: "https://kisan.example/api/agmarknet", token: "t0ken-t0ken-t0ken" },
      fetchImpl,
    });
    const [input, init] = fetchImpl.mock.calls[0]!;
    const url = new URL(String(input));
    expect(url.origin + url.pathname).toBe("https://kisan.example/api/agmarknet");
    expect(url.searchParams.get("api-key")).toBe("k");
    expect(url.searchParams.get("filters[state.keyword]")).toBe("Madhya Pradesh");
    expect(init?.headers).toEqual({ "x-proxy-token": "t0ken-t0ken-t0ken" });
  });
});
