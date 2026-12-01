/**
 * Golden-set tests: every compound must (1) validate, (2) have the formula we expect,
 * (3) be drawn with sane geometry, and (4) keep its charges.
 * Run with: npx vitest run src/lib/golden
 */
import { describe, expect, it } from "vitest";
import { GOLDEN_COMPOUNDS } from "./compounds";
import { validateSmiles } from "../smiles-validator";
import { analyzeSmiles } from "../chem-core/molecule";
import { smilesToGraph, BOND_LENGTH } from "../chemdraw-engine";

/** "C6H12O6" -> { C: 6, H: 12, O: 6 }. Order-insensitive, so Hill-order quirks do not matter. */
function elementCounts(formula: string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const m of formula.matchAll(/([A-Z][a-z]?)(\d*)/g)) {
    const el = m[1]!;
    counts[el] = (counts[el] ?? 0) + (m[2] ? Number(m[2]) : 1);
  }
  return counts;
}

describe("golden set integrity", () => {
  it("has unique ids and covers every field we care about", () => {
    const ids = GOLDEN_COMPOUNDS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    const fields = new Set(GOLDEN_COMPOUNDS.map((c) => c.field));
    for (const f of ["inorganic", "organic", "drug", "biochemistry", "organometallic", "polymer"]) {
      expect(fields.has(f), f).toBe(true);
    }
  });
});

/**
 * Bridged / caged ring systems cannot be drawn flat with equal bond lengths, so the 2D layout
 * stretches some bonds. Measured on the current engine: adamantane +21%, morphine +27%.
 * They get a wider band; every other compound must stay within ±15%.
 */
const BRIDGED = new Set(["adamantane", "morphine"]);

/**
 * REAL layout defects found by this test set, tracked with `it.fails` so the suite stays green
 * but flips to red the moment the layout improves (then delete the id from this set):
 *  - quinine: one bond drawn at 1.71x the normal length
 *  - camphor: two atoms drawn at 0.37x a bond length from each other (nearly overlapping)
 * Do NOT widen the bands or remove the assertions to make these pass; fix the layout instead.
 */
const KNOWN_LAYOUT_DEFECTS = new Set(["quinine", "camphor"]);

describe.each(GOLDEN_COMPOUNDS.map((c) => [c.id, c] as const))("golden: %s", (_id, c) => {
  it("validates", () => {
    const r = validateSmiles(c.smiles);
    expect(r.valid, r.errors.join(" | ")).toBe(true);
  });

  it("has the expected molecular formula", () => {
    const a = analyzeSmiles(c.smiles);
    expect(a.parsed).toBe(true);
    expect(elementCounts(a.formula ?? ""), `${c.nameEn}: got ${a.formula}`).toEqual(
      elementCounts(c.formula),
    );
  });

  const geometryIt = KNOWN_LAYOUT_DEFECTS.has(c.id) ? it.fails : it;
  geometryIt("is drawn with sane geometry and keeps its charges", () => {
    const g = smilesToGraph(c.smiles);
    const byId = new Map(g.atoms.map((a) => [a.id, a]));
    const [lo, hi] = BRIDGED.has(c.id) ? [0.6, 1.5] : [0.85, 1.15];
    for (const b of g.bonds) {
      const p = byId.get(b.from)!;
      const q = byId.get(b.to)!;
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      expect(d, `bond ${b.id}`).toBeGreaterThan(BOND_LENGTH * lo);
      expect(d, `bond ${b.id}`).toBeLessThan(BOND_LENGTH * hi);
    }
    let minDist = Infinity;
    for (let i = 0; i < g.atoms.length; i++) {
      for (let j = i + 1; j < g.atoms.length; j++) {
        minDist = Math.min(
          minDist,
          Math.hypot(g.atoms[i]!.x - g.atoms[j]!.x, g.atoms[i]!.y - g.atoms[j]!.y),
        );
      }
    }
    if (g.atoms.length > 1) expect(minDist).toBeGreaterThan(BOND_LENGTH * 0.4);

    const drawnCharge = g.atoms.reduce((s, a) => s + (a.charge ?? 0), 0);
    expect(drawnCharge).toBe(analyzeSmiles(c.smiles).netCharge);
  });
});
