/** Client for /api/diagnoses. Shapes mirror server/src/diagnosis. */
import { apiFetch } from "./apiClient";

export type Cause =
  | "fungal"
  | "bacterial"
  | "viral"
  | "pest"
  | "nutrient_deficiency"
  | "environmental"
  | "none"
  | "unknown";

export interface DiagnosisResult {
  isPlantPhoto: boolean;
  photoUsable: boolean;
  crop: string | null;
  status: "healthy" | "diseased" | "uncertain";
  diagnosis: {
    name: string;
    scientificName: string | null;
    cause: Cause;
    confidence: "high" | "medium" | "low";
  };
  severity: "none" | "mild" | "moderate" | "severe";
  symptoms: string[];
  treatment: { immediate: string[]; organic: string[]; chemical: string[] };
  prevention: string[];
  seeExpertIf: string;
  summary: string;
}

export interface Diagnosis {
  id: string;
  createdAt: string;
  cropHint: string | null;
  language: "en" | "hi";
  model: string;
  result: DiagnosisResult;
}

const LOGIN = "Please log in to use disease detection.";
const request = (path: string, init: RequestInit = {}) => apiFetch(path, init, "required", LOGIN);

export const diagnosisApi = {
  async create(input: { photo: Blob; cropHint?: string; language: "en" | "hi" }): Promise<Diagnosis> {
    const form = new FormData();
    form.append("photo", input.photo, "crop.jpg");
    form.append("language", input.language);
    if (input.cropHint) form.append("cropHint", input.cropHint);
    return (await request("/diagnoses", { method: "POST", body: form })).json();
  },

  async list(): Promise<Diagnosis[]> {
    return (await (await request("/diagnoses?limit=20")).json()).items;
  },

  async remove(id: string): Promise<void> {
    await request(`/diagnoses/${id}`, { method: "DELETE" });
  },

  /** Images need the auth header, so fetch them as blobs and show them via object URLs. */
  async imageUrl(id: string, size: "full" | "thumb"): Promise<string> {
    const blob = await (await request(`/diagnoses/${id}/image?size=${size}`)).blob();
    return URL.createObjectURL(blob);
  },
};
