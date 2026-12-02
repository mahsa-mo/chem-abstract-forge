/**
 * Monomer -> repeat unit for the two routes that have a single clear answer:
 *  - addition of a vinyl monomer (one C=C)
 *  - ring opening of a lactone, lactam or cyclic ether
 * Anything ambiguous (dienes, lactide, cyclic siloxanes, step-growth pairs) is refused
 * with a reason instead of guessing.
 */
import { Molecule } from "openchemlib";
import { atomicWeight, toHill } from "../chem-core";
import { parseSmiles } from "../chem-core/parse";
import { analyzeSpecies, type Analysis } from "./polymer-core";
import { lookupTg, type TgResult } from "./polymer-tg";

export type PolymerizationRoute = "addition" | "ring-opening";

export interface RepeatUnitFromMonomer {
  route: PolymerizationRoute;
  /** Repeat unit with two "*" ends, in canonical form. */
  psmiles: string;
  /** The same unit with both "*" replaced by H. */
  cappedSmiles: string;
  formula: string;
  mw: number;
}

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

function nonAromaticCC(m: Molecule): number[] {
  const out: number[] = [];
  for (let b = 0; b < m.getAllBonds(); b++) {
    if (m.getBondOrder(b) !== 2 || m.isAromaticBond(b)) continue;
    if (m.getAtomicNo(m.getBondAtom(0, b)) === 6 && m.getAtomicNo(m.getBondAtom(1, b)) === 6)
      out.push(b);
  }
  return out;
}

/** Ring bond between a carbonyl carbon (C=O outside the ring) and a ring O or N. */
function acylRingBonds(m: Molecule): number[] {
  const out: number[] = [];
  for (let b = 0; b < m.getAllBonds(); b++) {
    if (!m.isRingBond(b) || m.isAromaticBond(b) || m.getBondOrder(b) !== 1) continue;
    const a0 = m.getBondAtom(0, b);
    const a1 = m.getBondAtom(1, b);
    for (const [c, x] of [
      [a0, a1],
      [a1, a0],
    ] as const) {
      if (m.getAtomicNo(c) !== 6 || ![7, 8].includes(m.getAtomicNo(x))) continue;
      for (let i = 0; i < m.getConnAtoms(c); i++) {
        const n = m.getConnAtom(c, i);
        const bond = m.getConnBond(c, i);
        if (m.getAtomicNo(n) === 8 && m.getBondOrder(bond) === 2 && !m.isRingAtom(n)) out.push(b);
      }
    }
  }
  return out;
}

function describe(m: Molecule, route: PolymerizationRoute): Analysis<RepeatUnitFromMonomer> {
  const cappedSmiles = m.toSmiles();
  const capped = analyzeSpecies(cappedSmiles);
  if (!capped.ok) return capped;
  const counts = new Map(capped.counts);
  const h = counts.get("H") ?? 0;
  const hWeight = atomicWeight("H");
  if (h < 2 || hWeight === undefined) return fail("could not remove the two capping hydrogens");
  counts.set("H", h - 2);
  if (counts.get("H") === 0) counts.delete("H");
  return {
    ok: true,
    route,
    psmiles: "",
    cappedSmiles,
    formula: toHill(counts),
    mw: capped.mw - 2 * hWeight,
  };
}

function withStars(m: Molecule, a: number, b: number): string {
  const s1 = m.addAtom(0);
  const s2 = m.addAtom(0);
  m.addBond(a, s1);
  m.addBond(b, s2);
  const star = m.toSmiles().replace(/\[\?\]/g, "*");
  return Molecule.fromSmiles(star).toIsomericSmiles();
}

export function monomerToRepeatUnit(smiles: string): Analysis<RepeatUnitFromMonomer> {
  let m: Molecule;
  try {
    m = parseSmiles(smiles);
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e));
  }
  if (smiles.includes("*")) return fail("a monomer must not contain *");
  m.ensureHelperArrays(Molecule.cHelperRings);
  if (m.getFragmentNumbers(new Array<number>(m.getAllAtoms()).fill(0), false, false) !== 1)
    return fail("give one monomer at a time");

  const cc = nonAromaticCC(m);
  const rings = m.getRingSet();
  let ringCount = 0;
  for (let r = 0; r < rings.getSize(); r++) if (!rings.isAromatic(r)) ringCount++;

  // Addition polymerization.
  if (ringCount === 0) {
    if (cc.length === 0) return fail("no C=C double bond: no addition route for this monomer");
    if (cc.length > 1)
      return fail("more than one C=C (diene): 1,2 or 1,4 addition is ambiguous, not supported yet");
    const b = cc[0] as number;
    const a0 = m.getBondAtom(0, b);
    const a1 = m.getBondAtom(1, b);
    m.setBondOrder(b, 1);
    const info = describe(m, "addition");
    if (!info.ok) return info;
    return { ...info, psmiles: withStars(m, a0, a1) };
  }

  // Ring opening.
  if (ringCount > 1)
    return fail("more than one ring: ring opening is ambiguous, not supported yet");
  if (cc.length > 0) return fail("a C=C next to a ring has two possible routes, not supported yet");
  const acyl = acylRingBonds(m);
  let cut: number | undefined;
  if (acyl.length > 1) {
    return fail("more than one ring ester/amide bond (e.g. lactide): not supported yet");
  } else if (acyl.length === 1) {
    cut = acyl[0];
  } else {
    const ringHetero: number[] = [];
    for (let a = 0; a < m.getAllAtoms(); a++)
      if (m.isRingAtom(a) && !m.isAromaticAtom(a) && m.getAtomicNo(a) !== 6) ringHetero.push(a);
    if (ringHetero.length === 0) return fail("the ring has no heteroatom: no ring-opening route");
    const o = ringHetero[0] as number;
    if (ringHetero.length > 1 || m.getAtomicNo(o) !== 8)
      return fail(
        "only rings with one ring oxygen (cyclic ethers) are supported besides lactones and lactams",
      );
    for (let i = 0; i < m.getConnAtoms(o); i++) {
      const bond = m.getConnBond(o, i);
      if (m.isRingBond(bond)) {
        cut = bond;
        break;
      }
    }
  }
  if (cut === undefined) return fail("no ring bond to open");
  const a0 = m.getBondAtom(0, cut);
  const a1 = m.getBondAtom(1, cut);
  m.deleteBond(cut);
  const info = describe(m, "ring-opening");
  if (!info.ok) return info;
  return { ...info, psmiles: withStars(m, a0, a1) };
}

/** Glass transition temperature of the polymer made from a monomer. */
export function tgFromMonomer(smiles: string): TgResult {
  const unit = monomerToRepeatUnit(smiles);
  if (!unit.ok) return unit;
  return lookupTg(unit.psmiles);
}
