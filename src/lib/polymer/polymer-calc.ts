/**
 * Polymer calculations — molecular-weight averages, dispersity, degree of
 * polymerization and the Carothers equation. Pure functions, no I/O.
 *
 * Every function returns { ok:false, error } for physically impossible input
 * instead of returning a number.
 */
export type CalcResult<T> = ({ ok: true } & T) | { ok: false; error: string };

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const pos = (n: number) => Number.isFinite(n) && n > 0;

/** Dispersity Đ = Mw / Mn (the term IUPAC prefers over "PDI"). Mw can never be below Mn. */
export function dispersity(mn: number, mw: number): CalcResult<{ dispersity: number }> {
  if (!pos(mn) || !pos(mw)) return fail("Mn and Mw must be positive numbers");
  if (mw < mn) return fail("Mw cannot be smaller than Mn");
  return { ok: true, dispersity: mw / mn };
}

/** Mn and Mw (and Đ) from a distribution: `counts[i]` chains of molar mass `masses[i]`. */
export function averagesFromDistribution(
  masses: number[],
  counts: number[],
): CalcResult<{ mn: number; mw: number; dispersity: number }> {
  if (masses.length === 0 || masses.length !== counts.length)
    return fail("masses and counts must be non-empty and equal in length");
  let n = 0;
  let nm = 0;
  let nm2 = 0;
  for (let i = 0; i < masses.length; i++) {
    const m = masses[i] as number;
    const c = counts[i] as number;
    if (!pos(m) || !(Number.isFinite(c) && c >= 0))
      return fail("masses must be > 0 and counts must be ≥ 0");
    n += c;
    nm += c * m;
    nm2 += c * m * m;
  }
  if (n === 0) return fail("total number of chains is zero");
  const mn = nm / n;
  const mw = nm2 / nm;
  return { ok: true, mn, mw, dispersity: mw / mn };
}

/** Number-average degree of polymerization: DPn = (Mn − end groups) / M0. */
export function degreeOfPolymerization(
  mn: number,
  repeatUnitMass: number,
  endGroupMass = 0,
): CalcResult<{ dp: number }> {
  if (!pos(mn) || !pos(repeatUnitMass)) return fail("Mn and the repeat-unit mass must be positive");
  if (!Number.isFinite(endGroupMass) || endGroupMass < 0) return fail("end-group mass must be ≥ 0");
  if (endGroupMass >= mn) return fail("end-group mass must be smaller than Mn");
  return { ok: true, dp: (mn - endGroupMass) / repeatUnitMass };
}

/** Mn = DP × M0 + end groups. */
export function mnFromDp(
  dp: number,
  repeatUnitMass: number,
  endGroupMass = 0,
): CalcResult<{ mn: number }> {
  if (!pos(dp) || !pos(repeatUnitMass)) return fail("DP and the repeat-unit mass must be positive");
  if (!Number.isFinite(endGroupMass) || endGroupMass < 0) return fail("end-group mass must be ≥ 0");
  return { ok: true, mn: dp * repeatUnitMass + endGroupMass };
}

/**
 * Carothers equation for step-growth polymerization:
 *   Xn = (1 + r) / (1 + r − 2·r·p)       (r = stoichiometric ratio ≤ 1, p = conversion)
 * With r = 1 this is Xn = 1 / (1 − p).
 */
export function carothers(p: number, r = 1): CalcResult<{ xn: number }> {
  if (!(Number.isFinite(p) && p >= 0 && p <= 1))
    return fail("conversion p must be between 0 and 1");
  if (!(Number.isFinite(r) && r > 0 && r <= 1))
    return fail("stoichiometric ratio r must be in (0, 1]");
  const denom = 1 + r - 2 * r * p;
  if (denom <= 1e-12) return fail("Xn is infinite (r = 1 and p = 1)");
  return { ok: true, xn: (1 + r) / denom };
}

/** Conversion needed to reach a target Xn (r = 1): p = 1 − 1/Xn. */
export function conversionForXn(xn: number): CalcResult<{ p: number }> {
  if (!(Number.isFinite(xn) && xn >= 1)) return fail("Xn must be ≥ 1");
  return { ok: true, p: 1 - 1 / xn };
}
