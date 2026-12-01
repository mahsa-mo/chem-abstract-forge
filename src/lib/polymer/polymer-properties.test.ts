import { describe, expect, it } from "vitest";
import {
  getMeasurements,
  MEASUREMENTS,
  REFERENCES,
  validatePropertyData,
  type Measurement,
  type Reference,
} from "./polymer-properties";

// TEST FIXTURES ONLY: invented values, never to be shown to users.
const ref: Reference = { id: "fixture", type: "book", citation: "Test fixture" };
const good: Measurement = {
  polymerId: "polystyrene",
  property: "density",
  value: 1.5,
  unit: "g/cm3",
  conditions: { method: "not reported", phase: "amorphous" },
  referenceId: "fixture",
  locator: "table 1",
};
const check = (change: Partial<Measurement>) =>
  validatePropertyData([{ ...good, ...change }], [ref]);

describe("polymer property data", () => {
  it("the shipped data set is valid", () => {
    expect(validatePropertyData(MEASUREMENTS, REFERENCES)).toEqual([]);
  });

  it("accepts a complete entry and a range", () => {
    expect(check({})).toEqual([]);
    expect(check({ value: [1.2, 1.4] })).toEqual([]);
  });

  it("rejects missing or wrong information", () => {
    const bad: Partial<Measurement>[] = [
      { polymerId: "unknown" },
      { referenceId: "unknown" },
      { locator: " " },
      { unit: "kg/m3" },
      { value: 1050 },
      { value: Number.NaN },
      { value: [1.4, 1.2] },
      { conditions: { method: "", phase: "amorphous" } },
      { conditions: { method: "not reported" } },
      { conditions: { method: "x", phase: "amorphous", temperatureK: -1 } },
    ];
    for (const b of bad) expect(check(b).length, JSON.stringify(b)).toBeGreaterThan(0);
  });

  it("rejects duplicate references", () => {
    expect(validatePropertyData([], [ref, ref])).toHaveLength(1);
  });

  it("returns values together with their reference", () => {
    const found = getMeasurements("polystyrene", "density", [good], [ref]);
    expect(found[0]?.reference.citation).toBe("Test fixture");
    expect(getMeasurements("polyethylene", "density", [good], [ref])).toEqual([]);
  });
});
