/** Client for /api/listings. Shapes mirror server/src/listings. */
import { apiFetch, apiUrl } from "./apiClient";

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

const request = (path: string, init: RequestInit = {}, auth: "required" | "optional" | "none" = "none") =>
  apiFetch(path, init, auth, "Please log in to sell on the marketplace.");

const query = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "" && value !== "all") search.set(key, String(value));
  }
  return search.toString();
};

export const listingsApi = {
  browse: async (params: BrowseParams): Promise<{ total: number; items: Listing[] }> =>
    (await request(`/listings?${query({ ...params })}`)).json(),
  facets: async (): Promise<{ states: string[]; categories: string[] }> =>
    (await request("/listings/facets")).json(),
  get: async (id: string): Promise<Listing> => (await request(`/listings/${id}`, {}, "optional")).json(),
  mine: async (): Promise<Listing[]> => (await (await request("/listings/mine", {}, "required")).json()).items,
  create: async (form: FormData): Promise<Listing> =>
    (await request("/listings", { method: "POST", body: form }, "required")).json(),
  update: async (id: string, changes: Partial<Pick<Listing, "status" | "price" | "quantity">>): Promise<Listing> =>
    (await request(`/listings/${id}`, { method: "PATCH", body: JSON.stringify(changes) }, "required")).json(),
  remove: async (id: string) => {
    await request(`/listings/${id}`, { method: "DELETE" }, "required");
  },
  /** Listing photos are public, so a plain URL works in <img>. */
  imageUrl: (id: string, size: "full" | "thumb") => apiUrl(`/listings/${id}/image?size=${size}`),
};

export const unitLabel = (unit: Unit) => (unit === "piece" ? "piece" : unit);

export function whatsappLink(phone: string, listing: Pick<Listing, "commodity" | "variety">) {
  const crop = [listing.variety, listing.commodity].filter(Boolean).join(" ");
  const text = `Namaste, I saw your ${crop} listing on Kisan Sakha. Is it still available?`;
  return `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;
}
