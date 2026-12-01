/**
 * Sourced values. Read from the text layer (OCR) of the NIST reprints and not yet
 * compared with the page images. Add nothing here without a source and locator.
 */
import type { Measurement, PropertyKey, Reference } from "./polymer-properties";

const jpcrd = (id: string, title: string, place: string, file: string): Reference => ({
  id,
  type: "article",
  citation: `Gaur, U. et al. Heat capacity and other thermodynamic properties of linear macromolecules. ${title}. J. Phys. Chem. Ref. Data ${place}.`,
  url: `https://srd.nist.gov/jpcrdreprint/1.${file}.pdf`,
});

export const REFERENCES: Reference[] = [
  jpcrd("w3", "III. Polyoxides", "10, 1001 (1981)", "555649"),
  jpcrd("w4", "IV. Polypropylene", "10, 1051 (1981)", "555650"),
  jpcrd("w5", "V. Polystyrene", "11, 313 (1982)", "555663"),
  jpcrd("w6", "VI. Acrylic polymers", "11, 1065 (1982)", "555671"),
  jpcrd("w7", "VII. Other carbon backbone polymers", "12, 29 (1983)", "555677"),
  jpcrd("w8", "VIII. Polyesters and polyamides", "12, 65 (1983)", "555678"),
  jpcrd("w9", "IX. Final group of aromatic and inorganic polymers", "12, 91 (1983)", "555679"),
];

const value = (
  property: PropertyKey,
  polymerId: string,
  kelvin: number,
  referenceId: string,
  locator: string,
  method: string,
  note?: string,
): Measurement => ({
  polymerId,
  property,
  value: kelvin,
  unit: "K",
  conditions: { method, ...(note ? { note } : {}) },
  referenceId,
  locator,
});

const TG = "value used in a heat capacity evaluation; heating rate not reported";
const TM = "equilibrium melting temperature (literature estimate)";
const tg = (id: string, k: number, ref: string, at: string, note?: string) =>
  value("glass-transition", id, k, ref, at, TG, note);
const tm = (id: string, k: number, ref: string, at: string, note?: string) =>
  value("melting-point", id, k, ref, at, TM, note);

export const MEASUREMENTS: Measurement[] = [
  tg("polypropylene", 260, "w4", "Sec. 2.1; Table 5", "amorphous polypropylene"),
  tg("polystyrene", 373, "w5", "Table 3, p. 322", "amorphous, high molecular weight"),
  tg("poly-methyl-methacrylate", 378, "w6", "Table 26, p. 1087", "other tacticities differ"),
  tg("polyacrylonitrile", 378, "w6", "Table 1, p. 1067"),
  tg("poly-vinyl-chloride", 354, "w7", "Table 31"),
  tg("poly-vinyl-acetate", 304, "w7", "Table 39"),
  tg("polyisoprene", 200, "w7", "Table 17", "cis-1,4 isomer"),
  tg("poly-ethylene-oxide", 232, "w3", "Table 6, p. 1012", "literature values range 158-233 K"),
  tg("polyethylene-terephthalate", 342, "w8", "Table 10, p. 75"),
  tg("nylon-6", 313, "w8", "Table 36, p. 88", "source: nylon Tg values are not well established"),
  tg("nylon-6-6", 323, "w8", "Table 36, p. 88", "source: nylon Tg values are not well established"),
  tg("polycaprolactone", 209, "w8", "Table 36, p. 88"),
  tg("polycarbonate-bpa", 418, "w9", "Table 20"),
  tg("polydimethylsiloxane", 146, "w9", "Table 20"),
  tm("polypropylene", 460.7, "w4", "Sec. 2.1", "isotactic"),
  tm("polystyrene", 516, "w5", "Sec. 2.1, p. 314", "isotactic"),
  tm("poly-ethylene-oxide", 342, "w3", "Table 6, p. 1012"),
];
