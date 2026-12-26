// Rock beds at a height (GU3e layers, renderer side): the mirror of the kernel's `ground::bed_at` (sse-surface
// ground.rs), so the bake's ledges, a wall's bands and the caves' undercuts and overhangs agree on which bed is hard at
// a height without shipping a column. Shared on purpose: any mesh that draws rock (clipmap, caves, arches) reads it.
// Pinned to the kernel's vectors in test/ground-beds.test.ts (ground_tests beds_match_their_vectors_and_tile_the_column).
import { low32, placeHash, unit24 } from "./place-noise.ts";

/** One bed of a place's rock layers. */
export interface Bed {
  /** Which bed, counted up from the datum's (negative below it). */
  index: number;
  /** Its base and top along the bedding, m. */
  base_m: number;
  top_m: number;
  /** 1 for a hard bed, 1 − contrast for a soft one. */
  hardness: number;
  /** The world's surface liquid dissolves it. */
  soluble: boolean;
}

/** A place's layering, from the ground character's channels (layer_dm, layer_contrast_pct, hard_share_pct, bed_soluble_pct, dip). */
export interface Layers {
  bed_m: number;
  contrast: number;
  hard_share: number;
  soluble_share: number;
  dip_deg: number;
  /** Heading the beds sink toward, radians from east, counter-clockwise. */
  dip_dir_rad: number;
}

const key = (seed: number, i: number, salt: number): number => placeHash(seed, low32(i), low32(Math.floor(i / 4294967296)), salt);

/**
 * The bed at stratigraphic height `s_m` (measured along the bedding: z up plus a·tan(dip) for a metres along the dip
 * heading) of a world seeded `seed` (the kernel's place seed, `place_seed` of its ground read).
 */
export function bedAt(seed: number, s_m: number, bed_m: number, contrast: number, hard_share: number, soluble_share: number): Bed {
  const edge = (i: number): number => (i + 0.35 * (unit24(key(seed, i, 1)) - 0.5)) * bed_m;
  let i = Math.floor(s_m / bed_m);
  if (s_m < edge(i)) i -= 1;
  else if (s_m >= edge(i + 1)) i += 1;
  const hard = unit24(key(seed, i, 2)) < hard_share;
  return { index: i, base_m: edge(i), top_m: edge(i + 1), hardness: hard ? 1 : 1 - contrast, soluble: unit24(key(seed, i, 3)) < soluble_share };
}

/** Stratigraphic height of a point `z_m` up and (east_m, north_m) across, for layers `l`. */
export function bedHeight(l: Layers, z_m: number, east_m: number, north_m: number): number {
  const along = east_m * Math.cos(l.dip_dir_rad) + north_m * Math.sin(l.dip_dir_rad);
  return z_m + along * Math.tan((l.dip_deg * Math.PI) / 180);
}

/** The bed at a point, for layers `l` (absent layers: unlayered ground, no bed). */
export function bedHere(seed: number, l: Layers | undefined, z_m: number, east_m: number, north_m: number): Bed | undefined {
  if (!l || !(l.bed_m > 0)) return undefined;
  return bedAt(seed, bedHeight(l, z_m, east_m, north_m), l.bed_m, l.contrast, l.hard_share, l.soluble_share);
}
