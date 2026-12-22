import { describe, expect, it } from "vitest";
import type { Diagnosis } from "@/lib/diagnosisApi";
import { pickSample } from "./cropSample";

const scan = (language: "en" | "hi") => ({ language }) as Diagnosis;

describe("pickSample", () => {
  it("answers in the site's language when there is a scan for it", () => {
    const scans = { en: scan("en"), hi: scan("hi") };
    expect(pickSample("en", scans)?.language).toBe("en");
    expect(pickSample("hi", scans)?.language).toBe("hi");
  });
  it("falls back to the other language, then to nothing", () => {
    expect(pickSample("hi", { en: scan("en") })?.language).toBe("en");
    expect(pickSample("en", { hi: scan("hi") })?.language).toBe("hi");
    expect(pickSample("en", {})).toBeUndefined();
  });
});

describe("saved scans", () => {
  it("are complete, about a sick plant, and in the language they claim", () => {
    for (const lang of ["en", "hi"] as const) {
      const sample = pickSample(lang);
      if (!sample) continue;
      expect(sample.model).toBeTruthy();
      expect(Date.parse(sample.createdAt)).not.toBeNaN();
      expect(sample.result.status).toBe("diseased");
      expect(sample.result.symptoms.length).toBeGreaterThan(0);
      expect(/[ऀ-ॿ]/.test(sample.result.summary)).toBe(sample.language === "hi");
    }
  });
});
