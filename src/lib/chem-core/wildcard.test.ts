import { describe, expect, it } from "vitest";
import { analyzeSmiles } from "./molecule";
import { smilesToLayout } from "./layout";
import { renderMoleculeSvg } from "./render";

describe('SMILES with "*"', () => {
  it("never returns a formula or weight, and warns", () => {
    for (const s of ["*", "C*", "*CC*", "[*]CC[*]", "[1*]CC", "[*:1]CC[*:2]", "*CC(c1ccccc1)*"]) {
      const a = analyzeSmiles(s);
      expect(a.ok, s).toBe(true);
      expect(a.hasWildcard, s).toBe(true);
      expect(a.formula, s).toBeUndefined();
      expect(a.mw, s).toBeUndefined();
      expect(a.exactMass, s).toBeUndefined();
      expect(a.warnings.length, s).toBeGreaterThan(0);
    }
  });

  it('does not count "*" as a heavy atom', () => {
    expect(analyzeSmiles("*CC*").atomCount).toBe(2);
  });

  it("leaves ordinary molecules unchanged", () => {
    for (const s of ["CCO", "C[C]", "[2H]C"]) {
      const a = analyzeSmiles(s);
      expect(a.hasWildcard, s).toBe(false);
      expect(a.formula, s).toBeDefined();
    }
  });

  it('draws "*" as "*" and keeps hydrogens on real atoms', () => {
    const layout = smilesToLayout("*CC(c1ccccc1)*", 0, 0, 40);
    const labels = layout?.atoms.map((a) => a.label) ?? [];
    expect(labels.filter((l) => l === "*")).toHaveLength(2);
    expect(labels).toContain("CH2");
    expect(labels.filter((l) => l === "CH")).toHaveLength(6);
  });

  it('shows "*" instead of "?" in SVG output', () => {
    for (const preset of ["default", "acs-1996"] as const) {
      const svg = renderMoleculeSvg("*CC*", { preset }) ?? "";
      expect(svg.match(/>\*<\/text>/g), preset).toHaveLength(2);
      expect(svg).not.toContain(">?</text>");
    }
  });
});
