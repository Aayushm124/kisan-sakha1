import { describe, expect, it, vi } from "vitest";
import { createSupabaseVerifier } from "../src/auth/supabase.js";

describe("createSupabaseVerifier", () => {
  it("asks Supabase who owns the token, then caches the answer", async () => {
    let now = 0;
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>;
      if (headers.authorization === "Bearer good") return Response.json({ id: "user-1", email: "a@b.in" });
      return Response.json({ msg: "invalid JWT" }, { status: 401 });
    });
    const verify = createSupabaseVerifier({
      url: "https://proj.supabase.co/",
      anonKey: "anon",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: () => now,
    });

    expect(await verify("good")).toEqual({ id: "user-1", email: "a@b.in" });
    expect(await verify("good")).toEqual({ id: "user-1", email: "a@b.in" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(String(fetchImpl.mock.calls[0]![0])).toBe("https://proj.supabase.co/auth/v1/user");
    expect((fetchImpl.mock.calls[0]![1]!.headers as Record<string, string>).apikey).toBe("anon");

    expect(await verify("forged")).toBeNull();

    now += 6 * 60 * 1000; // cache expired
    await verify("good");
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("does not cache or hide a Supabase outage", async () => {
    const fetchImpl = vi.fn(async () => new Response("down", { status: 503 }));
    const verify = createSupabaseVerifier({ url: "https://p.supabase.co", anonKey: "a", fetchImpl });
    await expect(verify("t")).rejects.toThrow("503");
  });
});
