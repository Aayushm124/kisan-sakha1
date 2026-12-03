import { z } from "zod";

const CAUSES = [
  "fungal",
  "bacterial",
  "viral",
  "pest",
  "nutrient_deficiency",
  "environmental",
  "none",
  "unknown",
] as const;

/**
 * The answer we require from the model. Zod is the source of truth: it
 * validates every reply, and the JSON Schema sent to Gemini is generated
 * from it, so the two can never drift apart.
 */
export const diagnosisResultSchema = z.object({
  isPlantPhoto: z.boolean().describe("False if the photo does not show a crop plant or plant part."),
  photoUsable: z
    .boolean()
    .describe("False if the photo is too blurry, dark, distant or cropped to judge the plant's health."),
  crop: z.string().nullable().describe("Crop shown, e.g. 'Tomato', or null if it cannot be told."),
  status: z.enum(["healthy", "diseased", "uncertain"]),
  diagnosis: z.object({
    name: z.string().describe("Common name of the disease, pest or problem. 'Healthy' when healthy."),
    scientificName: z.string().nullable().describe("Pathogen or pest scientific name, or null."),
    cause: z.enum(CAUSES),
    confidence: z.enum(["high", "medium", "low"]),
  }),
  severity: z.enum(["none", "mild", "moderate", "severe"]),
  symptoms: z.array(z.string()).max(6).describe("What is visible in the photo that supports the diagnosis."),
  treatment: z.object({
    immediate: z.array(z.string()).max(5).describe("Steps to take in the next few days."),
    organic: z.array(z.string()).max(5),
    chemical: z
      .array(z.string())
      .max(5)
      .describe("Active ingredients sold in India, each with 'follow the label dose'."),
  }),
  prevention: z.array(z.string()).max(5),
  seeExpertIf: z.string().describe("When the farmer should contact a local expert."),
  summary: z.string().describe("Two plain sentences a farmer can act on."),
});

export type DiagnosisResult = z.infer<typeof diagnosisResultSchema>;

/** JSON Schema for Gemini's structured output. */
export const diagnosisJsonSchema = z.toJSONSchema(diagnosisResultSchema, { target: "draft-2020-12" });

export type Language = "en" | "hi";
