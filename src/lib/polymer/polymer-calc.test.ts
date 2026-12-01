import { describe, expect, it } from "vitest";
import {
  averagesFromDistribution,
  carothers,
  conversionForXn,
  degreeOfPolymerization,
  dispersity,
  mnFromDp,
} from "./polymer-calc";

const val = <T extends object>(r: ({ ok: true } & T) | { ok: false; error: string }): T => {
  if (!r.ok) throw new Error(r.error);
  return r;
};

describe("dispersity", () => {
  it("textbook cases", () => {
    expect(val(dispersity(2105, 2408)).dispersity).toBeCloseTo(1.1439, 3);
    expect(val(dispersity(102365, 124710)).dispersity).toBeCloseTo(1.2183, 3);
    expect(val(dispersity(56300, 87530)).dispersity).toBeCloseTo(1.5547, 3);
  });
  it("is exactly 1 when Mw = Mn", () => {
    expect(val(dispersity(5000, 5000)).dispersity).toBe(1);
  });
  it("rejects impossible input", () => {
    expect(dispersity(5000, 4000).ok).toBe(false);
    expect(dispersity(0, 10).ok).toBe(false);
    expect(dispersity(-1, 10).ok).toBe(false);
    expect(dispersity(NaN, 10).ok).toBe(false);
  });
});

describe("averagesFromDistribution", () => {
  it("two equal populations at 100 and 300", () => {
    const r = val(averagesFromDistribution([100, 300], [1, 1]));
    expect(r.mn).toBe(200);
    expect(r.mw).toBe(250);
    expect(r.dispersity).toBe(1.25);
  });
  it("a single mass gives dispersity 1", () => {
    expect(val(averagesFromDistribution([500], [7])).dispersity).toBe(1);
  });
  it("rejects bad input", () => {
    expect(averagesFromDistribution([], []).ok).toBe(false);
    expect(averagesFromDistribution([100], [1, 2]).ok).toBe(false);
    expect(averagesFromDistribution([100], [0]).ok).toBe(false);
    expect(averagesFromDistribution([-5], [1]).ok).toBe(false);
  });
});

describe("degree of polymerization", () => {
  it("polystyrene Mn 104150 → DP 1000", () => {
    expect(val(degreeOfPolymerization(104150, 104.15)).dp).toBeCloseTo(1000, 6);
  });
  it("end groups are subtracted", () => {
    expect(val(degreeOfPolymerization(5830, 184.8603, 161.22)).dp).toBeCloseTo(30.66, 1);
  });
  it("round-trips with mnFromDp", () => {
    const mn = val(mnFromDp(250, 226.32, 18.02)).mn;
    expect(val(degreeOfPolymerization(mn, 226.32, 18.02)).dp).toBeCloseTo(250, 9);
  });
  it("rejects impossible input", () => {
    expect(degreeOfPolymerization(100, 0).ok).toBe(false);
    expect(degreeOfPolymerization(100, 50, 100).ok).toBe(false);
    expect(degreeOfPolymerization(100, 50, -1).ok).toBe(false);
  });
});

describe("Carothers equation", () => {
  it("r = 1: Xn = 1/(1−p)", () => {
    expect(val(carothers(0.99)).xn).toBeCloseTo(100, 9);
    expect(val(carothers(0.95)).xn).toBeCloseTo(20, 9);
    expect(val(carothers(0.5)).xn).toBeCloseTo(2, 9);
  });
  it("p = 0 gives Xn = 1", () => {
    expect(val(carothers(0)).xn).toBe(1);
    expect(val(carothers(0, 0.9)).xn).toBe(1);
  });
  it("unbalanced stoichiometry limits chain length: p = 1 → (1+r)/(1−r)", () => {
    expect(val(carothers(1, 0.99)).xn).toBeCloseTo(199, 9);
  });
  it("is infinite at r = 1, p = 1 and says so", () => {
    expect(carothers(1, 1).ok).toBe(false);
  });
  it("rejects out-of-range input", () => {
    expect(carothers(1.2).ok).toBe(false);
    expect(carothers(-0.1).ok).toBe(false);
    expect(carothers(0.9, 1.5).ok).toBe(false);
    expect(carothers(0.9, 0).ok).toBe(false);
  });
  it("conversionForXn inverts it", () => {
    expect(val(conversionForXn(100)).p).toBeCloseTo(0.99, 12);
    expect(val(carothers(val(conversionForXn(37)).p)).xn).toBeCloseTo(37, 9);
    expect(conversionForXn(0.5).ok).toBe(false);
  });
});
