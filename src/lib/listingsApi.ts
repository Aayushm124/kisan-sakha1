/** Client for /api/listings. Shapes mirror server/src/listings. */
import { supabase } from "@/integrations/supabase/client";
import { API_URL, ApiError } from "./mandiApi";

export const CATEGORIES = ["Grains", "Pulses", "Oilseeds", "Vegetables", "Fruits", "Spices", "Other"] as const;
export const UNITS = ["kg", "quintal", "ton", "dozen", "piece"] as const;
export type Category = (typeof CATEGORIES)[number];
export type Unit = (typeof UNITS)[number];

export interface Listing {
  id: string;
  sellerName: string;
  category: Category;
  commodity: string;
  variety: string;
  quantity: number;
  unit: Unit;
  price: number;
  organic: boolean;
  state: string;
  district: string;
  description: string;
  status: "available" | "sold";
  isSample: boolean;
  hasPhoto: boolean;
  createdAt: string;
  updatedAt: string;
  phone?: string | null;
  contactRequiresLogin?: boolean;
  mine?: boolean;
}

export interface BrowseParams {
  state?: string;
  category?: string;
  search?: string;
  sort: "newest" | "price_asc" | "price_desc";
  limit: number;
  offset: number;
}

async function request(path: string, init: RequestInit = {}, auth: "required" | "optional" | "none" = "none") {
  const headers: Record<string, string> = {};
  if (auth !== "none") {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
    else if (auth === "required") throw new ApiError("Please log in to sell on the marketplace.", 401);
  }
  if (typeof init.body === "string") headers["Content-Type"] = "application/json";
  const response = await fetch(`${API_URL}${path}`, { ...init, headers });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new ApiError(body.details?.[0]?.message ?? body.error ?? `Request failed (${response.status})`, response.status);
  }
  return response;
}

const query = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "" && value !== "all") search.set(key, String(value));
  }
  return search.toString();
};

export const listingsApi = {
  browse: async (params: BrowseParams): Promise<{ total: number; items: Listing[] }> =>
    (await request(`/api/listings?${query({ ...params })}`)).json(),
  facets: async (): Promise<{ states: string[]; categories: string[] }> =>
    (await request("/api/listings/facets")).json(),
  get: async (id: string): Promise<Listing> => (await request(`/api/listings/${id}`, {}, "optional")).json(),
  mine: async (): Promise<Listing[]> => (await (await request("/api/listings/mine", {}, "required")).json()).items,
  create: async (form: FormData): Promise<Listing> =>
    (await request("/api/listings", { method: "POST", body: form }, "required")).json(),
  update: async (id: string, changes: Partial<Pick<Listing, "status" | "price" | "quantity">>): Promise<Listing> =>
    (await request(`/api/listings/${id}`, { method: "PATCH", body: JSON.stringify(changes) }, "required")).json(),
  remove: async (id: string) => {
    await request(`/api/listings/${id}`, { method: "DELETE" }, "required");
  },
  /** Listing photos are public, so a plain URL works in <img>. */
  imageUrl: (id: string, size: "full" | "thumb") => `${API_URL}/api/listings/${id}/image?size=${size}`,
};

export const unitLabel = (unit: Unit) => (unit === "piece" ? "piece" : unit);

export function whatsappLink(phone: string, listing: Pick<Listing, "commodity" | "variety">) {
  const crop = [listing.variety, listing.commodity].filter(Boolean).join(" ");
  const text = `Namaste, I saw your ${crop} listing on Kisan Sakha. Is it still available?`;
  return `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;
}
