import { describe, expect, it } from "vitest";
import { findPolymersByName } from "./polymer-name";

const ids = (q: string) => findPolymersByName(q).map((p) => p.id);

describe("findPolymersByName", () => {
  it("finds by abbreviation, ignoring case", () => {
    expect(ids("ps")).toEqual(["polystyrene"]);
    expect(ids("PVC")).toEqual(["poly-vinyl-chloride"]);
  });

  it("finds by polymer name with or without punctuation", () => {
    expect(ids("polystyrene")).toEqual(["polystyrene"]);
    expect(ids("poly(vinyl chloride)")).toEqual(["poly-vinyl-chloride"]);
  });

  it("finds by monomer name", () => {
    expect(ids("styrene")).toContain("polystyrene");
    expect(ids("vinyl chloride")).toContain("poly-vinyl-chloride");
  });

  it("puts exact matches before partial ones", () => {
    expect(ids("polyethylene")[0]).toBe("polyethylene");
  });

  it("returns nothing for empty or unknown input", () => {
    expect(findPolymersByName("")).toEqual([]);
    expect(findPolymersByName("   ")).toEqual([]);
    expect(findPolymersByName("unobtainium")).toEqual([]);
  });
});
