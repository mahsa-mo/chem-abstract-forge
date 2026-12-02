import { describe, expect, it } from "vitest";
import { consensusTg, lookupTg } from "./polymer-tg";

describe("consensusTg", () => {
  it("drops outliers and reports the median of the rest", () => {
    const r = consensusTg([237, 370, 371, 372, 372]);
    expect(r).toMatchObject({ ok: true, valueK: 371.5, used: 4, dropped: 1 });
  });
  it("accepts a single value", () => {
    expect(consensusTg([300])).toMatchObject({ ok: true, valueK: 300, used: 1 });
  });
  it("refuses two values that disagree", () => {
    expect(consensusTg([300, 400]).ok).toBe(false);
  });
  it("refuses values that scatter", () => {
    expect(consensusTg([200, 260, 320, 380]).ok).toBe(false);
  });
  it("ignores impossible numbers and empty input", () => {
    expect(consensusTg([Number.NaN, 5, 9000]).ok).toBe(false);
    expect(consensusTg([]).ok).toBe(false);
  });
});

describe("lookupTg", () => {
  it("finds polystyrene whatever the star notation", () => {
    for (const s of ["[*]C(C[*])C1=CC=CC=C1", "*CC(*)c1ccccc1"]) {
      const r = lookupTg(s);
      expect(r.ok, s).toBe(true);
      if (r.ok) expect(r.valueK).toBeGreaterThan(365);
      if (r.ok) expect(r.valueK).toBeLessThan(380);
    }
  });
  it("finds PMMA close to the NIST value", () => {
    const r = lookupTg("COC(C([*])(C[*])C)=O");
    expect(r.ok && Math.abs(r.valueK - 378) <= 5).toBe(true);
  });
  it("reports unknown and invalid input", () => {
    expect(lookupTg("*CCCCCCCCCCCCCCCCCCCCCCCCCCCC*").ok).toBe(false);
    expect(lookupTg("not a smiles ((").ok).toBe(false);
  });
});
