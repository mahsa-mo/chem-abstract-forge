/**
 * Measured polymer properties. Every value must say where it comes from, in which
 * unit and under which conditions. No value may be added from memory.
 */
import { POLYMERS } from "./polymer-data";
import { MEASUREMENTS, REFERENCES } from "./polymer-measurements";

export { MEASUREMENTS, REFERENCES };

export type PropertyKey = "glass-transition" | "melting-point" | "density";

export const PROPERTY_RULES: Record<
  PropertyKey,
  { unit: string; min: number; max: number; needsPhase: boolean }
> = {
  // min/max only catch typing and unit mistakes; they are not reference data.
  "glass-transition": { unit: "K", min: 100, max: 800, needsPhase: false },
  "melting-point": { unit: "K", min: 150, max: 900, needsPhase: false },
  density: { unit: "g/cm3", min: 0.7, max: 2.6, needsPhase: true },
};

export interface Reference {
  id: string;
  type: "book" | "article" | "database" | "recommendation";
  citation: string;
  doi?: string;
  url?: string;
}

export interface Measurement {
  polymerId: string;
  property: PropertyKey;
  /** A single value, or [low, high] when the source reports a range. */
  value: number | [number, number];
  unit: string;
  conditions: {
    /** e.g. "DSC, 10 K/min". Write "not reported" if the source does not say. */
    method: string;
    temperatureK?: number;
    phase?: "amorphous" | "crystalline" | "semicrystalline" | "not reported";
    note?: string;
  };
  referenceId: string;
  /** Page, table or record number inside the source. */
  locator: string;
}

const blank = (s: string | undefined) => !s || s.trim() === "";

/** Returns a list of problems; an empty list means the data set is acceptable. */
export function validatePropertyData(
  measurements: Measurement[],
  references: Reference[],
): string[] {
  const errors: string[] = [];
  const polymers = new Set(POLYMERS.map((p) => p.id));
  const refs = new Set<string>();
  for (const r of references) {
    if (blank(r.id) || blank(r.citation))
      errors.push(`reference "${r.id}": id and citation needed`);
    if (refs.has(r.id)) errors.push(`reference "${r.id}": duplicate id`);
    refs.add(r.id);
  }
  measurements.forEach((m, i) => {
    const at = `#${i + 1} ${m.polymerId} ${m.property}`;
    const rule = PROPERTY_RULES[m.property];
    if (!rule) {
      errors.push(`${at}: unknown property`);
      return;
    }
    if (!polymers.has(m.polymerId)) errors.push(`${at}: unknown polymer`);
    if (!refs.has(m.referenceId)) errors.push(`${at}: unknown reference "${m.referenceId}"`);
    if (blank(m.locator)) errors.push(`${at}: locator needed`);
    if (blank(m.conditions.method)) errors.push(`${at}: method needed`);
    if (rule.needsPhase && !m.conditions.phase) errors.push(`${at}: phase needed`);
    const t = m.conditions.temperatureK;
    if (t !== undefined && !(Number.isFinite(t) && t > 0))
      errors.push(`${at}: temperature must be in kelvin and positive`);
    if (m.unit !== rule.unit) errors.push(`${at}: unit must be ${rule.unit}`);
    const values = Array.isArray(m.value) ? m.value : [m.value];
    for (const v of values) {
      if (!(Number.isFinite(v) && v >= rule.min && v <= rule.max))
        errors.push(`${at}: value ${v} is outside ${rule.min}–${rule.max} ${rule.unit}`);
    }
    if (Array.isArray(m.value) && !(m.value[0] < m.value[1]))
      errors.push(`${at}: range must be [low, high]`);
  });
  return errors;
}

/** All sourced values of one property, each with its full reference. */
export function getMeasurements(
  polymerId: string,
  property: PropertyKey,
  measurements: Measurement[] = MEASUREMENTS,
  references: Reference[] = REFERENCES,
): (Measurement & { reference: Reference })[] {
  return measurements.flatMap((m) => {
    if (m.polymerId !== polymerId || m.property !== property) return [];
    const reference = references.find((r) => r.id === m.referenceId);
    return reference ? [{ ...m, reference }] : [];
  });
}
