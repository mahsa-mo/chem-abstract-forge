/**
 * Find reference polymers by name, abbreviation or monomer name ("polystyrene", "PS",
 * "styrene", "vinyl chloride"). Offline: only the polymers in POLYMERS can be found.
 */
import { POLYMERS } from "./polymer-data";
import type { PolymerSpec } from "./polymer-core";

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

function keys(p: PolymerSpec): { exact: string[]; loose: string[] } {
  const exact = [p.name, p.abbreviation, p.id, ...p.inputs.map((i) => i.name)].map(squash);
  const loose = [p.name, p.id, ...p.inputs.map((i) => i.name)].map(squash);
  return { exact, loose };
}

/** Exact matches first, then partial matches (query of at least 3 characters). */
export function findPolymersByName(query: string): PolymerSpec[] {
  const q = squash(query);
  if (q.length === 0) return [];
  const exact: PolymerSpec[] = [];
  const partial: PolymerSpec[] = [];
  for (const p of POLYMERS) {
    const k = keys(p);
    if (k.exact.includes(q)) exact.push(p);
    else if (q.length >= 3 && k.loose.some((s) => s.includes(q))) partial.push(p);
  }
  return [...exact, ...partial];
}
