import { describe, expect, it } from "vitest";
import {
  analyzeEndGroup,
  analyzeUnit,
  chainFromDp,
  chainFromMn,
  copolymerComposition,
} from "./polymer-chain";

const PS = "*CC(c1ccccc1)*";
const PS_BRANCH = "*CC(*)c1ccccc1";
const MMA = "*CC(C)(C(=O)OC)*";

describe("repeat units", () => {
  it("accepts any star position", () => {
    for (const s of [PS, PS_BRANCH, "[*]CC([*])c1ccccc1"]) {
      const u = analyzeUnit(s);
      expect(u.ok, s).toBe(true);
      if (u.ok) {
        expect(u.formula).toBe("C8H8");
        expect(u.mw).toBeCloseTo(104.15, 1);
      }
    }
  });
  it("refuses wrong star counts and bonds to a star", () => {
    for (const s of ["CC", "*CC", "*C*C*", "*=CC*", "*CC=*"])
      expect(analyzeUnit(s).ok, s).toBe(false);
  });
});

describe("end groups", () => {
  it("hydrogen", () => {
    const g = analyzeEndGroup("H");
    expect(g.ok && g.mw).toBeCloseTo(1.008, 2);
  });
  it("methyl and bromine", () => {
    const m = analyzeEndGroup("*C");
    expect(m.ok && m.formula).toBe("CH3");
    expect(m.ok && m.mw).toBeCloseTo(15.035, 2);
    const b = analyzeEndGroup("*Br");
    expect(b.ok && b.formula).toBe("Br");
    expect(b.ok && b.mw).toBeCloseTo(79.904, 2);
  });
  it("refuses groups without exactly one star", () => {
    for (const s of ["C", "*C*", "", "**"]) expect(analyzeEndGroup(s).ok, s).toBe(false);
  });
});

describe("chains", () => {
  it("polyethylene, DP 100, H ends", () => {
    const r = chainFromDp("*CC*", 100);
    expect(r.ok && r.formula).toBe("C200H402");
    expect(r.ok && r.mn).toBeCloseTo(100 * 28.054 + 2.016, 1);
  });
  it("polystyrene, DP 10", () => {
    const r = chainFromDp(PS, 10);
    expect(r.ok && r.formula).toBe("C80H82");
    expect(r.ok && r.mn).toBeCloseTo(10 * 104.15 + 2.016, 1);
  });
  it("polystyrene with a butyl start and a bromine end", () => {
    const r = chainFromDp(PS, 10, "*CCCC", "*Br");
    expect(r.ok && r.formula).toBe("C84H89Br");
  });
  it("DP from Mn and back", () => {
    const chain = chainFromDp(PS, 100);
    if (!chain.ok) throw new Error(chain.error);
    const r = chainFromMn(PS, chain.mn);
    expect(r.ok && r.dp).toBeCloseTo(100, 6);
  });
  it("no formula for a fractional DP, but a mass", () => {
    const r = chainFromDp(PS, 10.5);
    expect(r.ok && r.formula).toBeUndefined();
    expect(r.ok && r.mn).toBeGreaterThan(1000);
  });
  it("refuses impossible input", () => {
    expect(chainFromDp(PS, 0).ok).toBe(false);
    expect(chainFromDp(PS, Number.NaN).ok).toBe(false);
    expect(chainFromMn(PS, 10).ok).toBe(false);
    expect(chainFromDp(PS, 10, "C").ok).toBe(false);
  });
});

describe("copolymers", () => {
  it("random 50:50 by moles", () => {
    const r = copolymerComposition("random", [
      { repeatUnit: PS, fraction: 0.5 },
      { repeatUnit: MMA, fraction: 0.5 },
    ]);
    expect(r.ok && r.meanUnitMw).toBeCloseTo((104.15 + 100.12) / 2, 1);
    expect(r.ok && r.components[0]?.massFraction).toBeCloseTo(104.15 / (104.15 + 100.12), 3);
  });
  it("converts mass fractions to mole fractions", () => {
    const r = copolymerComposition(
      "random",
      [
        { repeatUnit: PS, fraction: 0.5 },
        { repeatUnit: MMA, fraction: 0.5 },
      ],
      "mass",
    );
    expect(r.ok && r.components[0]?.moleFraction).toBeCloseTo(100.12 / (104.15 + 100.12), 3);
    expect(r.ok && r.components[0]?.massFraction).toBeCloseTo(0.5, 6);
  });
  it("alternating must be two components at 50:50", () => {
    const two = [
      { repeatUnit: PS, fraction: 0.5 },
      { repeatUnit: MMA, fraction: 0.5 },
    ];
    expect(copolymerComposition("alternating", two).ok).toBe(true);
    expect(
      copolymerComposition("alternating", [
        { repeatUnit: PS, fraction: 0.7 },
        { repeatUnit: MMA, fraction: 0.3 },
      ]).ok,
    ).toBe(false);
    expect(
      copolymerComposition("alternating", [...two, { repeatUnit: "*CC*", fraction: 0.1 }]).ok,
    ).toBe(false);
  });
  it("refuses bad fractions and single components", () => {
    expect(copolymerComposition("random", [{ repeatUnit: PS, fraction: 1 }]).ok).toBe(false);
    expect(
      copolymerComposition("random", [
        { repeatUnit: PS, fraction: 0.6 },
        { repeatUnit: MMA, fraction: 0.6 },
      ]).ok,
    ).toBe(false);
    expect(
      copolymerComposition("random", [
        { repeatUnit: PS, fraction: 0 },
        { repeatUnit: MMA, fraction: 1 },
      ]).ok,
    ).toBe(false);
  });
});
