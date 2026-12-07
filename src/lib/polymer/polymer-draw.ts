/**
 * Repeat-unit drawing: the structure between two square brackets, with a subscript
 * (default "n") at the lower right of the right bracket.
 *
 *     *CC(c1ccccc1)*   ->   [ CH2-CH(Ph) ]n   (each bracket crosses one bond)
 *
 * How it works
 *  - The two "*" atoms mark where the chain continues. The bond from each "*" to its
 *    neighbour is the bond that one bracket crosses; the "*" itself is never drawn.
 *  - openchemlib (via chem-core) lays the structure out and draws it, so bonds and labels
 *    look exactly like the rest of the app. The layout is made WITHOUT the "*" atoms; each
 *    "*" bond is then put into a free slot that points sideways.
 *  - The layout can come out in any orientation, so many rotations/mirror images are tried
 *    and the flattest one that passes every geometric check is kept.
 *  - Brackets are placed from the real drawn ink (lines and label boxes read back from the
 *    SVG), never from guessed sizes. When a side group is wider than a normal bond (a phenyl
 *    ring, an ester) the "*" bond is simply drawn longer so the bracket still crosses it and
 *    clears the group.
 *  - Nothing is returned unless the final picture passes the checks: no bracket touches an
 *    atom label or a bond other than its own, and the longer "*" bond runs through empty
 *    space. Otherwise the function returns an error instead of a wrong picture.
 */
import { Molecule } from "openchemlib";
import { parseSmiles, wildcardAtoms } from "../chem-core/parse";
import { analyzeRepeatUnit, type Analysis } from "./polymer-core";
import {
  fail,
  OCL_BOND_PX,
  SUBSCRIPT_PATTERN,
  STROKE,
  SERIF_PX,
  PAD_PX,
  GAP_PX,
  STUB_PX,
  CLEAR_PX,
  FONT_PX,
  GLYPH_WIDTH_EM,
  CANDIDATES_COMPARED,
  Pt,
} from "./polymer-draw-shared";
import {
  Candidate,
  Geometry,
  layoutWithoutStars,
  transform,
  toRad,
  diversify,
  rankPoses,
} from "./polymer-draw-pose";
import {
  Box,
  cross,
  pointSegDist,
  segmentsDistance,
  segmentHitsBox,
  EVENT_ELEMENT,
  atomCentres,
  Drawn,
  readDrawn,
  near,
  StarBond,
  starBond,
  withEndpoint,
  inkOf,
} from "./polymer-draw-svg";

export interface PolymerDrawOptions {
  /** Subscript after the right bracket. Default "n". 1–12 characters: letters, digits, . , + - ( ) */
  subscript?: string;
  /** SVG id (also used to scope the embedded CSS). Default "polymer-unit". */
  id?: string;
  /** Output size of one bond in px. Default 24 (openchemlib's own size). */
  bondLength?: number;
  /** Empty border around the drawing in px (before scaling). Default 12. */
  margin?: number;
}

export interface PolymerDrawing {
  svg: string;
  width: number;
  height: number;
  /** Bracket positions in SVG user units (the viewBox coordinate system). */
  geometry: { leftBracketX: number; rightBracketX: number; top: number; bottom: number };
}

interface Placed {
  svgBody: string;
  leftX: number;
  rightX: number;
  top: number;
  bottom: number;
  /** Everything drawn (structure, longer "*" bonds), before brackets and subscript. */
  ink: Box;
  /** How much longer than normal the two "*" bonds had to be drawn, in px. */
  extension: number;
  /** The right "*" bond as drawn: the subscript must stay clear of it. */
  rightStub: [Pt, Pt];
}

/** Draws one candidate orientation and returns it only if every geometric check passes. */
function attempt(mol: Molecule, geo: Geometry, cand: Candidate, id: string): Placed | null {
  const { x, y } = transform(geo, cand);
  const putStar = (star: number, nb: number, deg: number) => {
    x[star] = (x[nb] ?? 0) + Math.cos(toRad(deg));
    y[star] = (y[nb] ?? 0) + Math.sin(toRad(deg));
  };
  for (const [atom, deg] of cand.moves) {
    const nb = geo.terminal1.includes(atom) ? geo.nb1 : geo.nb2;
    x[atom] = (x[nb] ?? 0) + Math.cos(toRad(deg));
    y[atom] = (y[nb] ?? 0) + Math.sin(toRad(deg));
  }
  putStar(geo.star1, geo.nb1, cand.angle1);
  putStar(geo.star2, geo.nb2, cand.angle2);
  const n = mol.getAllAtoms();
  for (let i = 0; i < n; i++) {
    mol.setAtomX(i, (x[i] ?? 0) * geo.unit);
    mol.setAtomY(i, (y[i] ?? 0) * geo.unit);
  }

  let extX = 0;
  let extY = 0;
  for (let i = 0; i < n; i++) {
    extX = Math.max(extX, Math.abs(x[i] ?? 0));
    extY = Math.max(extY, Math.abs(y[i] ?? 0));
  }
  // Canvas generous enough that openchemlib never has to shrink the drawing.
  const raw = mol.toSVG(
    Math.ceil((2 * extX + 6) * OCL_BOND_PX + 200),
    Math.ceil((2 * extY + 6) * OCL_BOND_PX + 200),
    id,
    {
      autoCrop: false,
      noStereoProblem: true,
      suppressChiralText: true,
      suppressCIPParity: true,
      suppressESR: true,
    },
  );

  const centres = atomCentres(raw, id, n);
  if (!centres) return null;
  const c1 = centres[geo.star1];
  const c2 = centres[geo.star2];
  const cn1 = centres[geo.nb1];
  const cn2 = centres[geo.nb2];
  if (!c1 || !c2 || !cn1 || !cn2) return null;
  // Atom positions in the SVG are an exact uniform scaling of ours; verify instead of assuming.
  const sep = Math.hypot(
    ((x[geo.star2] ?? 0) - (x[geo.star1] ?? 0)) * geo.unit,
    ((y[geo.star2] ?? 0) - (y[geo.star1] ?? 0)) * geo.unit,
  );
  const scale = Math.hypot(c2[0] - c1[0], c2[1] - c1[1]) / sep;
  if (!Number.isFinite(scale) || Math.abs(scale * geo.unit - OCL_BOND_PX) > 0.5) return null;
  for (let i = 0; i < n; i++) {
    const c = centres[i];
    if (!c) return null;
    const ex = c1[0] + ((x[i] ?? 0) - (x[geo.star1] ?? 0)) * geo.unit * scale;
    const ey = c1[1] + ((y[i] ?? 0) - (y[geo.star1] ?? 0)) * geo.unit * scale;
    if (Math.abs(ex - c[0]) > 0.05 || Math.abs(ey - c[1]) > 0.05) return null;
  }

  const body = raw.replace(EVENT_ELEMENT, "");
  const drawn = readDrawn(body);
  if (!drawn) return null;
  const b1 = starBond(drawn, c1);
  const b2 = starBond(drawn, c2);
  if (!b1 || !b2 || b1.line === b2.line) return null;
  if (b1.dir[0] > -0.45 || b2.dir[0] < 0.45) return null;

  // Everything except the two "*" bonds: the part the brackets must enclose.
  const inner: Drawn = {
    lines: drawn.lines.filter((l) => l !== b1.line && l !== b2.line),
    texts: drawn.texts,
    polygonPoints: drawn.polygonPoints,
  };
  const innerInk = inkOf(inner, [b1.inner, b2.inner]);
  if (!innerInk) return null;

  // Bracket x: through the middle of a normal "*" bond, or further out when the structure is
  // wider than that. Then the "*" bond is lengthened so it still crosses the bracket.
  const leftX = Math.min(innerInk.left - GAP_PX, (b1.inner[0] + b1.outer[0]) / 2);
  const rightX = Math.max(innerInk.right + GAP_PX, (b2.inner[0] + b2.outer[0]) / 2);
  if (!(leftX < rightX)) return null;

  const reach = (b: StarBond, bx: number) => {
    const t = (bx - b.inner[0]) / b.dir[0];
    const crossing: Pt = [bx, b.inner[1] + b.dir[1] * t];
    const len = Math.max(b.length, t + STUB_PX);
    const end: Pt = [b.inner[0] + b.dir[0] * len, b.inner[1] + b.dir[1] * len];
    return { t, crossing, end };
  };
  const r1 = reach(b1, leftX);
  const r2 = reach(b2, rightX);
  if (!(r1.t > 0) || !(r2.t > 0)) return null;

  // The (possibly longer) "*" bonds must run through empty space.
  const starLines = [b1.line, b2.line];
  for (const [b, r, nbCentre] of [
    [b1, r1, cn1],
    [b2, r2, cn2],
  ] as const) {
    for (const l of drawn.lines) {
      if (starLines.includes(l)) continue;
      // Bonds of the neighbouring atom itself (a double bond is drawn as two offset lines, and a
      // labelled atom's bonds stop short of its centre) all start within a few px of its centre.
      const startsAtNeighbour = near(l.p, nbCentre, 9) || near(l.q, nbCentre, 9);
      if (startsAtNeighbour) {
        // Fine, but not at a sliver of an angle to the "*" bond.
        const far =
          Math.hypot(l.p[0] - nbCentre[0], l.p[1] - nbCentre[1]) >
          Math.hypot(l.q[0] - nbCentre[0], l.q[1] - nbCentre[1])
            ? l.p
            : l.q;
        const vx = far[0] - nbCentre[0];
        const vy = far[1] - nbCentre[1];
        const vl = Math.hypot(vx, vy) || 1;
        if (
          Math.abs(cross(vx / vl, vy / vl, b.dir[0], b.dir[1])) < 0.4 &&
          vx * b.dir[0] + vy * b.dir[1] > 0
        )
          return null;
        continue;
      }
      if (segmentsDistance(b.inner, r.end, l.p, l.q) < CLEAR_PX) return null;
    }
    for (const t of drawn.texts) {
      // The neighbouring atom's own label: the bond already stops short of it.
      if (Math.hypot(t.centre[0] - nbCentre[0], t.centre[1] - nbCentre[1]) <= 16) continue;
      if (segmentHitsBox(b.inner, r.end, t.box, CLEAR_PX)) return null;
    }
  }
  // Two "*" on the same atom start at the same point; their slots are already kept apart.
  const sameAtom = near(cn1, cn2, 1);
  if (!sameAtom && segmentsDistance(b1.inner, r1.end, b2.inner, r2.end) < CLEAR_PX) return null;

  // Bracket height: the whole structure plus padding, and always the crossing points.
  const top = Math.min(innerInk.top, r1.crossing[1], r2.crossing[1]) - PAD_PX;
  const bottom = Math.max(innerInk.bottom, r1.crossing[1], r2.crossing[1]) + PAD_PX;

  // Each bracket must touch no bond or label except its own "*" bond.
  for (const [bx, own] of [
    [leftX, b1.line],
    [rightX, b2.line],
  ] as const) {
    const a: Pt = [bx, top];
    const b: Pt = [bx, bottom];
    for (const l of drawn.lines) {
      if (l === own) continue;
      if (l === b1.line || l === b2.line) {
        // The other "*" bond (as lengthened) must stay clear of this bracket.
        const [from, to] = l === b1.line ? [b1.inner, r1.end] : [b2.inner, r2.end];
        if (segmentsDistance(a, b, from, to) < CLEAR_PX) return null;
        continue;
      }
      if (segmentsDistance(a, b, l.p, l.q) < CLEAR_PX) return null;
    }
    for (const t of drawn.texts) {
      if (segmentHitsBox(a, b, t.box, CLEAR_PX)) return null;
    }
    for (const p of drawn.polygonPoints) {
      if (pointSegDist(p, a, b) < CLEAR_PX) return null;
    }
  }

  // Apply the longer "*" bonds.
  const finalBody = body
    .replace(b1.line.tag, withEndpoint(b1.line, b1.outer, r1.end))
    .replace(b2.line.tag, withEndpoint(b2.line, b2.outer, r2.end));
  const finalDrawn = readDrawn(finalBody);
  const ink = finalDrawn ? inkOf(finalDrawn) : null;
  if (!ink) return null;
  const extension =
    Math.max(
      0,
      r1.end[0] === b1.outer[0] ? 0 : Math.hypot(r1.end[0] - b1.outer[0], r1.end[1] - b1.outer[1]),
    ) + Math.max(0, Math.hypot(r2.end[0] - b2.outer[0], r2.end[1] - b2.outer[1]));
  return {
    svgBody: finalBody,
    leftX,
    rightX,
    top,
    bottom,
    ink,
    extension,
    rightStub: [b2.inner, r2.end],
  };
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Draws a repeat unit (two "*" attachment points) between square brackets with a subscript.
 * Deterministic: the same input always gives the same SVG text.
 */
export function drawRepeatUnit(
  repeatUnit: string,
  options: PolymerDrawOptions = {},
): Analysis<PolymerDrawing> {
  const subscript = options.subscript ?? "n";
  if (!SUBSCRIPT_PATTERN.test(subscript))
    return fail(
      `subscript "${subscript}": use 1–12 characters from letters, digits and . , + - ( )`,
    );
  const id = options.id ?? "polymer-unit";
  if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(id)) return fail(`id "${id}" is not a valid SVG id`);
  const bondPx = options.bondLength ?? OCL_BOND_PX;
  if (!(bondPx >= 4 && bondPx <= 200)) return fail("bondLength must be between 4 and 200 px");
  const margin = options.margin ?? 12;
  if (!(margin >= 0 && margin <= 100)) return fail("margin must be between 0 and 100 px");

  const unit = analyzeRepeatUnit(repeatUnit);
  if (!unit.ok) return unit;

  const layout = layoutWithoutStars(repeatUnit);
  if (!layout.ok) return layout;
  const { geo } = layout;

  // The molecule that gets drawn keeps its "*" atoms, so the neighbouring atoms keep the right
  // hydrogen count (the nylon N must stay "NH", not become "NH2").
  let mol: Molecule;
  try {
    mol = parseSmiles(repeatUnit.trim());
    mol.setFragment(false);
    mol.stripStereoInformation();
  } catch (err) {
    return fail(`cannot read "${repeatUnit}": ${err instanceof Error ? err.message : err}`);
  }

  const ranked = rankPoses(geo);
  if (ranked.length === 0)
    return fail(`no orientation of "${repeatUnit}" lets both brackets cross their "*" bonds`);

  // The first few orientations that pass every check compete: a drawing that needs much longer
  // "*" bonds than normal is worse than a slightly taller one.
  let placed: Placed | null = null;
  let bestCost = Infinity;
  let found = 0;
  for (const cand of diversify(ranked)) {
    const p = attempt(mol, geo, cand, id);
    if (!p) continue;
    const cost = cand.score + (0.6 * p.extension) / OCL_BOND_PX;
    if (cost < bestCost - 1e-9) {
      bestCost = cost;
      placed = p;
    }
    if (++found >= CANDIDATES_COMPARED) break;
  }
  if (!placed)
    return fail(`could not place brackets around "${repeatUnit}" without touching atoms`);

  const { leftX, rightX, top, bottom, ink } = placed;
  const labelWidth = GLYPH_WIDTH_EM * FONT_PX * subscript.length;
  const subX = rightX + 4;
  // Normally just under the bracket's lower end; lower if the right "*" bond runs through there.
  let subY = bottom + 5;
  const subBox = (y: number): Box => ({
    left: subX,
    right: subX + labelWidth,
    top: y - 0.85 * FONT_PX,
    bottom: y + 0.25 * FONT_PX,
  });
  for (
    let i = 0;
    i < 6 && segmentHitsBox(placed.rightStub[0], placed.rightStub[1], subBox(subY), 2);
    i++
  )
    subY += 6;

  const minX = Math.min(ink.left, leftX - STROKE) - margin;
  const maxX = Math.max(ink.right, subX + labelWidth) + margin;
  const minY = Math.min(ink.top, top - STROKE) - margin;
  const maxY = Math.max(ink.bottom, bottom + STROKE, subY + 3) + margin;
  const vbW = maxX - minX;
  const vbH = maxY - minY;
  const k = bondPx / OCL_BOND_PX;

  const bracketAttrs = `fill="none" stroke="rgb(0,0,0)" stroke-width="${STROKE}" stroke-linejoin="miter"`;
  const leftPath = `M${r2(leftX + SERIF_PX)} ${r2(top)} H${r2(leftX)} V${r2(bottom)} H${r2(leftX + SERIF_PX)}`;
  const rightPath = `M${r2(rightX - SERIF_PX)} ${r2(top)} H${r2(rightX)} V${r2(bottom)} H${r2(rightX - SERIF_PX)}`;
  const extra =
    `  <path class="polymer-bracket" ${bracketAttrs} d="${leftPath}" />\n` +
    `  <path class="polymer-bracket" ${bracketAttrs} d="${rightPath}" />\n` +
    `  <text class="polymer-subscript" x="${r2(subX)}" y="${r2(subY)}" stroke="none" font-size="${FONT_PX}" font-style="italic" fill="rgb(0,0,0)">${subscript}</text>\n`;

  const head = /^<svg\b[^>]*>/.exec(placed.svgBody)?.[0];
  if (!head) return fail("unexpected SVG from the renderer");
  const newHead = head
    .replace(/\swidth="[^"]*"/, ` width="${r2(vbW * k)}px"`)
    .replace(/\sheight="[^"]*"/, ` height="${r2(vbH * k)}px"`)
    .replace(/\sviewBox="[^"]*"/, ` viewBox="${r2(minX)} ${r2(minY)} ${r2(vbW)} ${r2(vbH)}"`);
  const svg = placed.svgBody.replace(head, newHead).replace(/<\/svg>\s*$/, `${extra}</svg>\n`);

  return {
    ok: true,
    svg,
    width: r2(vbW * k),
    height: r2(vbH * k),
    geometry: {
      leftBracketX: r2(leftX),
      rightBracketX: r2(rightX),
      top: r2(top),
      bottom: r2(bottom),
    },
  };
}
