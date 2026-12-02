/**
 * Glass transition temperature from the OpenPoly data set, with outlier screening.
 * A value is only returned when the literature values for a structure agree.
 */
import { Molecule } from "openchemlib";
import data from "./data/openpoly-tg.json";

/** Values further than this from the median are treated as outliers (kelvin). */
export const TG_TOLERANCE_K = 25;

export interface TgRecord {
  psmiles: string;
  names: string[];
  tgK: { low: number; high: number; median: number };
  values: number[];
  n: number;
}

export type TgResult =
  | { ok: true; valueK: number; lowK: number; highK: number; used: number; dropped: number }
  | { ok: false; error: string };

const median = (a: number[]): number => {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  const mid = s[m] ?? 0;
  return s.length % 2 ? mid : ((s[m - 1] ?? mid) + mid) / 2;
};

export function consensusTg(values: number[], tolerance = TG_TOLERANCE_K): TgResult {
  const clean = values.filter((v) => Number.isFinite(v) && v >= 100 && v <= 800);
  if (clean.length === 0) return { ok: false, error: "no valid values" };
  const m = median(clean);
  const kept = clean.filter((v) => Math.abs(v - m) <= tolerance);
  if (clean.length === 2 && kept.length < 2) return { ok: false, error: "the two values disagree" };
  if (kept.length * 2 < clean.length) return { ok: false, error: "values scatter too much" };
  return {
    ok: true,
    valueK: Math.round(median(kept) * 10) / 10,
    lowK: Math.min(...kept),
    highK: Math.max(...kept),
    used: kept.length,
    dropped: clean.length - kept.length,
  };
}

let index: Map<string, TgRecord> | undefined;
const canonical = (psmiles: string): string | undefined => {
  try {
    return Molecule.fromSmiles(psmiles).toIsomericSmiles();
  } catch {
    return undefined;
  }
};

/** Looks up a repeat unit written with two "*" ends. */
export function lookupTg(psmiles: string): TgResult {
  if (!index) {
    index = new Map();
    for (const r of data.records as TgRecord[]) {
      const key = canonical(r.psmiles);
      if (key) index.set(key, r);
    }
  }
  const key = canonical(psmiles);
  if (!key) return { ok: false, error: "invalid structure" };
  const record = index.get(key);
  if (!record) return { ok: false, error: "no data for this structure" };
  return consensusTg(record.values);
}
