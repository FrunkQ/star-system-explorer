// Rocks and boulders on the baked ground (GU5, ground design 3.3): one scatter for anything that stands on the ground.
//
// How many and how big come from the kernel's ground character (GU3, `read_ground_character`): the share of ground
// under rocks k and the largest block, per kernel sample. The size law is Golombek and Rapp's (1997), the one the
// kernel itself uses: the share of ground under rocks wider than D is F(D) = k e^(−q D), q = 1.79 + 0.152 / k. Rocks
// narrower than ROCK_MIN_M are the material's own grain (GU4); everything wider is placed here.
//
// Where: rocks are drawn in size classes. Class c owns the cells of clipmap level c (node footprints on the cube face,
// keyed by whole numbers like every drawn detail, place-noise.ts) and holds rocks from a sixth to a third of a cell
// across, so a cell holds at most one rock. A cell keeps its rock when a keyed draw falls under the expected count
// there, worked from the law over the class's sizes: no neighbour search, the same answer on every device, stable as
// you walk up, and a draw the kernel repeats exactly to keep a named rock as a thing of its own (sse-surface rocks.rs, level `rock`).
//
// How drawn: every rock is stamped into the drawn ground's heights at each level with three nodes or more across it
// (fading in to six), like the landforms (ground-landforms.ts): never into the chain of levels, so the ground still
// weighs nothing over the kernel's. Because the stamp is part of what the GPU lifts, the ground's own horizon march
// (gpu-ground.ts) shades and shadows rocks with no shadow map. Near the eye, rocks wide enough to show a silhouette
// are also drawn as shapes (gpu-rocks.ts) from a shared set of generated rock shapes, sat on the stamp.
//
// Rock shape follows cause as a choice among shared shapes plus a roundness: fresh and steep ground breaks angular
// blocks, old ground wears them round. A stand-in rule: fudge register "Rocks: shape from age and slope".
import { mix32, low32, unit24 } from "./place-noise.ts";

/** Rocks narrower than this are the material's own grain (GU4's structure kit), m. */
export const ROCK_MIN_M = 0.05;
/** Pebbles go on down to this, m, by the same law, drawn as shapes alone and only near the eye (gpu-rocks.ts): no height is stamped, no kernel rock answers to one. */
export const PEBBLE_MIN_M = 0.003;
/** The smallest a class of this cell width holds: the pebbles' least, for a class wholly under the rocks'. */
const leastOf = (cell_m: number): number => (cell_m * CELL_HI <= ROCK_MIN_M ? PEBBLE_MIN_M : ROCK_MIN_M);
/** The most of its own width a rock stands up by (`rockOfCell`: an angular block at its tallest). */
export const ROCK_TALL = 0.55;
/** A class holds rocks from CELL_LO to CELL_HI of its cell across (at most one a cell). */
export const CELL_LO = 1 / 6;
export const CELL_HI = 1 / 3;
/** A rock joins a level's heights at this many nodes across, whole at twice it (as the landforms). */
export const STAMP_FROM_NODES = 3;
/** The salt that separates the rock draw from every other keyed draw on the same nodes. */
export const ROCK_SALT = 0x524f434b; // "ROCK"
/** The salt of the kernel sample a cell reads. */
const EDGE_SALT = 0x45444745; // "EDGE"
/** Shared rock shapes: four angular, four slabby, four rounded (gpu-rocks.ts makes them). */
export const ROCK_SHAPES = 12;

/** Golombek and Rapp's q for a rock share k. */
export const golombekQ = (k: number): number => 1.79 + 0.152 / k;

/** The share of ground under rocks wider than D (m), for rock share k: k e^(−q D). */
export function rockShareAbove(k: number, D: number): number {
  if (!(k > 0)) return 0;
  return k * Math.exp(-golombekQ(k) * D);
}

/** What the scatter needs to know about the ground under a cell (from the kernel's sample there). */
export interface RockGround {
  /** Share of ground under rocks (all sizes), 0 to 1; 0 or NaN: no rocks. */
  share: number;
  /** The largest block, m (rocks wider are not drawn). */
  max_m: number;
  /** 0 angular (fresh, steep) to 1 round (old, carried). */
  roundness: number;
}

/** One placed rock. Positions are level-0 node units on the site's cube face (node i's centre at i). */
export interface Rock {
  /** The key: class (cell level), cell i, j. */
  c: number;
  i: number;
  j: number;
  px: number;
  py: number;
  /** Its width as the kernel's law counts it (the diameter of a disc of its footprint), m. */
  d: number;
  /** Its long and short axes, m (a b = d², so its footprint is π d² / 4), and how far it stands above the ground, m. */
  a: number;
  b: number;
  h: number;
  /** Its long axis direction as an exact unit vector (cos, sin), and its profile's power (2 round, 4, 6 blocky). */
  cos: number;
  sin: number;
  p: 2 | 4 | 6;
  /** Which shared shape draws it near the eye. */
  shape: number;
}

/** A small table of exact unit vectors (integer pairs over their length), so a rock's facing needs no cos or sin. */
const DIRS: readonly (readonly [number, number])[] = (() => {
  const pairs: [number, number][] = [
    [1, 0], [4, 1], [2, 1], [4, 3], [1, 1], [3, 4], [1, 2], [1, 4],
    [0, 1], [-1, 4], [-1, 2], [-3, 4], [-1, 1], [-4, 3], [-2, 1], [-4, 1],
  ];
  return pairs.map(([a, b]) => {
    const l = Math.sqrt(a * a + b * b);
    return [a / l, b / l] as const;
  });
})();

/** Size classes worth drawing at a kernel spacing: cell levels whose rocks reach ROCK_MIN_M and no further than `upTo_m`. */
export function rockClasses(spacing_m: number, upTo_m: number, maxLevel = 24): number[] {
  const out: number[] = [];
  for (let c = 0; c <= maxLevel; c++) {
    const cell = spacing_m / 2 ** c;
    if (cell * CELL_HI <= ROCK_MIN_M) break;
    if (cell * CELL_LO <= upTo_m) out.push(c);
  }
  return out;
}

/** The pebble classes under a kernel spacing: cells too small for a rock of ROCK_MIN_M, down to PEBBLE_MIN_M. */
export function pebbleClasses(spacing_m: number): number[] {
  const out: number[] = [];
  for (let c = 0; c <= 31; c++) {
    const top = (spacing_m / 2 ** c) * CELL_HI;
    if (top <= PEBBLE_MIN_M) break;
    if (top <= ROCK_MIN_M) out.push(c);
  }
  return out;
}

/**
 * The expected number of rocks in one cell of class c (cell width `cell_m`): the share of ground under rocks of the
 * class's sizes (held between ROCK_MIN_M, or PEBBLE_MIN_M for a class of pebbles, and the largest block) over a rock's mean footprint (π/4 times the mean of
 * D² for D even over the class's range, as the draw places them), times the cell's area.
 */
export function rocksPerCell(g: RockGround, cell_m: number): number {
  if (!(g.share > 0) || !(g.max_m > 0)) return 0;
  const lo = Math.max(leastOf(cell_m), cell_m * CELL_LO);
  const hi = Math.min(g.max_m, cell_m * CELL_HI);
  if (!(hi > lo)) return 0;
  const area = rockShareAbove(g.share, lo) - rockShareAbove(g.share, hi);
  const meanD2 = (lo * lo + lo * hi + hi * hi) / 3;
  return (area / ((Math.PI / 4) * meanD2)) * cell_m * cell_m;
}

/** What one class's cells draw from over one kernel sample: the expected count a cell, the sizes, the roundness. */
export interface CellGround {
  lambda: number;
  lo: number;
  hi: number;
  roundness: number;
}

/** The class's numbers over a kernel sample (null: no rocks of this class there). */
export function cellGround(g: RockGround | null, cell_m: number): CellGround | null {
  if (!g) return null;
  const lambda = rocksPerCell(g, cell_m);
  if (!(lambda > 0)) return null;
  return { lambda, lo: Math.max(leastOf(cell_m), cell_m * CELL_LO), hi: Math.min(g.max_m, cell_m * CELL_HI), roundness: g.roundness };
}

/** The class's numbers under a cell centre (level-0 node units), for a class c of cell width `cell_m`. */
export type CellAt = (px: number, py: number, c: number, cell_m: number) => CellGround | null;

/** A CellAt from the kernel's samples (no caching; the clipmap keeps its own). */
export const cellsOf =
  (ground: (px: number, py: number) => RockGround | null): CellAt =>
  (px, py, _c, cell_m) =>
    cellGround(ground(px, py), cell_m);

/**
 * The keyed rock of one cell, or null. `ground` gives the kernel's sample under a point (level-0 node units). Only
 * whole numbers go into the draw: the body's seed, the face, the class, the cell (a test holds this to the hash).
 */
export function rockAt(seed: number, face: number, c: number, i: number, j: number, cell_m: number, ground: (px: number, py: number) => RockGround | null): Rock | null {
  return rockOfCell(seed, face, c, i, j, cell_m, cellsOf(ground));
}

/** How many cells aside a cell looks for its kernel sample: whole numbers, from half a sample back to half a sample on. */
export function cellAside(face: number, c: number, i: number, j: number): [number, number] {
  let h = mix32((EDGE_SALT ^ 0x9e3779b9) >>> 0);
  h = mix32((h ^ face) >>> 0);
  h = mix32((h ^ c) >>> 0);
  h = mix32((h ^ low32(i)) >>> 0);
  h = mix32((h ^ low32(j)) >>> 0);
  const n = 2 ** c;
  const half = Math.floor(n / 2);
  return [(h & (n - 1)) - half, (mix32((h ^ 1) >>> 0) & (n - 1)) - half];
}

/** The keyed rock of one cell from a CellAt, or null. */
export function rockOfCell(seed: number, face: number, c: number, i: number, j: number, cell_m: number, cells: CellAt): Rock | null {
  const sc = 2 ** c;
  // The kernel's sample near the cell's centre (level-0 node units), each cell looking up to half a sample aside: over
  // many cells the ground turns evenly from one sample to the next, so a field of rocks thins out instead of ending on
  // a line. The kernel's copy (rocks.rs RockCell::of) reads the same one.
  const [di, dj] = cellAside(face, c, i, j);
  const g = cells((i + di) / sc, (j + dj) / sc, c, cell_m);
  if (!g) return null;
  const lambda = g.lambda;
  let h = mix32((mix32((seed ^ 0x9e3779b9) >>> 0) ^ ROCK_SALT) >>> 0);
  h = mix32((h ^ face) >>> 0);
  h = mix32((h ^ c) >>> 0);
  h = mix32((h ^ low32(i)) >>> 0);
  h = mix32((h ^ low32(j)) >>> 0);
  if (unit24(h) >= lambda) return null;
  const h1 = mix32((h ^ 1) >>> 0);
  const h2 = mix32((h ^ 2) >>> 0);
  const h3 = mix32((h ^ 3) >>> 0);
  const lo = g.lo;
  const hi = g.hi;
  // Even over the class's sizes (the count above is worked for this draw).
  const d = lo + (hi - lo) * unit24(h1);
  // Anywhere in the cell (a rock may lean over its neighbour's edge; the stamp looks one cell round).
  const px = (i + unit24(h2) - 0.5) / sc;
  const py = (j + unit24(h3) - 0.5) / sc;
  const r = Math.max(0, Math.min(1, g.roundness));
  // Shape group: angular, slabby or round, more often round on old ground (a stand-in, fudge register).
  const u = (h1 & 0xff) / 256;
  const group = u < (1 - r) * 0.6 ? 0 : u < (1 - r) * 0.6 + 0.25 ? 1 : 2;
  const shape = group * 4 + ((h2 & 0x3) >>> 0);
  const flat = ((h3 & 0xff) + 0.5) / 256;
  // Short over long axis; the axes keep the footprint the law counted (a b = d²).
  const e = Math.sqrt(group === 1 ? 0.55 + 0.3 * flat : 0.7 + 0.3 * flat);
  const a = d / e;
  const b = d * e;
  // How far it stands up: slabs lie low, round rocks sit half sunk, angular blocks stand (a share of the width).
  const stand = group === 1 ? 0.22 : group === 2 ? 0.32 : 0.4;
  const hgt = d * (stand + 0.15 * (((h3 >>> 8) & 0xff) / 256));
  const [cs, sn] = DIRS[(h2 >>> 4) & 0xf]!;
  return { c, i, j, px, py, d, a, b, h: hgt, cos: cs, sin: sn, p: group === 2 ? 2 : group === 1 ? 4 : 6, shape };
}

/** How far a rock stands above the ground at a point (x, y in metres along its long and short axes from its centre). */
export function rockProfile(r: Rock, x: number, y: number): number {
  const u = (2 * x) / r.a;
  const v = (2 * y) / r.b;
  const u2 = u * u;
  const v2 = v * v;
  const s = r.p === 2 ? u2 + v2 : r.p === 4 ? u2 * u2 + v2 * v2 : u2 * u2 * u2 + v2 * v2 * v2;
  if (s >= 1) return 0;
  return r.h * Math.sqrt(1 - s);
}

/** How much of a rock a level draws (0 below STAMP_FROM_NODES nodes across, 1 from twice it). */
export function stampWeight(d_m: number, spacing_m: number): number {
  const nodes = d_m / spacing_m;
  return Math.max(0, Math.min(1, (nodes - STAMP_FROM_NODES) / STAMP_FROM_NODES));
}

/** The cells of class c over a rectangle of level-0 node units, grown by one cell (a rock may lean over its edge). */
export function cellsOver(c: number, x0: number, y0: number, x1: number, y1: number): { i0: number; j0: number; i1: number; j1: number } {
  const sc = 2 ** c;
  return { i0: Math.floor(x0 * sc) - 1, j0: Math.floor(y0 * sc) - 1, i1: Math.ceil(x1 * sc) + 1, j1: Math.ceil(y1 * sc) + 1 };
}

/** The rocks of every class whose cells overlap a rectangle of level-0 node units (grown by one cell). */
export function rocksIn(seed: number, face: number, classes: readonly number[], spacing_m: number, x0: number, y0: number, x1: number, y1: number, ground: CellAt | ((px: number, py: number) => RockGround | null), out: Rock[] = []): Rock[] {
  const cells: CellAt = ground.length >= 3 ? (ground as CellAt) : cellsOf(ground as (px: number, py: number) => RockGround | null);
  for (const c of classes) {
    const cell = spacing_m / 2 ** c;
    const { i0, j0, i1, j1 } = cellsOver(c, x0, y0, x1, y1);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const r = rockOfCell(seed, face, c, i, j, cell, cells);
        if (r) out.push(r);
      }
  }
  return out;
}

/**
 * The share of ground the scatter covers in a square of level-0 node units (each rock's footprint π a b / 4), for
 * checking the draw against the kernel's law: over a wide square it is the kernel's share between ROCK_MIN_M and the
 * largest block, to within the scatter's chance.
 */
export function coveredShare(rocks: readonly Rock[], spacing_m: number, x0: number, y0: number, x1: number, y1: number): number {
  let a = 0;
  for (const r of rocks) if (r.px >= x0 && r.px < x1 && r.py >= y0 && r.py < y1) a += (Math.PI / 4) * r.a * r.b;
  return a / ((x1 - x0) * (y1 - y0) * spacing_m * spacing_m);
}
