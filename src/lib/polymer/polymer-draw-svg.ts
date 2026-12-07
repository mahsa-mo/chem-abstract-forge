/** Repeat-unit drawing, part 2: plane geometry and reading openchemlib's SVG (see polymer-draw.ts). */
import { GLYPH_WIDTH_EM, Pt } from "./polymer-draw-shared";

// ---------------------------------------------------------------------------
// Plane geometry on the drawn picture
// ---------------------------------------------------------------------------

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface DrawnLine {
  tag: string;
  p: Pt;
  q: Pt;
}

export interface DrawnText {
  box: Box;
  centre: Pt;
}

export function cross(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx;
}

/** Distance from point `p` to segment `a`-`b`. */
export function pointSegDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t =
    len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

export function segmentsIntersect(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const r: Pt = [b[0] - a[0], b[1] - a[1]];
  const s: Pt = [d[0] - c[0], d[1] - c[1]];
  const denom = cross(r[0], r[1], s[0], s[1]);
  if (Math.abs(denom) < 1e-9) return false;
  const t = cross(c[0] - a[0], c[1] - a[1], s[0], s[1]) / denom;
  const u = cross(c[0] - a[0], c[1] - a[1], r[0], r[1]) / denom;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

/** Smallest distance between two segments (0 when they cross). */
export function segmentsDistance(a: Pt, b: Pt, c: Pt, d: Pt): number {
  if (segmentsIntersect(a, b, c, d)) return 0;
  return Math.min(
    pointSegDist(a, c, d),
    pointSegDist(b, c, d),
    pointSegDist(c, a, b),
    pointSegDist(d, a, b),
  );
}

/** Does segment `a`-`b` touch `box` grown by `grow` on every side? (Liang–Barsky clipping) */
export function segmentHitsBox(a: Pt, b: Pt, box: Box, grow: number): boolean {
  const left = box.left - grow;
  const right = box.right + grow;
  const top = box.top - grow;
  const bottom = box.bottom + grow;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  let t0 = 0;
  let t1 = 1;
  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const t = q / p;
    if (p < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
    return true;
  };
  return (
    clip(-dx, a[0] - left) &&
    clip(dx, right - a[0]) &&
    clip(-dy, a[1] - top) &&
    clip(dy, bottom - a[1])
  );
}

// ---------------------------------------------------------------------------
// Reading openchemlib's SVG
// ---------------------------------------------------------------------------

export const EVENT_ELEMENT = /<(?:line|circle)\b[^>]*class="event"[^>]*\/>\s*/g;

export function numAttr(tag: string, name: string): number | null {
  const m = new RegExp(`\\s${name}="(-?[0-9.]+)"`).exec(tag);
  return m?.[1] === undefined ? null : Number(m[1]);
}

/** Atom centres exactly as openchemlib placed them in the SVG. */
export function atomCentres(svg: string, id: string, count: number): Pt[] | null {
  const out: Pt[] = [];
  for (let i = 0; i < count; i++) {
    const m = new RegExp(`<circle id="${id}:Atom:${i}"[^>]*/>`).exec(svg);
    if (!m) return null;
    const cx = numAttr(m[0], "cx");
    const cy = numAttr(m[0], "cy");
    if (cx === null || cy === null) return null;
    out.push([cx, cy]);
  }
  return out;
}

export interface Drawn {
  lines: DrawnLine[];
  texts: DrawnText[];
  /** Corner points of filled shapes (none expected once stereo is removed). */
  polygonPoints: Pt[];
}

export function readDrawn(svg: string): Drawn | null {
  const lines: DrawnLine[] = [];
  for (const m of svg.matchAll(/<line\b[^>]*\/>/g)) {
    const x1 = numAttr(m[0], "x1");
    const y1 = numAttr(m[0], "y1");
    const x2 = numAttr(m[0], "x2");
    const y2 = numAttr(m[0], "y2");
    if (x1 === null || y1 === null || x2 === null || y2 === null) return null;
    lines.push({ tag: m[0], p: [x1, y1], q: [x2, y2] });
  }
  const polygonPoints: Pt[] = [];
  for (const m of svg.matchAll(/<polygon\b[^>]*points="([^"]+)"/g)) {
    for (const pair of (m[1] ?? "").trim().split(/\s+/)) {
      const [px, py] = pair.split(",").map(Number);
      if (px === undefined || py === undefined || Number.isNaN(px) || Number.isNaN(py)) return null;
      polygonPoints.push([px, py]);
    }
  }
  const texts: DrawnText[] = [];
  for (const m of svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)) {
    const x = numAttr(m[0], "x");
    const y = numAttr(m[0], "y");
    const fs = numAttr(m[0], "font-size");
    if (x === null || y === null || fs === null) return null;
    const box: Box = {
      left: x,
      right: x + GLYPH_WIDTH_EM * fs * Math.max(1, (m[1] ?? "").length),
      top: y - 0.85 * fs,
      bottom: y + 0.25 * fs,
    };
    texts.push({ box, centre: [(box.left + box.right) / 2, (box.top + box.bottom) / 2] });
  }
  return { lines, texts, polygonPoints };
}

export const near = (a: Pt, b: Pt, tol = 0.6) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol;

export interface StarBond {
  line: DrawnLine;
  /** End of the bond on the structure side (next to the neighbouring atom). */
  inner: Pt;
  /** End of the bond at the "*" atom. */
  outer: Pt;
  dir: Pt;
  length: number;
}

export function starBond(drawn: Drawn, star: Pt): StarBond | null {
  const hits = drawn.lines.filter((l) => near(l.p, star) || near(l.q, star));
  const line = hits[0];
  if (hits.length !== 1 || !line) return null;
  const outer = near(line.p, star) ? line.p : line.q;
  const inner = outer === line.p ? line.q : line.p;
  const length = Math.hypot(outer[0] - inner[0], outer[1] - inner[1]);
  if (!(length > 1)) return null;
  return {
    line,
    inner,
    outer,
    dir: [(outer[0] - inner[0]) / length, (outer[1] - inner[1]) / length],
    length,
  };
}

export function withEndpoint(line: DrawnLine, old: Pt, to: Pt): string {
  const first = near(line.p, old);
  const [kx, ky] = first ? (["x1", "y1"] as const) : (["x2", "y2"] as const);
  const r = (v: number) => String(Math.round(v * 100) / 100);
  return line.tag
    .replace(new RegExp(`\\s${kx}="[^"]*"`), ` ${kx}="${r(to[0])}"`)
    .replace(new RegExp(`\\s${ky}="[^"]*"`), ` ${ky}="${r(to[1])}"`);
}

export function inkOf(drawn: Drawn, extra: Pt[] = []): Box | null {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const l of drawn.lines) {
    xs.push(l.p[0], l.q[0]);
    ys.push(l.p[1], l.q[1]);
  }
  for (const p of [...drawn.polygonPoints, ...extra]) {
    xs.push(p[0]);
    ys.push(p[1]);
  }
  for (const t of drawn.texts) {
    xs.push(t.box.left, t.box.right);
    ys.push(t.box.top, t.box.bottom);
  }
  if (xs.length === 0) return null;
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
}
