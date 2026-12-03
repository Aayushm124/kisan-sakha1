import { GoogleGenAI } from "@google/genai";
import { diagnosisJsonSchema, diagnosisResultSchema, type DiagnosisResult, type Language } from "./schema.js";

export interface DiagnoseInput {
  imageJpeg: Buffer;
  cropHint?: string;
  language: Language;
}

export interface Diagnoser {
  readonly model: string;
  diagnose(input: DiagnoseInput): Promise<DiagnosisResult>;
}

/** The model answered, but not with something we can show a farmer. */
export class DiagnosisFailedError extends Error {}
/** The model provider refused because of quota or load; worth retrying later. */
export class DiagnosisBusyError extends Error {}

const SYSTEM_INSTRUCTION = `You are an experienced plant pathologist helping small farmers in India.
You will receive one photo of a crop. Diagnose only what the photo shows.

Rules:
- If the photo does not show a plant, set isPlantPhoto=false and status="uncertain".
- If it is too blurry, dark or far away to judge, set photoUsable=false and status="uncertain",
  and use "immediate" to explain how to take a better photo (close-up of the affected leaf, daylight, in focus).
- Be honest about uncertainty. Several diseases look alike; when unsure, say so with confidence="low"
  and name the most likely option. Never invent symptoms that are not visible.
- For a healthy plant: status="healthy", diagnosis.name="Healthy", cause="none", severity="none".
- Treatments must be practical for a small farmer in India. Prefer cultural and organic measures first.
  For chemical options, name the active ingredient (for example Mancozeb 75% WP), never a brand,
  and always tell the farmer to follow the dose on the product label and wear protection.
- seeExpertIf must mention the local Krishi Vigyan Kendra (KVK) or the Kisan Call Centre (1800-180-1551).
- Use short, simple sentences a farmer can follow.`;

function userPrompt({ cropHint, language }: DiagnoseInput) {
  const lines = ["Diagnose this crop photo."];
  if (cropHint) lines.push(`The farmer says the crop is: ${cropHint}. Trust the photo if it clearly disagrees.`);
  lines.push(
    language === "hi"
      ? "Write every text value in simple Hindi (Devanagari script). Keep enum values in English as specified."
      : "Write every text value in simple English.",
  );
  return lines.join("\n");
}

/** Low-level call, injectable so tests never touch the network. */
export type GenerateJson = (args: {
  model: string;
  systemInstruction: string;
  prompt: string;
  imageBase64: string;
  schema: unknown;
}) => Promise<string | undefined>;

export function geminiGenerateJson(apiKey: string): GenerateJson {
  const ai = new GoogleGenAI({ apiKey });
  return async ({ model, systemInstruction, prompt, imageBase64, schema }) => {
    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [{ inlineData: { mimeType: "image/jpeg", data: imageBase64 } }, { text: prompt }],
        },
      ],
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseJsonSchema: schema,
        temperature: 0.2,
        abortSignal: AbortSignal.timeout(60_000),
      },
    });
    return response.text;
  };
}

function isBusy(error: unknown) {
  const status = (error as { status?: number }).status;
  const message = String((error as Error)?.message ?? "");
  return status === 429 || status === 503 || /RESOURCE_EXHAUSTED|UNAVAILABLE|overloaded/i.test(message);
}

export function createDiagnoser(options: { model: string; generate: GenerateJson }): Diagnoser {
  return {
    model: options.model,
    async diagnose(input) {
      let text: string | undefined;
      try {
        text = await options.generate({
          model: options.model,
          systemInstruction: SYSTEM_INSTRUCTION,
          prompt: userPrompt(input),
          imageBase64: input.imageJpeg.toString("base64"),
          schema: diagnosisJsonSchema,
        });
      } catch (error) {
        if (isBusy(error)) throw new DiagnosisBusyError("The AI service is busy. Please try again in a minute.");
        throw error;
      }

      // Structured output guarantees valid JSON in the right shape, not sensible
      // values, so check it again before a farmer sees it.
      let parsed: unknown;
      try {
        parsed = JSON.parse(text ?? "");
      } catch {
        throw new DiagnosisFailedError("The AI returned an unreadable answer. Please try again.");
      }
      const result = diagnosisResultSchema.safeParse(parsed);
      if (!result.success) {
        throw new DiagnosisFailedError("The AI returned an incomplete answer. Please try again.");
      }
      return result.data;
    },
  };
}
