/**
 * Vercel Function, deployed in Mumbai (bom1, see vercel.json).
 *
 * Google's Gemini API rejects requests from some server IP ranges, including
 * Render's Singapore region ("User location is not supported for the API
 * use"). The API server sends its Gemini calls through here instead.
 *
 * The SDK calls /api/gemini/<version>/models/<model>:generateContent; vercel.json
 * rewrites that to /api/gemini?path=<version>/models/<model>:generateContent.
 *
 * Forwards only POST .../models/<model>:generateContent, only the headers
 * Gemini needs, and only for callers holding the proxy token. The Gemini API
 * key travels in the caller's x-goog-api-key header; it is never stored here.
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

const UPSTREAM = "https://generativelanguage.googleapis.com";
const ALLOWED_PATH = /^\/(v1|v1beta)\/models\/[A-Za-z0-9.-]+:generateContent$/;
const MAX_BODY_BYTES = 4 * 1024 * 1024;

export async function POST(request: Request) {
  const token = process.env.GEMINI_PROXY_TOKEN ?? process.env.AGMARKNET_PROXY_TOKEN;
  if (!hasValidProxyToken(request, token)) {
    return Response.json({ error: { message: "Unauthorized" } }, { status: 401 });
  }

  const url = new URL(request.url);
  // Rewritten requests carry the path in ?path=; a direct call keeps it in the URL.
  const path = "/" + (url.searchParams.get("path") ?? url.pathname.replace(/^\/api\/gemini\/?/, ""));
  if (!ALLOWED_PATH.test(path)) {
    return Response.json({ error: { message: "Not allowed" } }, { status: 403 });
  }

  const apiKey = request.headers.get("x-goog-api-key");
  if (!apiKey) return Response.json({ error: { message: "Missing API key" } }, { status: 400 });

  const body = await request.text();
  if (body.length > MAX_BODY_BYTES) {
    return Response.json({ error: { message: "Request too large" } }, { status: 413 });
  }

  try {
    const response = await fetch(`${UPSTREAM}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body,
      signal: AbortSignal.timeout(55_000),
    });
    return new Response(await response.text(), {
      status: response.status,
      headers: { "content-type": response.headers.get("content-type") ?? "application/json" },
    });
  } catch (error) {
    return Response.json(
      { error: { message: `Could not reach Gemini: ${(error as Error).message}` } },
      { status: 502 },
    );
  }
}
