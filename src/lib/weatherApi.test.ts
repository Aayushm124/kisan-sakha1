import { describe, expect, it } from "vitest";
import { placeLabel } from "./weatherApi";

describe("placeLabel", () => {
  it("drops Open-Meteo's 'district' suffix and repeats", () => {
    expect(placeLabel({ name: "Indore", district: "Indore district", state: "Madhya Pradesh" })).toBe("Indore, Madhya Pradesh");
    expect(placeLabel({ name: "Sanwer", district: "Indore district", state: "Madhya Pradesh" })).toBe("Sanwer, Indore, Madhya Pradesh");
    expect(placeLabel({ name: "Pune", district: null, state: "Maharashtra" })).toBe("Pune, Maharashtra");
  });
});
