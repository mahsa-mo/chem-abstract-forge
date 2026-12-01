/**
 * Polymer core — repeat-unit analysis, mass/atom balance and BigSMILES output.
 *
 * Everything here is deterministic and built only on chem-core (openchemlib).
 *
 * Repeat units are written with exactly two attachment points, one at each end:
 *     polystyrene   *CC(c1ccccc1)*
 *     nylon 6,6     *NCCCCCCNC(=O)CCCCC(=O)*
 *
 * IMPORTANT: never pass a "*" string to analyzeSmiles. openchemlib reads "*" as a
 * bare carbon with no hydrogens, so the formula and weight come out wrong without
 * any warning. Repeat units are therefore analysed here by capping each "*" with
 * an explicit hydrogen, analysing that normal molecule, and removing 2 H again.
 */
import { analyzeSmiles, atomicWeight, parseFormula, toHill } from "../chem-core";

export type Counts = Map<string, number>;

export type PolymerKind =
  | "chain-growth" // addition of C=C / C≡C monomers
  | "step-growth-condensation" // small molecule lost at every link (H2O, HCl ...)
  | "step-growth-addition" // no byproduct (polyurethane)
  | "ring-opening"
  | "polymer-analogous"; // made by chemically modifying another polymer (PVA from PVAc)

/** One species taking part in forming ONE repeat unit. `count` may be fractional (lactide = 0.5). */
export interface Species {
  name: string;
  smiles: string;
  count: number;
}

export interface PolymerSpec {
  id: string;
  name: string;
  abbreviation: string;
  kind: PolymerKind;
  /** Exactly two "*" attachment points, one first and one last character. */
  repeatUnit: string;
  /** Everything consumed to build one repeat unit. */
  inputs: Species[];
  /** Everything released while building one repeat unit (water, HCl, acetic acid ...). */
  byproducts: Species[];
}

export type Analysis<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface SpeciesInfo {
  counts: Counts;
  formula: string;
  mw: number;
}

export interface RepeatUnitInfo extends SpeciesInfo {
  /** The repeat unit with both "*" replaced by H (what is actually analysed). */
  cappedSmiles: string;
}

function countsFromFormula(formula: string): Analysis<{ counts: Counts }> {
  const f = parseFormula(formula);
  if (!f.ok) return { ok: false, error: `cannot read formula "${formula}": ${f.error}` };
  return { ok: true, counts: new Map(f.counts) };
}

/** Formula, atom counts and weight of one ordinary (no "*") neutral molecule. */
export function analyzeSpecies(smiles: string): Analysis<SpeciesInfo> {
  if (smiles.includes("*"))
    return { ok: false, error: `"${smiles}": use analyzeRepeatUnit for "*" structures` };
  const a = analyzeSmiles(smiles);
  if (!a.ok) return { ok: false, error: `"${smiles}": ${a.errors.join("; ")}` };
  if (a.fragmentCount !== 1)
    return { ok: false, error: `"${smiles}": one molecule per SMILES (found ${a.fragmentCount})` };
  if (a.netCharge !== 0) return { ok: false, error: `"${smiles}": species must be neutral` };
  if (!a.formula || a.mw === undefined)
    return { ok: false, error: `"${smiles}": no formula available` };
  const c = countsFromFormula(a.formula);
  if (!c.ok) return c;
  return { ok: true, counts: c.counts, formula: a.formula, mw: a.mw };
}

/** Bond symbols directly touching a "*" would silently change the meaning, so they are rejected. */
const BOND_NEXT_TO_STAR = /[=#$:/\\]\*|\*[=#$:/\\]/;

export function analyzeRepeatUnit(repeatUnit: string): Analysis<RepeatUnitInfo> {
  const unit = repeatUnit.trim();
  if (!/^\*[^*]+\*$/.test(unit)) {
    return {
      ok: false,
      error: `"${repeatUnit}": a repeat unit must start and end with "*" and contain exactly two of them`,
    };
  }
  if (BOND_NEXT_TO_STAR.test(unit)) {
    return { ok: false, error: `"${repeatUnit}": "*" must be joined by a single bond` };
  }
  const cappedSmiles = unit.replace(/\*/g, "[H]");
  const capped = analyzeSpecies(cappedSmiles);
  if (!capped.ok) return capped;

  const h = capped.counts.get("H") ?? 0;
  if (h < 2)
    return { ok: false, error: `"${repeatUnit}": could not remove the two capping hydrogens` };
  const counts = new Map(capped.counts);
  counts.set("H", h - 2);
  if (counts.get("H") === 0) counts.delete("H");
  const hWeight = atomicWeight("H");
  if (hWeight === undefined) return { ok: false, error: "no atomic weight for H" };
  return { ok: true, counts, formula: toHill(counts), mw: capped.mw - 2 * hWeight, cappedSmiles };
}

export interface BalanceReport {
  ok: boolean;
  errors: string[];
  repeatUnitFormula?: string;
  repeatUnitMw?: number;
  /** Atoms of inputs minus byproducts — must equal the repeat unit. */
  netFormula?: string;
}

const EPS = 1e-9;

/**
 * Atom-by-atom check: (all inputs) − (all byproducts) must equal the repeat unit exactly.
 * This catches a wrong SMILES, a wrong stoichiometric count or a forgotten byproduct.
 */
export function checkPolymerBalance(spec: PolymerSpec): BalanceReport {
  const errors: string[] = [];
  const unit = analyzeRepeatUnit(spec.repeatUnit);
  if (!unit.ok) return { ok: false, errors: [unit.error] };

  const net: Counts = new Map();
  let netMw = 0;
  const add = (list: Species[], sign: 1 | -1) => {
    for (const s of list) {
      if (!(s.count > 0)) {
        errors.push(`${s.name}: count must be > 0`);
        continue;
      }
      const info = analyzeSpecies(s.smiles);
      if (!info.ok) {
        errors.push(`${s.name}: ${info.error}`);
        continue;
      }
      netMw += sign * s.count * info.mw;
      for (const [el, n] of info.counts) net.set(el, (net.get(el) ?? 0) + sign * s.count * n);
    }
  };
  if (spec.inputs.length === 0) errors.push("no inputs given");
  add(spec.inputs, 1);
  add(spec.byproducts, -1);
  if (errors.length > 0) return { ok: false, errors };

  const elements = new Set([...net.keys(), ...unit.counts.keys()]);
  for (const el of [...elements].sort()) {
    const got = net.get(el) ?? 0;
    const want = unit.counts.get(el) ?? 0;
    if (Math.abs(got - want) > EPS)
      errors.push(`${el}: inputs − byproducts = ${round(got)}, repeat unit has ${want}`);
  }
  if (Math.abs(netMw - unit.mw) > 1e-6)
    errors.push(`mass: ${netMw.toFixed(4)} vs repeat unit ${unit.mw.toFixed(4)}`);

  const netClean: Counts = new Map();
  for (const [el, n] of net) if (Math.abs(n) > EPS) netClean.set(el, Math.round(n * 1e6) / 1e6);
  return {
    ok: errors.length === 0,
    errors,
    repeatUnitFormula: unit.formula,
    repeatUnitMw: unit.mw,
    netFormula: toHill(netClean),
  };
}

function round(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

/**
 * Structure-based BigSMILES for a homopolymer repeat unit, in the form
 * {[][$]…[$][]} (empty outer brackets = end groups not specified).
 * The syntax follows the published BigSMILES examples; it has not been checked
 * against an external BigSMILES parser.
 */
export function toBigSmiles(repeatUnit: string): Analysis<{ bigSmiles: string }> {
  const unit = analyzeRepeatUnit(repeatUnit);
  if (!unit.ok) return unit;
  return { ok: true, bigSmiles: `{[]${repeatUnit.trim().replace(/\*/g, "[$]")}[]}` };
}
