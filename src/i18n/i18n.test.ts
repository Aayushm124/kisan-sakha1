import { describe, expect, it } from "vitest";
import { interpolate, lookup } from "./core";
import { messages } from "./messages";
import { hindiCrop, hindiState } from "./names";
import { errorMessage } from "./serverErrors";

/** Every "a.b.c" path to a string, with its value. */
function leaves(tree: unknown, prefix = ""): [string, string][] {
  if (typeof tree === "string") return [[prefix, tree]];
  return Object.entries(tree as Record<string, unknown>).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("translations", () => {
  const en = leaves(messages.en);

  it("has a Hindi string for every English one, with the same {placeholders}", () => {
    expect(en.length).toBeGreaterThan(300);
    for (const [key, english] of en) {
      const hindi = lookup(messages.hi, key);
      expect(hindi, key).toBeTypeOf("string");
      expect(hindi!.trim(), key).not.toBe("");
      expect(placeholders(hindi!), key).toEqual(placeholders(english));
    }
  });

  it("really is Hindi, not copied English", () => {
    const devanagari = /[ऀ-ॿ]/;
    // Strings that are the same in both languages on purpose.
    const sameOnPurpose = new Set(["home.hero.stats.statesValue", "home.hero.stats.costValue", "market.detail.whatsapp"]);
    const untranslated = en.filter(([key]) => !sameOnPurpose.has(key) && !devanagari.test(lookup(messages.hi, key)!));
    expect(untranslated.map(([key]) => key)).toEqual([]);
  });

  it("fills placeholders and leaves unknown ones alone", () => {
    expect(interpolate("{a} and {b}", { a: 1 })).toBe("1 and {b}");
  });
});

describe("crop and state names", () => {
  it("knows Agmarknet spellings, including bracketed ones", () => {
    expect(hindiCrop("Wheat")).toBe("गेहूँ");
    expect(hindiCrop("Bengal Gram(Gram)(Whole)")).toBe("चना");
    expect(hindiCrop("Paddy(Dhan)(Basmati)")).toBe("धान");
    expect(hindiCrop("Dragon fruit")).toBeUndefined();
    expect(hindiState("Madhya Pradesh")).toBe("मध्य प्रदेश");
  });
});

describe("errorMessage", () => {
  const fallback = { generic: "GENERIC", network: "NETWORK" };
  it("translates known API messages, including ones with numbers", () => {
    expect(errorMessage(new Error("Wrong email or password."), "hi", fallback)).toBe("ईमेल या पासवर्ड ग़लत है।");
    expect(errorMessage(new Error("You have used all 15 scans for today. Please try again tomorrow."), "hi", fallback)).toContain("15");
    expect(errorMessage(new Error("Wrong email or password."), "en", fallback)).toBe("Wrong email or password.");
  });
  it("shows unknown messages as they came, and names network failures", () => {
    expect(errorMessage(new Error("Something new"), "hi", fallback)).toBe("Something new");
    expect(errorMessage(new TypeError("Failed to fetch"), "hi", fallback)).toBe("NETWORK");
    expect(errorMessage(null, "en", fallback)).toBe("GENERIC");
  });
});
