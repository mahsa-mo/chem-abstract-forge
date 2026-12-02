/**
 * Whole chains: end groups, degree of polymerization and copolymer composition.
 * Repeat units may be written with "*" anywhere (e.g. "*CC(*)c1ccccc1" or "*CC(c1ccccc1)*").
 */
import { atomicWeight, toHill } from "../chem-core";
import { analyzeSpecies, type Analysis, type Counts } from "./polymer-core";

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const BOND_NEXT_TO_STAR = /[=#$:/\\]\*|\*[=#$:/\\]/;

interface Piece {
  counts: Counts;
  mw: number;
}

function hWeight(): number {
  return atomicWeight("H") ?? 1.008;
}

/** Analyses a structure with `stars` attachment points by capping each "*" with H and removing the H again. */
function analyzeCapped(input: string, stars: number): Analysis<Piece> {
  const s = input.trim().replace(/\[\*\]/g, "*");
  if ((s.match(/\*/g) ?? []).length !== stars)
    return fail(`"${input}": needs exactly ${stars} "*" attachment point${stars === 1 ? "" : "s"}`);
  if (BOND_NEXT_TO_STAR.test(s)) return fail(`"${input}": "*" must be joined by a single bond`);
  const capped = analyzeSpecies(s.replace(/\*/g, "[H]"));
  if (!capped.ok) return capped;
  const counts = new Map(capped.counts);
  const h = counts.get("H") ?? 0;
  if (h < stars) return fail(`"${input}": could not remove the capping hydrogens`);
  counts.set("H", h - stars);
  if (counts.get("H") === 0) counts.delete("H");
  return { ok: true, counts, mw: capped.mw - stars * hWeight() };
}

export function analyzeUnit(repeatUnit: string): Analysis<Piece & { formula: string }> {
  const r = analyzeCapped(repeatUnit, 2);
  return r.ok ? { ...r, formula: toHill(r.counts) } : r;
}

/** "H" or a group written with one "*" (e.g. "*C" = methyl, "*OC(C)=O" = acetoxy). */
export function analyzeEndGroup(group: string): Analysis<Piece & { formula: string }> {
  if (group.trim() === "H") {
    const counts: Counts = new Map([["H", 1]]);
    return { ok: true, counts, mw: hWeight(), formula: "H" };
  }
  const r = analyzeCapped(group, 1);
  return r.ok ? { ...r, formula: toHill(r.counts) } : r;
}

export interface ChainResult {
  dp: number;
  /** Molecular formula (only when DP is a whole number). */
  formula?: string;
  mn: number;
  repeatUnitMw: number;
  endGroupMw: number;
}

export function chainFromDp(
  repeatUnit: string,
  dp: number,
  startGroup = "H",
  endGroup = "H",
): Analysis<ChainResult> {
  if (!(Number.isFinite(dp) && dp >= 1)) return fail("DP must be at least 1");
  const unit = analyzeUnit(repeatUnit);
  if (!unit.ok) return unit;
  const a = analyzeEndGroup(startGroup);
  if (!a.ok) return a;
  const b = analyzeEndGroup(endGroup);
  if (!b.ok) return b;
  const endGroupMw = a.mw + b.mw;
  const result: ChainResult = {
    dp,
    mn: dp * unit.mw + endGroupMw,
    repeatUnitMw: unit.mw,
    endGroupMw,
  };
  if (Number.isInteger(dp)) {
    const counts: Counts = new Map();
    const add = (c: Counts, k: number) => {
      for (const [el, n] of c) counts.set(el, (counts.get(el) ?? 0) + k * n);
    };
    add(unit.counts, dp);
    add(a.counts, 1);
    add(b.counts, 1);
    result.formula = toHill(counts);
  }
  return { ok: true, ...result };
}

export function chainFromMn(
  repeatUnit: string,
  mn: number,
  startGroup = "H",
  endGroup = "H",
): Analysis<ChainResult> {
  const one = chainFromDp(repeatUnit, 1, startGroup, endGroup);
  if (!one.ok) return one;
  if (!(Number.isFinite(mn) && mn > one.endGroupMw))
    return fail("Mn must be larger than the end groups");
  const dp = (mn - one.endGroupMw) / one.repeatUnitMw;
  if (dp < 1) return fail("Mn is smaller than one repeat unit plus end groups");
  return chainFromDp(repeatUnit, dp, startGroup, endGroup);
}

export type CopolymerType = "random" | "alternating" | "block" | "graft";

export interface CopolymerComponent {
  repeatUnit: string;
  /** Mole fraction or mass fraction, depending on `basis`. */
  fraction: number;
}

export interface CopolymerResult {
  type: CopolymerType;
  components: {
    repeatUnit: string;
    formula: string;
    mw: number;
    moleFraction: number;
    massFraction: number;
  }[];
  /** Mole-weighted mean mass of one repeat unit. */
  meanUnitMw: number;
}

export function copolymerComposition(
  type: CopolymerType,
  components: CopolymerComponent[],
  basis: "mole" | "mass" = "mole",
): Analysis<CopolymerResult> {
  if (components.length < 2) return fail("a copolymer needs at least two components");
  if (type === "alternating" && components.length !== 2)
    return fail("an alternating copolymer has exactly two components");
  let sum = 0;
  for (const c of components) {
    if (!(Number.isFinite(c.fraction) && c.fraction > 0)) return fail("every fraction must be > 0");
    sum += c.fraction;
  }
  if (Math.abs(sum - 1) > 0.001) return fail(`fractions must add up to 1 (they add up to ${sum})`);
  const infos: (Piece & { formula: string })[] = [];
  for (const c of components) {
    const u = analyzeUnit(c.repeatUnit);
    if (!u.ok) return u;
    infos.push(u);
  }
  const weights = components.map((c, i) =>
    basis === "mole" ? c.fraction : c.fraction / (infos[i] as Piece).mw,
  );
  const totalWeights = weights.reduce((a, b) => a + b, 0);
  const mole = weights.map((w) => w / totalWeights);
  if (type === "alternating" && Math.abs((mole[0] as number) - 0.5) > 0.001)
    return fail("an alternating copolymer is 50:50 by moles");
  const meanUnitMw = mole.reduce((s, x, i) => s + x * (infos[i] as Piece).mw, 0);
  return {
    ok: true,
    type,
    meanUnitMw,
    components: components.map((c, i) => {
      const info = infos[i] as Piece & { formula: string };
      return {
        repeatUnit: c.repeatUnit,
        formula: info.formula,
        mw: info.mw,
        moleFraction: mole[i] as number,
        massFraction: ((mole[i] as number) * info.mw) / meanUnitMw,
      };
    }),
  };
}
