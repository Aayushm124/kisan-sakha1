import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { diagnosisJsonSchema, diagnosisResultSchema, type DiagnosisResult, type Language } from "./schema.js";

export interface DiagnoseInput {
  imageJpeg: Buffer;
  cropHint?: string;
  language: Language;
}

export interface Diagnoser {
  /** Models tried in order: the main model first, then fallbacks. */
  readonly models: readonly string[];
  diagnose(input: DiagnoseInput): Promise<{ result: DiagnosisResult; model: string }>;
}

/** The model answered, but not with something we can show a farmer. */
export class DiagnosisFailedError extends Error {}
/** The model provider refused because of quota or load; worth retrying later. */
export class DiagnosisBusyError extends Error {}
/** The model provider rejected the request (bad key, unknown model, bad request). */
export class DiagnosisProviderError extends Error {
  constructor(
    message: string,
    readonly status: number | undefined,
  ) {
    super(message);
  }
}

/** Google API keys start with "AIza"; never let one reach a log line or a response. */
export function redactSecrets(text: string) {
  return text.replace(/AIza[0-9A-Za-z_-]{20,}/g, "AIza…[hidden]");
}

/** A short, safe description of an error from the Gemini SDK. */
export function describeProviderError(error: unknown) {
  const status = (error as { status?: number }).status;
  let message = String((error as Error)?.message ?? error);
  // The SDK often puts Google's JSON error body in the message; keep only its text.
  const inner = /"message"\s*:\s*"([^"]+)"/.exec(message);
  if (inner) message = inner[1]!;
  message = redactSecrets(message).replace(/\s+/g, " ").slice(0, 200);
  return { status, message };
}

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
  /** Fires when the model has used up its time; the call should stop. */
  signal: AbortSignal;
}) => Promise<string | undefined>;

export function geminiGenerateJson(apiKey: string, proxy?: { url: string; token: string }): GenerateJson {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: proxy ? { baseUrl: proxy.url, headers: { "x-proxy-token": proxy.token } } : undefined,
  });
  return async ({ model, systemInstruction, prompt, imageBase64, schema, signal }) => {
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
        // The default is MEDIUM, which is slow. LOW suits one photo and a fixed answer
        // shape, and every model we use accepts it (3.8 Flash rejects MINIMAL).
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        abortSignal: signal,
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

/** The model used up its time. Its status makes isBusy treat it like an overloaded one. */
class TooSlowError extends Error {
  readonly status = 503;
}

/** A model that is missing for this key (404) is worth skipping, like a busy one. */
function isMissingModel(error: unknown) {
  return (error as { status?: number }).status === 404;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface DiagnoserOptions {
  /** Main model, then fallbacks with their own free-tier quota. */
  models: readonly string[];
  generate: GenerateJson;
  /** Pause before retrying the last model, when there is nothing left to fall back to. */
  retryDelayMs?: number;
  /** How long a model may take while another one is waiting to step in. */
  timeoutMs?: number;
  /** How long the last model may take. Shorter than the proxy's own 55 s limit. */
  lastTimeoutMs?: number;
  /** How long to skip a model after it was busy, too slow or missing. */
  cooldownMs?: number;
  log?: (message: string) => void;
}

export function createDiagnoser({
  models,
  generate,
  retryDelayMs = 2000,
  timeoutMs = 20_000,
  lastTimeoutMs = 40_000,
  cooldownMs = 5 * 60_000,
  log = console.warn,
}: DiagnoserOptions): Diagnoser {
  if (!models.length) throw new Error("createDiagnoser needs at least one model");

  /** When each model that let us down may be tried again. */
  const restingUntil = new Map<string, number>();

  /** Models worth trying now. If all of them are resting, try them all anyway. */
  function available() {
    const ready = models.filter((model) => (restingUntil.get(model) ?? 0) <= Date.now());
    return ready.length ? ready : models;
  }

  async function callModel(model: string, input: DiagnoseInput, limitMs: number) {
    const started = Date.now();
    const seconds = () => `${((Date.now() - started) / 1000).toFixed(1)}s`;
    const signal = AbortSignal.timeout(limitMs);
    try {
      const text = await generate({
        model,
        systemInstruction: SYSTEM_INSTRUCTION,
        prompt: userPrompt(input),
        imageBase64: input.imageJpeg.toString("base64"),
        schema: diagnosisJsonSchema,
        signal,
      });
      restingUntil.delete(model);
      log(`[diagnosis] ${model} answered in ${seconds()}`);
      return text;
    } catch (error) {
      const { status, message } = describeProviderError(error);
      log(`[diagnosis] ${model} failed after ${seconds()} (${status ?? "?"}: ${message})`);
      // A model that ran out of time is as good as busy: the next one may be quicker.
      if (signal.aborted) throw new TooSlowError("The AI took too long to answer");
      throw error;
    }
  }

  return {
    models,
    async diagnose(input) {
      let text: string | undefined;
      let usedModel: string | undefined;
      let lastBusy: unknown;

      const queue = available();
      for (const [index, model] of queue.entries()) {
        const isLast = index === queue.length - 1;
        try {
          try {
            text = await callModel(model, input, isLast ? lastTimeoutMs : timeoutMs);
          } catch (error) {
            // Retrying a busy model only makes sense when there is no other model to ask,
            // and one that used up its time has already kept the farmer waiting long enough.
            if (!isLast || !isBusy(error) || error instanceof TooSlowError) throw error;
            await sleep(retryDelayMs);
            text = await callModel(model, input, lastTimeoutMs);
          }
          usedModel = model;
          break;
        } catch (error) {
          if (isBusy(error) || isMissingModel(error)) {
            restingUntil.set(model, Date.now() + cooldownMs);
            lastBusy = error;
            continue;
          }
          const { status, message } = describeProviderError(error);
          throw new DiagnosisProviderError(message, status);
        }
      }

      if (!usedModel) {
        const { status, message } = describeProviderError(lastBusy);
        if (isBusy(lastBusy)) {
          throw new DiagnosisBusyError(
            `The AI service is busy or out of free quota right now (${message}). Please try again in a few minutes.`,
          );
        }
        throw new DiagnosisProviderError(message, status);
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
      return { result: result.data, model: usedModel };
    },
  };
}
