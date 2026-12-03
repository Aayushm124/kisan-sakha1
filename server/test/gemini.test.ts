import { describe, expect, it, vi } from "vitest";
import { createDiagnoser, DiagnosisBusyError, DiagnosisFailedError, DiagnosisProviderError } from "../src/diagnosis/gemini.js";
import { sampleResult } from "./helpers/fixtures.js";

const input = { imageJpeg: Buffer.from("jpeg-bytes"), language: "hi" as const, cropHint: "Tomato" };

describe("createDiagnoser", () => {
  it("sends the image, schema and language instruction, and returns the checked result", async () => {
    const generate = vi.fn().mockResolvedValue(JSON.stringify(sampleResult));
    const diagnoser = createDiagnoser({ model: "gemini-test", generate });

    await expect(diagnoser.diagnose(input)).resolves.toEqual(sampleResult);
    const call = generate.mock.calls[0]![0];
    expect(call.model).toBe("gemini-test");
    expect(call.imageBase64).toBe(Buffer.from("jpeg-bytes").toString("base64"));
    expect(call.prompt).toContain("Tomato");
    expect(call.prompt).toContain("Hindi");
    expect(call.systemInstruction).toContain("1800-180-1551");
    expect(call.schema).toMatchObject({ type: "object", required: expect.arrayContaining(["status", "treatment"]) });
  });

  it("rejects replies that are not JSON or break the schema", async () => {
    const notJson = createDiagnoser({ model: "m", generate: async () => "Sorry, I cannot help" });
    await expect(notJson.diagnose(input)).rejects.toThrow(DiagnosisFailedError);

    const badEnum = createDiagnoser({
      model: "m",
      generate: async () => JSON.stringify({ ...sampleResult, severity: "catastrophic" }),
    });
    await expect(badEnum.diagnose(input)).rejects.toThrow(DiagnosisFailedError);

    const empty = createDiagnoser({ model: "m", generate: async () => undefined });
    await expect(empty.diagnose(input)).rejects.toThrow(DiagnosisFailedError);
  });

  it("turns quota and overload errors into a retry-later error", async () => {
    const busy = createDiagnoser({
      model: "m",
      generate: async () => Promise.reject(Object.assign(new Error("RESOURCE_EXHAUSTED"), { status: 429 })),
    });
    await expect(busy.diagnose(input)).rejects.toThrow(DiagnosisBusyError);

    const broken = createDiagnoser({ model: "m", generate: async () => Promise.reject(new Error("bad key")) });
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
    const diagnoser = createDiagnoser({ model: "gemini-x", generate: async () => Promise.reject(googleError) });
    const error = await diagnoser.diagnose(input).catch((e) => e);
    expect(error).toBeInstanceOf(DiagnosisProviderError);
    expect(error.status).toBe(404);
    expect(error.message).toBe("models/gemini-x is not found for API version v1beta (key AIza…[hidden])");
  });
});
