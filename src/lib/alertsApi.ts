/** Client for /api/alerts (signed-in users). Shapes mirror server/src/alerts. */
import { supabase } from "@/integrations/supabase/client";
import { API_URL, ApiError } from "./mandiApi";

export interface PriceAlert {
  id: string;
  state: string;
  district: string | null;
  commodity: string;
  direction: "above" | "below";
  targetPrice: number;
  active: boolean;
  lastNotifiedDate: string | null;
  createdAt: string;
}

export interface NewPriceAlert {
  state: string;
  district: string | null;
  commodity: string;
  direction: "above" | "below";
  targetPrice: number;
}

async function request(path: string, init: RequestInit = {}) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiError("Please log in to manage price alerts.", 401);
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
    },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const detail = body.details?.[0]?.message;
    throw new ApiError(detail ?? body.error ?? `Request failed (${response.status})`, response.status);
  }
  return response;
}

export const alertsApi = {
  list: async (): Promise<PriceAlert[]> => (await (await request("/api/alerts")).json()).items,
  create: async (alert: NewPriceAlert): Promise<PriceAlert> =>
    (await request("/api/alerts", { method: "POST", body: JSON.stringify(alert) })).json(),
  setActive: async (id: string, active: boolean): Promise<PriceAlert> =>
    (await request(`/api/alerts/${id}`, { method: "PATCH", body: JSON.stringify({ active }) })).json(),
  remove: async (id: string) => {
    await request(`/api/alerts/${id}`, { method: "DELETE" });
  },
};
