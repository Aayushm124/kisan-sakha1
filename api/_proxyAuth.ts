/** Shared by the proxy functions: constant-time check of the x-proxy-token header. */
export function hasValidProxyToken(request: Request, expected: string | undefined) {
  const given = request.headers.get("x-proxy-token") ?? "";
  if (!expected || given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
