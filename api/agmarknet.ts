/**
 * Vercel Function, deployed in Mumbai (bom1, see vercel.json).
 *
 * api.data.gov.in refuses connections from servers outside India, so the
 * daily ingestion job (GitHub Actions, US) sends its requests through here.
 * It only forwards to the one Agmarknet dataset, only with whitelisted query
 * parameters, and only for callers holding AGMARKNET_PROXY_TOKEN.
 */

const UPSTREAM = "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070";
const ALLOWED_PARAMS = ["api-key", "format", "limit", "offset", "filters[state.keyword]"];

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function GET(request: Request) {
  const expected = process.env.AGMARKNET_PROXY_TOKEN;
  const given = request.headers.get("x-proxy-token") ?? "";
  if (!expected || !timingSafeEqual(given, expected)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const incoming = new URL(request.url).searchParams;
  const upstream = new URL(UPSTREAM);
  for (const name of ALLOWED_PARAMS) {
    const value = incoming.get(name);
    if (value !== null) upstream.searchParams.set(name, value);
  }
  upstream.searchParams.set("format", "json");

  try {
    const response = await fetch(upstream, { signal: AbortSignal.timeout(50_000) });
    return new Response(await response.text(), {
      status: response.status,
      headers: { "content-type": response.headers.get("content-type") ?? "application/json" },
    });
  } catch (error) {
    return Response.json(
      { error: `Could not reach data.gov.in: ${(error as Error).message}` },
      { status: 502 },
    );
  }
}
