import { Molecule } from "openchemlib";
import { describe, expect, it } from "vitest";
import { monomerToRepeatUnit, tgFromMonomer } from "./polymer-monomer";

const canon = (s: string) => Molecule.fromSmiles(s).toIsomericSmiles();

describe("addition of vinyl monomers", () => {
  const cases: [string, string, string, number][] = [
    ["ethylene", "C=C", "*CC*", 28.05],
    ["propylene", "C=CC", "*CC(*)C", 42.08],
    ["styrene", "C=Cc1ccccc1", "*CC(*)c1ccccc1", 104.15],
    ["methyl methacrylate", "C=C(C)C(=O)OC", "*CC(*)(C)C(=O)OC", 100.12],
    ["vinyl chloride", "C=CCl", "*CC(*)Cl", 62.5],
    ["acrylonitrile", "C=CC#N", "*CC(*)C#N", 53.06],
    ["vinyl acetate", "C=COC(C)=O", "*CC(*)OC(C)=O", 86.09],
  ];
  for (const [name, monomer, unit, mw] of cases) {
    it(name, () => {
      const r = monomerToRepeatUnit(monomer);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.route).toBe("addition");
      expect(r.psmiles).toBe(canon(unit));
      expect(r.mw).toBeCloseTo(mw, 1);
    });
  }
  it("keeps the monomer formula", () => {
    const r = monomerToRepeatUnit("C=Cc1ccccc1");
    expect(r.ok && r.formula).toBe("C8H8");
  });
});

describe("ring opening", () => {
  const cases: [string, string, string, string][] = [
    ["caprolactone", "O=C1CCCCCO1", "*OCCCCCC(*)=O", "C6H10O2"],
    ["caprolactam", "O=C1CCCCCN1", "*NCCCCCC(*)=O", "C6H11NO"],
    ["ethylene oxide", "C1CO1", "*CCO*", "C2H4O"],
    ["propylene oxide", "CC1CO1", "*CC(C)O*", "C3H6O"],
    ["tetrahydrofuran", "C1CCOC1", "*CCCCO*", "C4H8O"],
  ];
  for (const [name, monomer, unit, formula] of cases) {
    it(name, () => {
      const r = monomerToRepeatUnit(monomer);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.route).toBe("ring-opening");
      expect(r.psmiles).toBe(canon(unit));
      expect(r.formula).toBe(formula);
    });
  }
});

describe("refusals", () => {
  const bad = [
    "C=CC=C",
    "CC1OC(=O)C(C)OC1=O",
    "C1=CCCCC1",
    "CC",
    "C1CCCCC1",
    "C=C.C=C",
    "C=C*",
    "C(C",
    "",
  ];
  for (const s of bad)
    it(`refuses "${s}"`, () => {
      const r = monomerToRepeatUnit(s);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.length).toBeGreaterThan(5);
    });
});

describe("glass transition from a monomer", () => {
  it("styrene gives polystyrene", () => {
    const r = tgFromMonomer("C=Cc1ccccc1");
    expect(r.ok && r.valueK > 365 && r.valueK < 380).toBe(true);
  });
  it("methyl methacrylate gives PMMA close to NIST", () => {
    const r = tgFromMonomer("C=C(C)C(=O)OC");
    expect(r.ok && Math.abs(r.valueK - 378) <= 5).toBe(true);
  });
  it("passes refusals on", () => {
    expect(tgFromMonomer("C=CC=C").ok).toBe(false);
  });
});
