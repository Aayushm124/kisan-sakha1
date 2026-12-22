import { describe, expect, it, vi } from "vitest";
import { createDiagnoser, DiagnosisBusyError, DiagnosisFailedError, DiagnosisProviderError } from "../src/diagnosis/gemini.js";
import { sampleResult } from "./helpers/fixtures.js";

const input = { imageJpeg: Buffer.from("jpeg-bytes"), language: "hi" as const, cropHint: "Tomato" };

describe("createDiagnoser", () => {
  it("sends the image, schema and language instruction, and returns the checked result", async () => {
    const generate = vi.fn().mockResolvedValue(JSON.stringify(sampleResult));
    const diagnoser = createDiagnoser({ models: ["gemini-test"], generate, log: () => {} });

    await expect(diagnoser.diagnose(input)).resolves.toEqual({ result: sampleResult, model: "gemini-test" });
    const call = generate.mock.calls[0]![0];
    expect(call.model).toBe("gemini-test");
    expect(call.imageBase64).toBe(Buffer.from("jpeg-bytes").toString("base64"));
    expect(call.prompt).toContain("Tomato");
    expect(call.prompt).toContain("Hindi");
    expect(call.systemInstruction).toContain("1800-180-1551");
    expect(call.schema).toMatchObject({ type: "object", required: expect.arrayContaining(["status", "treatment"]) });
  });

  it("rejects replies that are not JSON or break the schema", async () => {
    const notJson = createDiagnoser({ models: ["m"], retryDelayMs: 1, log: () => {}, generate: async () => "Sorry, I cannot help" });
    await expect(notJson.diagnose(input)).rejects.toThrow(DiagnosisFailedError);

    const badEnum = createDiagnoser({
      models: ["m"],
      log: () => {},
      generate: async () => JSON.stringify({ ...sampleResult, severity: "catastrophic" }),
    });
    await expect(badEnum.diagnose(input)).rejects.toThrow(DiagnosisFailedError);

    const empty = createDiagnoser({ models: ["m"], retryDelayMs: 1, log: () => {}, generate: async () => undefined });
    await expect(empty.diagnose(input)).rejects.toThrow(DiagnosisFailedError);
  });

  it("turns quota and overload errors into a retry-later error", async () => {
    const busy = createDiagnoser({
      models: ["m"],
      retryDelayMs: 1,
      log: () => {},
      generate: async () => Promise.reject(Object.assign(new Error("RESOURCE_EXHAUSTED"), { status: 429 })),
    });
    await expect(busy.diagnose(input)).rejects.toThrow(DiagnosisBusyError);

    const broken = createDiagnoser({ models: ["m"], retryDelayMs: 1, log: () => {}, generate: async () => Promise.reject(new Error("bad key")) });
    await expect(broken.diagnose(input)).rejects.toThrow(DiagnosisProviderError);
  });
});

describe("provider errors", () => {
  it("reports Google's message and status, with any API key hidden", async () => {
    const googleError = Object.assign(
      new Error(
        '{"error":{"code":404,"message":"models/gemini-x is not found for API version v1beta (key AIzaSyA1234567890abcdefghijklmnop)","status":"NOT_FOUND"}}',
      ),
      { status: 404 },
    );
    const diagnoser = createDiagnoser({
      models: ["gemini-x"],
      log: () => {},
      generate: async () => Promise.reject(Object.assign(new Error(googleError.message.replace("404", "400")), { status: 400 })),
    });
    const error = await diagnoser.diagnose(input).catch((e) => e);
    expect(error).toBeInstanceOf(DiagnosisProviderError);
    expect(error.status).toBe(400);
    expect(error.message).toBe("models/gemini-x is not found for API version v1beta (key AIza…[hidden])");
  });
});

describe("retries and fallback models", () => {
  const busy = () => Object.assign(new Error("RESOURCE_EXHAUSTED: quota exceeded for model"), { status: 429 });
  const ok = JSON.stringify(sampleResult);

  it("retries a busy model once when there is no other model", async () => {
    const generate = vi.fn().mockRejectedValueOnce(busy()).mockResolvedValueOnce(ok);
    const diagnoser = createDiagnoser({ models: ["only"], generate, retryDelayMs: 1, log: () => {} });
    await expect(diagnoser.diagnose(input)).resolves.toMatchObject({ model: "only" });
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it("moves straight to the next model when one is busy or does not exist", async () => {
    const generate = vi.fn(async ({ model }: { model: string }) => {
      if (model === "main") throw busy();
      if (model === "missing") throw Object.assign(new Error("models/missing is not found"), { status: 404 });
      return ok;
    });
    const diagnoser = createDiagnoser({ models: ["main", "missing", "backup"], generate, retryDelayMs: 1, log: () => {} });
    await expect(diagnoser.diagnose(input)).resolves.toMatchObject({ model: "backup" });
    expect(generate.mock.calls.map((c) => c[0].model)).toEqual(["main", "missing", "backup"]);
  });

  it("says why when every model is busy", async () => {
    const diagnoser = createDiagnoser({
      models: ["a", "b"],
      generate: async () => Promise.reject(busy()),
      retryDelayMs: 1,
      log: () => {},
    });
    const error = await diagnoser.diagnose(input).catch((e) => e);
    expect(error).toBeInstanceOf(DiagnosisBusyError);
    expect(error.message).toContain("quota exceeded");
  });

  it("does not fall back on errors that another model would hit too", async () => {
    const generate = vi.fn().mockRejectedValue(Object.assign(new Error("API key not valid"), { status: 400 }));
    const diagnoser = createDiagnoser({ models: ["a", "b"], generate, log: () => {} });
    await expect(diagnoser.diagnose(input)).rejects.toThrow(DiagnosisProviderError);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  /** Never answers; stops only when its time is up, like a stuck request. */
  const stuck = (signal: AbortSignal) =>
    new Promise<string>((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason)));

  it("moves on when a model takes too long", async () => {
    const generate = vi.fn(({ model, signal }: { model: string; signal: AbortSignal }) =>
      model === "slow" ? stuck(signal) : Promise.resolve(ok),
    );
    const diagnoser = createDiagnoser({ models: ["slow", "backup"], generate, timeoutMs: 20, log: () => {} });
    await expect(diagnoser.diagnose(input)).resolves.toMatchObject({ model: "backup" });
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it("gives up without a retry when the last model takes too long", async () => {
    const generate = vi.fn(({ signal }: { signal: AbortSignal }) => stuck(signal));
    const diagnoser = createDiagnoser({ models: ["a"], generate, lastTimeoutMs: 20, log: () => {} });
    await expect(diagnoser.diagnose(input)).rejects.toThrow(DiagnosisBusyError);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("skips a busy model on the next scans, then tries it again", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      let mainIsBusy = true;
      const generate = vi.fn(async ({ model }: { model: string }) => {
        if (model === "main" && mainIsBusy) throw busy();
        return ok;
      });
      const diagnoser = createDiagnoser({ models: ["main", "backup"], generate, cooldownMs: 60_000, log: () => {} });
      const asked = () => generate.mock.calls.splice(0).map((call) => call[0].model);

      await diagnoser.diagnose(input);
      expect(asked()).toEqual(["main", "backup"]);
      await diagnoser.diagnose(input);
      expect(asked()).toEqual(["backup"]);

      mainIsBusy = false;
      vi.setSystemTime(Date.now() + 60_001);
      await expect(diagnoser.diagnose(input)).resolves.toMatchObject({ model: "main" });
      expect(asked()).toEqual(["main"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("still tries every model when all of them were busy a moment ago", async () => {
    let everythingIsBusy = true;
    const generate = vi.fn(async () => {
      if (everythingIsBusy) throw busy();
      return ok;
    });
    const diagnoser = createDiagnoser({ models: ["main", "backup"], generate, retryDelayMs: 1, log: () => {} });
    await expect(diagnoser.diagnose(input)).rejects.toThrow(DiagnosisBusyError);
    everythingIsBusy = false;
    await expect(diagnoser.diagnose(input)).resolves.toMatchObject({ model: "main" });
  });
});
