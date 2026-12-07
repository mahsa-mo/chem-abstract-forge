/** Shared constants and tiny types for the repeat-unit drawing modules (see polymer-draw.ts). */

export const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

/** openchemlib draws a bond 24 px long unless told otherwise. */
export const OCL_BOND_PX = 24;
export const SUBSCRIPT_PATTERN = /^[A-Za-z0-9.,+\-() ]{1,12}$/;
export const STROKE = 1.44;
export const SERIF_PX = 6;
/** Space between the drawing and the top/bottom end of a bracket. */
export const PAD_PX = 7;
/** Space between the drawing and a bracket's vertical line. */
export const GAP_PX = 7;
/** How far the "*" bond sticks out beyond its bracket. */
export const STUB_PX = 10;
/** Closest a bond or label may come to a bracket or to the extended "*" bond. */
export const CLEAR_PX = 3;
export const FONT_PX = 14;
/** Wide enough for the widest capital letters, so label checks err on the safe side. */
export const GLYPH_WIDTH_EM = 0.78;
export const MAX_RENDER_ATTEMPTS = 60;
/** Two orientations closer than this (same mirror image) count as the same family. */
export const DIVERSITY_DEG = 12;
/** Rotation search resolution; 2° keeps near-duplicate poses from crowding out different ones. */
export const POSE_STEP_DEG = 2;
/** How many valid orientations are compared before the best one is kept. */
export const CANDIDATES_COMPARED = 12;

export type Pt = readonly [number, number];
