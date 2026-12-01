import { describe, expect, it } from "vitest";
import {
  analyzeRepeatUnit,
  analyzeSpecies,
  checkPolymerBalance,
  toBigSmiles,
  type PolymerSpec,
} from "./polymer-core";
import { EXPECTED_REPEAT_FORMULA, POLYMERS } from "./polymer-data";

describe("golden polymer set", () => {
  it("has unique ids and an expected formula for every polymer", () => {
    const ids = POLYMERS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(Object.keys(EXPECTED_REPEAT_FORMULA).sort()).toEqual([...ids].sort());
    expect(POLYMERS.length).toBeGreaterThanOrEqual(25);
  });

  for (const p of POLYMERS) {
    describe(`${p.abbreviation} — ${p.name}`, () => {
      it("repeat unit formula matches the hand-typed formula", () => {
        const u = analyzeRepeatUnit(p.repeatUnit);
        expect(u.ok).toBe(true);
        if (u.ok) expect(u.formula).toBe(EXPECTED_REPEAT_FORMULA[p.id]);
      });

      it("inputs − byproducts equal the repeat unit, atom by atom and by mass", () => {
        const r = checkPolymerBalance(p);
        expect(r.errors).toEqual([]);
        expect(r.ok).toBe(true);
        expect(r.netFormula).toBe(r.repeatUnitFormula);
      });

      it("has a BigSMILES string", () => {
        const b = toBigSmiles(p.repeatUnit);
        expect(b.ok).toBe(true);
        if (b.ok) expect(b.bigSmiles).toMatch(/^\{\[\]\[\$\].*\[\$\]\[\]\}$/);
      });
    });
  }
});

describe("known values", () => {
  it("polystyrene repeat unit is 104.15 g/mol (C8H8)", () => {
    const u = analyzeRepeatUnit("*CC(c1ccccc1)*");
    expect(u.ok && u.mw).toBeCloseTo(104.15, 1);
  });

  it("nylon 6,6 repeat unit is 226.32 g/mol", () => {
    const u = analyzeRepeatUnit("*NCCCCCCNC(=O)CCCCC(=O)*");
    expect(u.ok && u.mw).toBeCloseTo(226.32, 1);
  });

  it("PET repeat unit is 192.17 g/mol", () => {
    const u = analyzeRepeatUnit("*C(=O)c1ccc(cc1)C(=O)OCCO*");
    expect(u.ok && u.mw).toBeCloseTo(192.17, 1);
  });

  it("polystyrene BigSMILES matches the published form", () => {
    expect(toBigSmiles("*CC(c1ccccc1)*")).toEqual({
      ok: true,
      bigSmiles: "{[][$]CC(c1ccccc1)[$][]}",
    });
  });

  it("a fractional count works (lactide opens to two lactic units)", () => {
    const pla: PolymerSpec = {
      id: "pla-from-lactide",
      name: "PLA from lactide",
      abbreviation: "PLA",
      kind: "ring-opening",
      repeatUnit: "*OC(C)C(=O)*",
      inputs: [{ name: "lactide", smiles: "CC1OC(=O)C(C)OC1=O", count: 0.5 }],
      byproducts: [],
    };
    expect(checkPolymerBalance(pla).ok).toBe(true);
  });

  it("is deterministic", () => {
    const a = JSON.stringify(POLYMERS.map((p) => checkPolymerBalance(p)));
    const b = JSON.stringify(POLYMERS.map((p) => checkPolymerBalance(p)));
    expect(a).toBe(b);
  });
});

describe("it refuses wrong input instead of guessing", () => {
  const ps = POLYMERS.find((p) => p.id === "polystyrene") as PolymerSpec;
  const pet = POLYMERS.find((p) => p.id === "polyethylene-terephthalate") as PolymerSpec;

  it("a forgotten byproduct is caught", () => {
    const r = checkPolymerBalance({ ...pet, byproducts: [] });
    expect(r.ok).toBe(false);
    expect(r.errors.join(" ")).toMatch(/H|O/);
  });

  it("a wrong byproduct count is caught", () => {
    const r = checkPolymerBalance({
      ...pet,
      byproducts: [{ name: "water", smiles: "O", count: 1 }],
    });
    expect(r.ok).toBe(false);
  });

  it("a wrong monomer is caught", () => {
    const r = checkPolymerBalance({
      ...ps,
      inputs: [{ name: "ethylbenzene", smiles: "CCc1ccccc1", count: 1 }],
    });
    expect(r.ok).toBe(false);
  });

  it("a repeat unit with a double bond to * is rejected", () => {
    expect(analyzeRepeatUnit("*=CC*").ok).toBe(false);
    expect(analyzeRepeatUnit("*CC=*").ok).toBe(false);
  });

  it("repeat units need exactly two * at the two ends", () => {
    expect(analyzeRepeatUnit("CC(c1ccccc1)").ok).toBe(false);
    expect(analyzeRepeatUnit("*CC(c1ccccc1)").ok).toBe(false);
    expect(analyzeRepeatUnit("*C*C*").ok).toBe(false);
    expect(analyzeRepeatUnit("**").ok).toBe(false);
  });

  it("invalid SMILES is rejected", () => {
    expect(analyzeRepeatUnit("*C(C*").ok).toBe(false);
    expect(analyzeSpecies("C(C").ok).toBe(false);
  });

  it("analyzeSpecies refuses salts, charged species and * structures", () => {
    expect(analyzeSpecies("[Na+].[Cl-]").ok).toBe(false);
    expect(analyzeSpecies("[NH4+]").ok).toBe(false);
    expect(analyzeSpecies("*CC*").ok).toBe(false);
  });

  it("a zero or negative count is rejected", () => {
    expect(
      checkPolymerBalance({ ...ps, inputs: [{ name: "styrene", smiles: "C=Cc1ccccc1", count: 0 }] })
        .ok,
    ).toBe(false);
  });

  it("BigSMILES is not produced for a bad repeat unit", () => {
    expect(toBigSmiles("*=CC*").ok).toBe(false);
  });
});
