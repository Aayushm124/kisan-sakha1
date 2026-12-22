import { setTimeout as sleep } from "node:timers/promises";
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

/** A model that is missing for this key (404) is worth skipping, like a busy one. */
function isMissingModel(error: unknown) {
  return (error as { status?: number }).status === 404;
}

export interface DiagnoserOptions {
  /** Main model, then fallbacks with their own free-tier quota. */
  models: readonly string[];
  generate: GenerateJson;
  /** How long a model may stay silent before the next one is asked as well. */
  headStartMs?: number;
  /** When to give up on every model. Just under the proxy's own 55 s limit. */
  deadlineMs?: number;
  /** Pause before asking every model once more, when all of them said they were busy. */
  retryDelayMs?: number;
  /** How long a model that was busy, slow or missing goes to the back of the queue. */
  cooldownMs?: number;
  log?: (message: string) => void;
}

type Attempt = { model: string; text?: string; error?: unknown };

export function createDiagnoser({
  models,
  generate,
  headStartMs = 8_000,
  deadlineMs = 54_000,
  retryDelayMs = 2_000,
  cooldownMs = 5 * 60_000,
  log = console.warn,
}: DiagnoserOptions): Diagnoser {
  if (!models.length) throw new Error("createDiagnoser needs at least one model");

  /** Until when each model that let us down waits at the back of the queue. */
  const restingUntil = new Map<string, number>();
  const rest = (model: string) => restingUntil.set(model, Date.now() + cooldownMs);
  const isResting = (model: string) => (restingUntil.get(model) ?? 0) > Date.now();

  /** Calls one model. Never rejects, so several calls can run side by side. */
  async function attempt(model: string, input: DiagnoseInput, signal: AbortSignal): Promise<Attempt> {
    const started = Date.now();
    const seconds = () => `${((Date.now() - started) / 1000).toFixed(1)}s`;
    try {
      const text = await generate({
        model,
        systemInstruction: SYSTEM_INSTRUCTION,
        prompt: userPrompt(input),
        imageBase64: input.imageJpeg.toString("base64"),
        schema: diagnosisJsonSchema,
        signal,
      });
      log(`[diagnosis] ${model} answered in ${seconds()}`);
      return { model, text: text ?? "" };
    } catch (error) {
      const { status, message } = describeProviderError(error);
      log(`[diagnosis] ${model} ${signal.aborted ? "stopped" : "failed"} after ${seconds()} (${status ?? "?"}: ${message})`);
      return { model, error };
    }
  }

  /**
   * Asks the models one after another without giving up on the slow ones: a busy
   * model hands over at once, a silent one gets company, and the first answer wins.
   */
  async function firstAnswer(input: DiagnoseInput, signal: AbortSignal): Promise<Attempt> {
    const queue = [...models.filter((m) => !isResting(m)), ...models.filter(isResting)];
    const running = new Map<string, Promise<Attempt>>();
    let lastFailure: Attempt | undefined;

    while (queue.length || running.size) {
      const next = queue.shift();
      if (next) running.set(next, attempt(next, input, signal));

      const timer = new AbortController();
      const waiting: Promise<Attempt | "silent">[] = [...running.values()];
      if (queue.length) waiting.push(sleep(headStartMs, "silent" as const, { signal: timer.signal }).catch(() => "silent" as const));
      let outcome = await Promise.race(waiting);
      timer.abort();

      // Nobody else is left to ask, so sit out the ones still thinking.
      while (outcome !== "silent" && outcome.error !== undefined && !queue.length && running.size > 1) {
        running.delete(outcome.model);
        noteFailure(outcome);
        outcome = await Promise.race(running.values());
      }
      if (outcome === "silent") continue;

      running.delete(outcome.model);
      if (outcome.error === undefined) {
        restingUntil.delete(outcome.model);
        // Whoever was asked earlier and is still silent is slow today; ask the winner first next time.
        for (const model of running.keys()) rest(model);
        return outcome;
      }
      noteFailure(outcome);
      const canPassOn = isBusy(outcome.error) || isMissingModel(outcome.error) || running.size > 0;
      if (!canPassOn) break;
    }
    return lastFailure!;

    function noteFailure(failure: Attempt) {
      if (isBusy(failure.error) || isMissingModel(failure.error)) rest(failure.model);
      lastFailure = failure;
    }
  }

  return {
    models,
    async diagnose(input) {
      const deadline = AbortSignal.timeout(deadlineMs);
      const finished = new AbortController();
      const signal = AbortSignal.any([deadline, finished.signal]);

      let answer: Attempt;
      try {
        answer = await firstAnswer(input, signal);
        if (answer.error !== undefined && isBusy(answer.error) && !deadline.aborted) {
          await sleep(retryDelayMs);
          answer = await firstAnswer(input, signal);
        }
      } finally {
        finished.abort(); // stop the calls that lost the race
      }

      if (answer.error !== undefined) {
        const { status, message } = describeProviderError(answer.error);
        if (deadline.aborted || isBusy(answer.error)) {
          throw new DiagnosisBusyError(
            `The AI service is busy or out of free quota right now (${deadline.aborted ? "it took too long to answer" : message}). Please try again in a few minutes.`,
          );
        }
        throw new DiagnosisProviderError(message, status);
      }
      const { text, model: usedModel } = answer;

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
