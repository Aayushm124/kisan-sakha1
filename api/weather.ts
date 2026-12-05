/**
 * Vercel Function (Mumbai): a second route to Open-Meteo for the API.
 *
 * Open-Meteo limits free use per IP address, and Render's free servers share
 * their outgoing IPs with many other apps, so the shared daily allowance can
 * run out before Kisan Sakha has made a single call. When that happens the API
 * asks Open-Meteo through here instead, from Vercel's addresses.
 *
 * Only the forecast and place-search endpoints, only GET, and only for callers
 * holding the proxy token.
 */

/** Constant-time check of the x-proxy-token header. Kept in this file on purpose:
 * Vercel runs these functions as ES modules, where an extensionless relative
 * import fails at runtime. */
function hasValidProxyToken(request: Request, expected: string | undefined) {
  const given = request.headers.get("x-proxy-token") ?? "";
  if (!expected || given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

const TARGETS: Record<string, string> = {
  forecast: "https://api.open-meteo.com/v1/forecast",
  search: "https://geocoding-api.open-meteo.com/v1/search",
};

export async function GET(request: Request) {
  const token = process.env.WEATHER_PROXY_TOKEN ?? process.env.GEMINI_PROXY_TOKEN ?? process.env.AGMARKNET_PROXY_TOKEN;
  if (!hasValidProxyToken(request, token)) {
    return Response.json({ error: true, reason: "Unauthorized" }, { status: 401 });
  }

  const incoming = new URL(request.url).searchParams;
  const base = TARGETS[incoming.get("target") ?? ""];
  if (!base || incoming.toString().length > 2000) {
    return Response.json({ error: true, reason: "Not allowed" }, { status: 403 });
  }
  const upstream = new URL(base);
  for (const [name, value] of incoming) {
    if (name !== "target") upstream.searchParams.set(name, value);
  }

  try {
    const response = await fetch(upstream, { signal: AbortSignal.timeout(15_000) });
    return new Response(await response.text(), {
      status: response.status,
      headers: { "Content-Type": response.headers.get("content-type") ?? "application/json" },
    });
  } catch (error) {
    return Response.json({ error: true, reason: `Open-Meteo unreachable: ${(error as Error).message}` }, { status: 502 });
  }
}
