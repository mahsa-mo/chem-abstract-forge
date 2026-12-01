/**
 * Strict SMILES parsing shared by analysis, layout and rendering.
 *
 * openchemlib is lenient: it silently accepts an unclosed branch ("C(C") and
 * treats "?" as an unknown atom. Both are rejected here before parsing.
 */
import { Molecule } from "openchemlib";

export class SmilesSyntaxError extends Error {}

function cleanMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.replace(/^Class\$\w+:\s*/, "").trim();
}

export function parseSmiles(input: string): Molecule {
  const s = input.trim();
  if (!s) throw new SmilesSyntaxError("Empty SMILES string");
  if (s.includes("?")) {
    throw new SmilesSyntaxError('"?" is not a valid SMILES atom (use * for a wildcard)');
  }

  let depth = 0;
  let inBracket = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charAt(i);
    if (inBracket) {
      if (ch === "[") throw new SmilesSyntaxError(`Nested "[" at position ${i + 1}`);
      if (ch === "]") inBracket = false;
      continue;
    }
    if (ch === "[") inBracket = true;
    else if (ch === "]") throw new SmilesSyntaxError(`Unmatched "]" at position ${i + 1}`);
    else if (ch === "(") depth++;
    else if (ch === ")") {
      depth--;
      if (depth < 0) throw new SmilesSyntaxError(`Unmatched ")" at position ${i + 1}`);
    }
  }
  if (inBracket) throw new SmilesSyntaxError('Unclosed "["');
  if (depth > 0) throw new SmilesSyntaxError(`${depth} unclosed "(" branch(es)`);

  let mol: Molecule;
  try {
    mol = Molecule.fromSmiles(s);
  } catch (err) {
    throw new SmilesSyntaxError(cleanMessage(err));
  }
  if (mol.getAllAtoms() === 0) throw new SmilesSyntaxError("SMILES contains no atoms");
  return mol;
}

/**
 * Indices of "*" atoms. openchemlib reports them as carbon (atomic number 6);
 * the only public trace is the "A" (any atom) symbol in its molfile output.
 */
export function wildcardAtoms(mol: Molecule): Set<number> {
  const found = new Set<number>();
  if (!mol.isFragment()) return found;
  const lines = mol.toMolfile().split("\n");
  for (let i = 0; i < mol.getAllAtoms(); i++) {
    if (lines[4 + i]?.slice(31, 34).trim() === "A") found.add(i);
  }
  return found;
}
