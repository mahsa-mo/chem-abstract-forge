/** Repeat-unit drawing, part 1: layout and orientation search (see polymer-draw.ts). */
import { Molecule } from "openchemlib";
import { parseSmiles, wildcardAtoms } from "../chem-core/parse";
import { type Analysis } from "./polymer-core";
import { DIVERSITY_DEG, MAX_RENDER_ATTEMPTS, POSE_STEP_DEG, fail } from "./polymer-draw-shared";

export interface Pose {
  /** Rotation in degrees (0..359). */
  deg: number;
  flip: boolean;
}

export interface Candidate extends Pose {
  score: number;
  /** Direction of the left / right "*" bond in degrees (screen coordinates, y pointing down). */
  angle1: number;
  angle2: number;
  /** Terminal atoms (=O, -OH, -Cl ...) swung into another slot to make room for a "*" bond. */
  moves: Array<[atom: number, deg: number]>;
}

export interface Geometry {
  star1: number;
  star2: number;
  nb1: number;
  nb2: number;
  /** Atoms that are not "*". */
  inner: number[];
  /** Neighbours (other than "*") of the atoms the two "*" are bonded to. */
  around1: number[];
  around2: number[];
  /** The subset of those that carry no other atom (=O, -OH, -CH3, -Cl ...): free to swing around. */
  terminal1: number[];
  terminal2: number[];
  /** Layout of the structure WITHOUT the "*" atoms; "*" entries are NaN. */
  x0: number[];
  y0: number[];
  /** Bond length in molecule units. */
  unit: number;
}

// ---------------------------------------------------------------------------
// Layout and orientation
// ---------------------------------------------------------------------------

/**
 * Lays the structure out without its two "*" atoms. An "*" is only a direction; left in the
 * graph it would get a fixed slot from openchemlib, sometimes pointing straight down.
 */
export function layoutWithoutStars(repeatUnit: string): Analysis<{ geo: Geometry }> {
  let mol: Molecule;
  let stars: number[];
  try {
    mol = parseSmiles(repeatUnit.trim());
    stars = [...wildcardAtoms(mol)].sort((p, q) => p - q);
  } catch (err) {
    return fail(`cannot read "${repeatUnit}": ${err instanceof Error ? err.message : err}`);
  }
  const [star1, star2] = stars;
  if (star1 === undefined || star2 === undefined || stars.length !== 2)
    return fail("a repeat unit needs exactly two * atoms");
  for (const s of stars) {
    if (mol.getConnAtoms(s) !== 1) return fail('each "*" must be joined to exactly one atom');
  }
  const nb1 = mol.getConnAtom(star1, 0);
  const nb2 = mol.getConnAtom(star2, 0);
  if (nb1 === star2 || nb2 === star1) return fail('the two "*" must not be bonded to each other');
  const around = (nb: number) => {
    const out: number[] = [];
    for (let k = 0; k < mol.getConnAtoms(nb); k++) {
      const j = mol.getConnAtom(nb, k);
      if (j !== star1 && j !== star2) out.push(j);
    }
    return out;
  };
  const around1 = around(nb1);
  const around2 = around(nb2);
  const terminal1 = around1.filter((j) => mol.getConnAtoms(j) === 1);
  const terminal2 = around2.filter((j) => mol.getConnAtoms(j) === 1);

  const total = mol.getAllAtoms();
  try {
    const map = mol.deleteAtoms(stars);
    mol.setFragment(false);
    // A repeat unit has no defined tacticity here; unknown stereo centres must not be flagged.
    mol.stripStereoInformation();
    mol.inventCoordinates();
    const x0: number[] = [];
    const y0: number[] = [];
    const inner: number[] = [];
    for (let i = 0; i < total; i++) {
      const j = map[i] ?? -1;
      if (j < 0) {
        x0.push(Number.NaN);
        y0.push(Number.NaN);
      } else {
        x0.push(mol.getAtomX(j));
        y0.push(mol.getAtomY(j));
        inner.push(i);
      }
    }
    const unit = mol.getAverageBondLength(true) || 1;
    return {
      ok: true,
      geo: { star1, star2, nb1, nb2, inner, around1, around2, terminal1, terminal2, x0, y0, unit },
    };
  } catch (err) {
    return fail(`cannot lay out "${repeatUnit}": ${err instanceof Error ? err.message : err}`);
  }
}

export function transform(geo: Geometry, pose: Pose): { x: number[]; y: number[] } {
  const a = (pose.deg * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < geo.x0.length; i++) {
    const px = (geo.x0[i] ?? 0) / geo.unit;
    const py = (geo.y0[i] ?? 0) / geo.unit;
    const ry = px * sin + py * cos;
    x.push(px * cos - py * sin);
    y.push(pose.flip ? -ry : ry);
  }
  return { x, y };
}

export const angleDiff = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

/** Smallest angle between direction `deg` and any of `others`. */
export const clearance = (deg: number, others: number[]) =>
  others.length === 0 ? Infinity : Math.min(...others.map((o) => angleDiff(deg, o)));

export const toDeg = (rad: number) => (rad * 180) / Math.PI;
export const toRad = (deg: number) => (deg * Math.PI) / 180;

export const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

export interface StarPlan {
  angle: number;
  moves: Array<[atom: number, deg: number]>;
}

/**
 * Chooses the direction of one "*" bond and, where the atom carries terminal atoms (the O of a
 * C=O, the Cl of CHCl, the methyls of C(CH3)2), the slots those take.
 *
 * Terminal atoms can sit in any free slot, so the "*" bond takes the sideways slot that
 * continues the zigzag and the terminal atoms swing into the remaining room (the O pointing up,
 * the chain going on sideways). Chain neighbours never move. Returns null if no slot has at
 * least 55° of room to every other bond.
 */
export function planStar(
  nb: number,
  angles: Map<number, number>,
  around: number[],
  terminal: number[],
  range: [lo: number, hi: number],
  ideal: number[],
  avoid: number[],
): StarPlan | null {
  const [lo, hi] = range;
  const chain = [
    ...around.filter((j) => !terminal.includes(j)).map((j) => angles.get(j) ?? 0),
    ...avoid,
  ];
  let best: StarPlan | null = null;
  let bestKey: [number, number] | null = null;
  for (let star = lo; star <= hi; star++) {
    if (clearance(star, chain) < 55) continue;
    const placed = [...chain, star];
    const moves: Array<[number, number]> = [];
    for (const t of terminal) {
      let bestT = 0;
      let bestRoom = -1;
      for (let deg = -180; deg < 180; deg += 2) {
        const room = clearance(deg, placed);
        if (room > bestRoom + 1e-9) {
          bestRoom = room;
          bestT = deg;
        }
      }
      placed.push(bestT);
      moves.push([t, bestT]);
    }
    const room = Math.min(
      ...placed.map((p, i) =>
        clearance(
          p,
          placed.filter((_, k) => k !== i),
        ),
      ),
    );
    if (room < 55) continue;
    const dev = Math.min(...ideal.map((d) => angleDiff(star, d)));
    const key: [number, number] = [dev, -room];
    if (
      bestKey === null ||
      key[0] < bestKey[0] - 1e-9 ||
      (Math.abs(key[0] - bestKey[0]) <= 1e-9 && key[1] < bestKey[1])
    ) {
      bestKey = key;
      best = { angle: star, moves };
    }
  }
  return best;
}

/**
 * Coarse filter on atom centres, in bond lengths: both "*" bonds need a free slot that runs
 * sideways. Returns the candidate with its score (lower = better) or null. The real checks
 * happen later on the drawn picture.
 */
export function evaluatePose(geo: Geometry, pose: Pose): Candidate | null {
  const { x, y } = transform(geo, pose);
  const at = (a: number[], i: number) => a[i] ?? 0;
  const angles = new Map<number, number>();
  for (const [nb, list] of [
    [geo.nb1, geo.around1],
    [geo.nb2, geo.around2],
  ] as const) {
    for (const j of list)
      angles.set(j, toDeg(Math.atan2(at(y, j) - at(y, nb), at(x, j) - at(x, nb))));
  }

  const same = geo.nb1 === geo.nb2;
  const plan1 = planStar(
    geo.nb1,
    angles,
    geo.around1,
    same ? [] : geo.terminal1,
    [125, 235],
    [150, 210],
    [],
  );
  if (!plan1) return null;
  // Two "*" on the same atom must not share a slot.
  const plan2 = planStar(
    geo.nb2,
    angles,
    geo.around2,
    same ? [] : geo.terminal2,
    [-55, 55],
    [30, -30],
    same ? [plan1.angle] : [],
  );
  if (!plan2) return null;
  const angle1 = plan1.angle;
  const angle2 = plan2.angle;
  const moves = [...plan1.moves, ...plan2.moves];

  // Apply the swings to the positions used for the height score.
  for (const [atom, deg] of moves) {
    const nb = geo.terminal1.includes(atom) ? geo.nb1 : geo.nb2;
    x[atom] = at(x, nb) + Math.cos(toRad(deg));
    y[atom] = at(y, nb) + Math.sin(toRad(deg));
  }
  const sx1 = at(x, geo.nb1) + Math.cos(toRad(angle1));
  const sy1 = at(y, geo.nb1) + Math.sin(toRad(angle1));
  const sx2 = at(x, geo.nb2) + Math.cos(toRad(angle2));
  const sy2 = at(y, geo.nb2) + Math.sin(toRad(angle2));
  if (!(sx1 < sx2)) return null;

  let minY = Infinity;
  let maxY = -Infinity;
  for (const i of geo.inner) {
    minY = Math.min(minY, at(y, i));
    maxY = Math.max(maxY, at(y, i));
  }
  const tilt = Math.abs(Math.atan2(sy2 - sy1, sx2 - sx1));
  // A zigzag backbone leaves each atom at 30° from the horizontal.
  const offZigzag =
    (Math.min(Math.abs(angle1 - 150), Math.abs(angle1 - 210)) +
      Math.min(Math.abs(angle2 - 30), Math.abs(angle2 + 30))) /
    60;
  // Flatter is better, then a zigzag-like backbone, then a level one; the mirror image only breaks ties.
  const score = maxY - minY + 1.5 * offZigzag + 0.2 * tilt + (pose.flip ? 1e-3 : 0);
  return { ...pose, score, angle1, angle2, moves };
}

/** Keeps the best pose of each family: neighbouring rotations of the same mirror image are near-duplicates. */
export function diversify(ranked: Candidate[]): Candidate[] {
  const out: Candidate[] = [];
  for (const c of ranked) {
    if (out.some((o) => o.flip === c.flip && angleDiff(o.deg, c.deg) < DIVERSITY_DEG)) continue;
    out.push(c);
    if (out.length >= MAX_RENDER_ATTEMPTS) break;
  }
  return out;
}

export function rankPoses(geo: Geometry): Candidate[] {
  const out: Candidate[] = [];
  for (let deg = 0; deg < 360; deg += POSE_STEP_DEG) {
    for (const flip of [false, true]) {
      const c = evaluatePose(geo, { deg, flip });
      if (c) out.push(c);
    }
  }
  out.sort((a, b) => a.score - b.score || a.deg - b.deg || Number(a.flip) - Number(b.flip));
  return out;
}
