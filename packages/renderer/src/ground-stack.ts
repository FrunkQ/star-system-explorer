// The stack of fact levels between the globe and the fact floor (DN1, design SSE4-way-down-design.md section 3.1).
//
// The globe's picture goes to tile level 2 (1,024 samples a face). Below it, down to the kernel's fact floor (about
// 80 m on Mars, level 8), the ground round the point under the eye is a stack of levels, each one tile level finer
// than the one above and each a square of the kernel's own samples centred on that point. Which levels are live
// slides with the eye's height, so the stack is drawn while moving, from thousands of kilometres up to the floor;
// below the floor the baked ground (ground-clipmap.ts, GU2) takes over. This replaces the single deep patch read
// once the camera stopped (VP3 part 4).
//
// Rules this file keeps:
// - Facts only: every level is the kernel's tiles at one level, laid as composePatch lays them; nothing invented.
// - Stable: a level's centre is the point under the eye snapped to a quarter of that level's tile, so a level is
//   laid again only when the eye has moved a quarter tile at its level (5 km at the floor on Mars, 650 km at level 3).
// - Always a picture: a level not yet laid shows the level above it (the shader mixes coarse to fine).
// - Pure: no clock, no I/O. The reader (views/body finer-tiles.ts `nearStack`) fetches and lays.
import { directionFace, faceDirection, tilesNear, type GroundAsk, type PatchPicture, type TileKey } from "./texture-ladder.ts";

type V3 = [number, number, number];

/** At most this many fact levels live at once (design: about six from 2.5 km to 80 m on Mars). */
export const STACK_LEVELS = 6;
/** The coarsest fact level: the globe's own faces carry levels 0 to 2. */
export const STACK_TOP = 3;
/** A level's picture spans this many tiles of its level each way from its centre (a 256 square at 256 samples a tile). */
export const STACK_HALF_TILES = 0.5;
/** Texels along a level's edge, by tier: one texel a kernel sample on desktops, every other sample on phones. */
export const STACK_N = { high: 256, basic: 128 } as const;
/** Tiles a level needs at most (the 2 × 2 round its centre). */
export const STACK_TILES = 4;
/**
 * The finest live level has samples at or under this many screen pixels at the point under the eye. One level more
 * than the deep patch's 2: the shader fades a level in by its own size on screen, so a level asked for early fades
 * in rather than appearing.
 */
export const STACK_PX_PER_SAMPLE = 1;

/** One live level: its tile level, its snapped centre (a unit direction), and the tiles it is laid from. */
export interface StackLevel {
  level: number;
  centre: V3;
  /** The face's own grid directions at the centre (at right angles to it and to each other): the level's square lies along them. */
  east: V3;
  north: V3;
  /** Whole numbers naming the centre: (face, level, quarter-tile i, j). Same id, same picture. */
  id: string;
  keys: TileKey[];
}

/**
 * The ground under the eye (System True's GroundView): the point's direction and metres a screen pixel there, and,
 * while moving, the point's motion (a direction's rate of change, radians a second) and its speed over the ground.
 */
export type StackView = GroundAsk & { velocity?: readonly number[] | null; v_m_s?: number };

/**
 * The finest level whose samples are at or under STACK_PX_PER_SAMPLE pixels at the point under the eye, never past
 * the fact floor; below STACK_TOP when the globe's faces are fine enough.
 */
export function finestLevel(m_per_px: number, radius_m: number, samples: number, floor_level: number): number {
  if (!(m_per_px > 0) || !(radius_m > 0)) return 0;
  const spacing0 = (radius_m * (Math.PI / 2)) / samples;
  const want = m_per_px * STACK_PX_PER_SAMPLE;
  let l = 0;
  while (l < floor_level && spacing0 / 2 ** l > want) l++;
  return l;
}

/**
 * The centre of a level: the point snapped to a quarter of a tile on its own face, as a direction and an id, with
 * the face's grid directions there (so the level's square lies along the tiles and a 2 × 2 of them covers it).
 */
export function levelCentre(toward: readonly number[], level: number): { centre: V3; east: V3; north: V3; id: string } {
  const f = directionFace(toward);
  const q = 4 << level;
  const i = Math.max(0, Math.min(q, Math.round(((f.u + 1) / 2) * q)));
  const j = Math.max(0, Math.min(q, Math.round(((f.v + 1) / 2) * q)));
  const u = -1 + (2 * i) / q;
  const v = -1 + (2 * j) / q;
  const c = faceDirection(f.face, u, v);
  const h = 1e-4;
  const du = sub(faceDirection(f.face, u + h, v), faceDirection(f.face, u - h, v));
  const east = unit(along(du, c));
  const north: V3 = [c[1] * east[2] - c[2] * east[1], c[2] * east[0] - c[0] * east[2], c[0] * east[1] - c[1] * east[0]];
  return { centre: c, east, north, id: `${f.face}/${level}/${i}/${j}` };
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** `a` with its part along unit `c` taken out. */
const along = (a: V3, c: V3): V3 => {
  const k = a[0] * c[0] + a[1] * c[1] + a[2] * c[2];
  return [a[0] - k * c[0], a[1] - k * c[1], a[2] - k * c[2]];
};
const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * The live levels for a view, coarse to fine: from the finest the pixels want (capped at `finest_cap`, the fact floor
 * or a speed cap) up to STACK_LEVELS levels, none coarser than STACK_TOP. Empty while the globe's faces will do.
 */
export function stackPlan(view: StackView, radius_m: number, samples: number, finest_cap: number): StackLevel[] {
  const finest = finestLevel(view.m_per_px, radius_m, samples, finest_cap);
  if (finest < STACK_TOP) return [];
  const out: StackLevel[] = [];
  for (let L = Math.max(STACK_TOP, finest - STACK_LEVELS + 1); L <= finest; L++) {
    const c = levelCentre(view.toward, L);
    out.push({ level: L, ...c, keys: tilesNear(c.centre, L, STACK_TILES) });
  }
  return out;
}

/** The stack as drawn: one picture a slot, coarse to fine (a slot not yet laid is null), and a signature. */
export interface GroundStack {
  levels: (PatchPicture | null)[];
  signature: string;
}

/** The stack's signature from its pictures (a new picture in any slot changes it). */
export function stackSignature(levels: readonly (PatchPicture | null)[]): string {
  return levels.map((p) => (p ? `${p.level}:${p.signature}` : "-")).join("|");
}

/** Metres a level's sample spans (its tiles' spacing): a quarter of the way round over samples × 2^level. */
export function levelSpacing(level: number, radius_m: number, samples: number): number {
  return (radius_m * (Math.PI / 2)) / (samples * 2 ** level);
}

// ------------------------------------------------------------------ DN2: aim ahead and the speed cap (design 3.3, 3.3a)

/**
 * Share of the kernel's measured tile rate the moving stack may plan to use (the rest is headroom for the other
 * readers on the same worker, and for turning). A fudge row, "Way down: the speed cap".
 */
export const SPEED_CAP_SHARE = 0.6;

/**
 * Tiles a second the stack needs to keep every live level under the eye at speed `v_m_s` with its finest level
 * spaced `finest_m` (a level's square is two tiles wide and is laid again after the eye moves half a tile, so each
 * level wants about two new tiles every tile length travelled; the coarser levels add half as much again each, so
 * the whole stack about four times the finest level's crossing rate). Proportional to speed over height (3.3a).
 */
export function tilesWanted(v_m_s: number, finest_m: number, samples: number): number {
  if (!(v_m_s > 0) || !(finest_m > 0)) return 0;
  return (4 * v_m_s) / (samples * finest_m);
}

/**
 * The deepest level the stack may ask for while the eye moves at `v_m_s` (the speed cap): the finest whose tiles
 * the kernel can make in time at its measured `tiles_per_s`, with SPEED_CAP_SHARE of that rate. At rest (or with no
 * measure yet) there is no cap (30). Each level given up doubles the speed allowed.
 */
export function speedCap(v_m_s: number, radius_m: number, samples: number, tiles_per_s: number | null): number {
  if (!(v_m_s > 0) || !(tiles_per_s && tiles_per_s > 0)) return 30;
  const budget = tiles_per_s * SPEED_CAP_SHARE;
  let L = 30;
  while (L > STACK_TOP && tilesWanted(v_m_s, levelSpacing(L, radius_m, samples), samples) > budget) L--;
  return L;
}

/**
 * Where to centre the levels: the point under the eye moved on along its motion by `lead_s` seconds (the measured
 * time to make a level), so a level is laid where the eye will be when it is ready. `velocity` is the point's rate
 * of change as a direction (radians a second along the ground, any length), in the same frame as `toward`.
 */
export function aimAhead(toward: readonly number[], velocity: readonly number[] | null, lead_s: number): V3 {
  const t = toward as V3;
  if (!velocity || !(lead_s > 0)) return [t[0], t[1], t[2]];
  const p: V3 = [t[0] + velocity[0]! * lead_s, t[1] + velocity[1]! * lead_s, t[2] + velocity[2]! * lead_s];
  return unit(p);
}
