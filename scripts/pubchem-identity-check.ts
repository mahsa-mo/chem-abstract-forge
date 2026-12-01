/**
 * Checks that every golden compound's SMILES is really the compound it is named after,
 * by asking PubChem for the structure of the same name and comparing the two with openchemlib.
 *
 * Run:  npx tsx scripts/pubchem-identity-check.ts
 * Optional: LIMIT=10 npx tsx scripts/pubchem-identity-check.ts   (first 10 compounds only)
 *
 * Comparison is on the molecular graph with stereochemistry removed (PubChem often returns
 * stereo that our SMILES do not carry), so aromatic vs Kekule writing, atom order and
 * component order do not matter. Needs internet; PubChem allows ~5 requests/second.
 *
 * Result classes:
 *   MATCH       same structure -> our SMILES is the named compound
 *   FORMULA_ONLY same formula but different structure -> possible isomer mistake OR a
 *                different way of writing salts/organometallics; review by hand
 *   MISMATCH    different formula -> our SMILES or our formula is wrong
 *   NOT_FOUND   PubChem has no record for that name (try an alias by hand)
 *   ERROR       network/timeout problem
 */
import { Molecule } from "openchemlib";
import { GOLDEN_COMPOUNDS } from "../src/lib/golden/compounds";

const BASE = "https://pubchem.ncbi.nlm.nih.gov/rest/pug";
const SMILES_KEYS = ["IsomericSMILES", "SMILES", "CanonicalSMILES", "ConnectivitySMILES"];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function idOf(smiles: string): string {
  const m = Molecule.fromSmiles(smiles);
  m.stripStereoInformation();
  return m.getIDCode();
}

function formulaOf(smiles: string): string {
  return Molecule.fromSmiles(smiles).getMolecularFormula().formula;
}

function counts(formula: string): string {
  const c: Record<string, number> = {};
  for (const m of formula.matchAll(/([A-Z][a-z]?)(\d*)/g)) {
    c[m[1]!] = (c[m[1]!] ?? 0) + (m[2] ? Number(m[2]) : 1);
  }
  return Object.keys(c)
    .sort()
    .map((k) => `${k}${c[k]}`)
    .join("");
}

async function getJson(url: string): Promise<{ status: number; body: any }> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
    if (res.status === 429 || res.status === 503) {
      await sleep(1500 * (attempt + 1));
      continue;
    }
    let body: any = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    return { status: res.status, body };
  }
  return { status: 503, body: null };
}

/** Returns the SMILES PubChem has for a name, trying the property names PubChem has used. */
async function pubchemSmiles(
  name: string,
): Promise<{ smiles: string; keyUsed: string; keysSeen: string[] } | "NOT_FOUND"> {
  const enc = encodeURIComponent(name);
  for (const props of ["IsomericSMILES", "SMILES", "ConnectivitySMILES", "CanonicalSMILES"]) {
    const { status, body } = await getJson(`${BASE}/compound/name/${enc}/property/${props}/JSON`);
    if (status === 404) return "NOT_FOUND";
    if (status !== 200) continue; // wrong property name for this PubChem version: try the next
    const rec = body?.PropertyTable?.Properties?.[0];
    if (!rec) continue;
    const keysSeen = Object.keys(rec);
    for (const k of SMILES_KEYS) {
      if (typeof rec[k] === "string" && rec[k]) return { smiles: rec[k], keyUsed: k, keysSeen };
    }
  }
  return "NOT_FOUND";
}

type Row = { id: string; status: string; note: string };

async function main() {
  const limit = Number(process.env["LIMIT"] ?? "0") || GOLDEN_COMPOUNDS.length;
  const rows: Row[] = [];
  let keyReport = "";

  for (const c of GOLDEN_COMPOUNDS.slice(0, limit)) {
    try {
      let found = await pubchemSmiles(c.nameEn);
      let via = c.nameEn;
      for (let i = 0; found === "NOT_FOUND" && i < c.aliases.length; i++) {
        const alias = c.aliases[i]!;
        if (/[^\x00-\x7F]/.test(alias)) continue; // PubChem names are English
        await sleep(250);
        found = await pubchemSmiles(alias);
        via = alias;
      }
      if (found === "NOT_FOUND") {
        rows.push({ id: c.id, status: "NOT_FOUND", note: c.nameEn });
      } else {
        if (!keyReport) keyReport = `PubChem returned keys: ${found.keysSeen.join(", ")} (used ${found.keyUsed})`;
        const same = idOf(found.smiles) === idOf(c.smiles);
        if (same) {
          rows.push({ id: c.id, status: "MATCH", note: "" });
        } else {
          const sameFormula = counts(formulaOf(found.smiles)) === counts(formulaOf(c.smiles));
          rows.push({
            id: c.id,
            status: sameFormula ? "FORMULA_ONLY" : "MISMATCH",
            note: `ours=${c.smiles} | pubchem(${via})=${found.smiles}`,
          });
        }
      }
    } catch (err) {
      rows.push({ id: c.id, status: "ERROR", note: String(err).slice(0, 80) });
    }
    await sleep(250);
  }

  const tally: Record<string, number> = {};
  for (const r of rows) tally[r.status] = (tally[r.status] ?? 0) + 1;
  console.log(keyReport || "PubChem returned no usable SMILES key");
  console.log("\nProblems to review:");
  for (const r of rows.filter((r) => r.status !== "MATCH")) {
    console.log(`${r.status.padEnd(12)} ${r.id.padEnd(24)} ${r.note}`);
  }
  console.log("\nSUMMARY", JSON.stringify(tally), `of ${rows.length}`);
}

main();
