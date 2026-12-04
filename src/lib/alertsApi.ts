/** Client for /api/alerts (signed-in users). Shapes mirror server/src/alerts. */
import { apiFetch } from "./apiClient";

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

const request = (path: string, init: RequestInit = {}) =>
  apiFetch(path, init, "required", "Please log in to manage price alerts.");

export const alertsApi = {
  list: async (): Promise<PriceAlert[]> => (await (await request("/alerts")).json()).items,
  create: async (alert: NewPriceAlert): Promise<PriceAlert> =>
    (await request("/alerts", { method: "POST", body: JSON.stringify(alert) })).json(),
  setActive: async (id: string, active: boolean): Promise<PriceAlert> =>
    (await request(`/alerts/${id}`, { method: "PATCH", body: JSON.stringify({ active }) })).json(),
  remove: async (id: string) => {
    await request(`/alerts/${id}`, { method: "DELETE" });
  },
};
