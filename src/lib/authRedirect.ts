/**
 * Where to go after logging in: the `next` query parameter if it is a path on
 * this site, otherwise the home page. Rejects "//evil.com" and full URLs so the
 * login page cannot be used to bounce people to another site.
 */
export function nextPath(search: string = window.location.search) {
  const next = new URLSearchParams(search).get("next");
  return next && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : "/";
}

export const loginPath = (next: string) => `/auth?next=${encodeURIComponent(next)}`;
