// Usage: node scripts/import-openpoly-tg.mjs <openpoly.csv> <out.json>
// Reads only the Tg column of OpenPoly and writes one record per distinct structure.
import fs from "node:fs";
import { Molecule } from "openchemlib";

const [, , input, output] = process.argv;
if (!input || !output) throw new Error("usage: import-openpoly-tg.mjs <csv> <out.json>");

function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const [head, ...body] = parseCsv(fs.readFileSync(input, "utf8").replace(/^\uFEFF/, ""));
const col = (n) => head.indexOf(n);
const iName = col("Name"), iSmi = col("PSMILES"), iTg = col("Tg (K)");
if ([iName, iSmi, iTg].includes(-1)) throw new Error("expected columns missing");

const skipped = { noTg: 0, badValue: 0, badStructure: 0, notTwoStars: 0 };
const groups = new Map();
for (const r of body) {
  if (!r[iSmi]) continue;
  const tg = Number(r[iTg]);
  if (!r[iTg]?.trim()) { skipped.noTg++; continue; }
  if (!Number.isFinite(tg) || tg < 100 || tg > 800) { skipped.badValue++; continue; }
  if ((r[iSmi].match(/\*/g) ?? []).length !== 2) { skipped.notTwoStars++; continue; }
  let key;
  try { key = Molecule.fromSmiles(r[iSmi]).toIsomericSmiles(); }
  catch { skipped.badStructure++; continue; }
  const g = groups.get(key) ?? { psmiles: r[iSmi], names: new Set(), values: [] };
  g.names.add(r[iName].trim());
  g.values.push(tg);
  groups.set(key, g);
}

const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const records = [...groups.values()].map((g) => ({
  psmiles: g.psmiles,
  names: [...g.names].sort(),
  tgK: { low: Math.round(Math.min(...g.values) * 10) / 10, high: Math.round(Math.max(...g.values) * 10) / 10, median: Math.round(median(g.values) * 10) / 10 },
  values: g.values.map((v) => Math.round(v * 10) / 10).sort((x, y) => x - y),
  n: g.values.length,
}));
records.sort((a, b) => a.psmiles.localeCompare(b.psmiles));
fs.writeFileSync(output, JSON.stringify({ source: "OpenPoly (WangGroupFDU), Tg column only", records }, null, 1) + "\n");
console.log(JSON.stringify({ structures: records.length, values: records.reduce((s, r) => s + r.n, 0), skipped, widest: records.map((r) => [r.names[0], r.tgK.high - r.tgK.low]).sort((a, b) => b[1] - a[1]).slice(0, 5) }));
