/**
 * One place for talking to the Kisan Sakha API.
 *
 * In production the site calls /backend/*, which vercel.json rewrites to the API
 * on Render. Same origin means no CORS, and the refresh-token cookie is
 * first-party (browsers block third-party cookies). In development Vite proxies
 * /backend to the local API.
 *
 * The access token lives only in memory (never localStorage), so a script injected
 * into the page can't read a long-lived credential. The refresh token is an
 * httpOnly cookie that JavaScript can't see at all.
 */

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export const API_BASE = (import.meta.env.VITE_API_BASE ?? "/backend").replace(/\/$/, "");

/** Builds a URL for an API path written without the /api prefix, e.g. "/mandi/prices". */
export const apiUrl = (path: string) => `${API_BASE}${path}`;

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  location: string | null;
  role: "farmer" | "consumer";
}

interface SessionResponse {
  accessToken: string;
  expiresIn: number;
  user: SessionUser;
}

let accessToken: string | null = null;
let expiresAt = 0;
let refreshing: Promise<SessionUser | null> | null = null;
const listeners = new Set<(user: SessionUser | null) => void>();

/** Lets the auth context hear about sign-in, sign-out and expiry. */
export function onSessionChange(listener: (user: SessionUser | null) => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function setSession(session: SessionResponse | null) {
  accessToken = session?.accessToken ?? null;
  // Refresh a minute early, so a request never goes out with an expired token.
  expiresAt = session ? Date.now() + (session.expiresIn - 60) * 1000 : 0;
  for (const listener of listeners) listener(session?.user ?? null);
}

async function readError(response: Response) {
  const body = await response.json().catch(() => ({}));
  return new ApiError(body.details?.[0]?.message ?? body.error ?? `Request failed (${response.status})`, response.status);
}

/** Calls an auth endpoint that returns a session, and stores it. */
async function sessionRequest(path: string, body?: unknown) {
  const response = await fetch(apiUrl(path), {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", "X-Requested-With": "kisan-sakha" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw await readError(response);
  const session = (await response.json()) as SessionResponse;
  setSession(session);
  return session.user;
}

/**
 * Swaps the refresh cookie for a new access token. Concurrent callers share one
 * request: the server rotates the cookie, so two parallel refreshes would make the
 * second look like a replayed (stolen) token.
 */
export function refreshSession(): Promise<SessionUser | null> {
  refreshing ??= sessionRequest("/auth/refresh")
    .catch((error: unknown) => {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) setSession(null);
      return null;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export const authApi = {
  register: (input: {
    fullName: string;
    email: string;
    password: string;
    role: "farmer" | "consumer";
    phone?: string;
    location?: string;
  }) => sessionRequest("/auth/register", input),
  login: (email: string, password: string) => sessionRequest("/auth/login", { email, password }),
  resetPassword: (token: string, password: string) => sessionRequest("/auth/reset-password", { token, password }),
  async logout() {
    await fetch(apiUrl("/auth/logout"), {
      method: "POST",
      credentials: "include",
      headers: { "X-Requested-With": "kisan-sakha" },
    }).catch(() => {});
    setSession(null);
  },
  async forgotPassword(email: string) {
    const response = await fetch(apiUrl("/auth/forgot-password"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    if (!response.ok) throw await readError(response);
  },
};

async function currentToken() {
  if (accessToken && Date.now() < expiresAt) return accessToken;
  await refreshSession();
  return accessToken;
}

/**
 * fetch() for the API. auth "required" fails without a session, "optional" sends
 * the token when there is one (for pages that show more to signed-in users).
 */
export async function apiFetch(
  path: string,
  init: RequestInit = {},
  auth: "none" | "optional" | "required" = "none",
  loginMessage = "Please log in to continue.",
): Promise<Response> {
  const send = async (token: string | null) => {
    const headers = new Headers(init.headers);
    if (token) headers.set("Authorization", `Bearer ${token}`);
    if (typeof init.body === "string") headers.set("Content-Type", "application/json");
    return fetch(apiUrl(path), { ...init, headers });
  };

  let token = auth === "none" ? null : await currentToken();
  if (auth === "required" && !token) throw new ApiError(loginMessage, 401);

  let response = await send(token);
  if (response.status === 401 && token) {
    // The token was rejected (e.g. the server restarted with a new secret): refresh once and retry.
    await refreshSession();
    token = accessToken;
    if (token) response = await send(token);
  }
  if (!response.ok) throw await readError(response);
  return response;
}
