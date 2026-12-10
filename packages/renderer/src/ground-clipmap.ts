// The baked ground (GU2, design SSE4-ground-up-close-design.md section 3.2): nested square levels round the eye, each
// half the spacing of the one above, from the kernel's own samples (its fact floor, about 80 m) down to about 2 cm.
// Level 0 is the kernel's ground, sample for sample. Each finer level is baked from the one above: the parent smoothed
// to twice the size (Catmull-Rom at the half points, whose weights -1/16, 9/16 are exact in binary) plus that level's
// own detail, a zero-mean bump per node keyed to its place by whole numbers (place-noise.ts).
//
// Rules this file keeps (design 3, house rules):
// - Keyed to place: a node is (face, level, i, j) on the cube face; its value is a pure function of the kernel's
//   samples and that key, worked in additions and multiplications (the one power, a level's size factor, is worked
//   once). The same node has the same value bit for bit whichever way the eye walked up; the bake order cannot change
//   it (a test).
// - Never moves a fact: each level's detail weighs exactly nothing over every parent node's footprint (the lifting
//   scheme's update step), so the drawn ground read back level by level to the kernel's spacing is the kernel's
//   ground, to within the smoothing's own few centimetres, however rough the bumps (a test).
// - A missing number draws nothing: no roughness, no detail.
// - Statistics are facts; the particular bump is not. Nothing in play reads this ground; the walk follows it.
//
// Memory: one float per node per level on the processor (doubles while baking) and on the GPU (32-bit, minus a base
// per level so a 2 cm bump keeps its precision 5 km up). The mesh is one small grid drawn again for every level
// (gpu-ground.ts), so the triangles cost no memory of their own.
import { cubeDirection as direction, type SurfaceTile } from "../../ui-contract/src/index.ts";
import { groundColours, siteFrame } from "./surface-patch.ts";
import { bump, low32, mix32 } from "./place-noise.ts";
import { LandformStamps, NONE16, NONE8, type GroundCharacterTile, type Landform } from "./ground-landforms.ts";
import { RiverCarves, type River } from "./ground-rivers.ts";

type V3 = [number, number, number];

/**
 * What the ground is like below the fact floor, per place (the kernel's ground character, GU3's
 * `read_ground_character`, field names agreed with that thread). Every field is optional: absent or NaN draws nothing.
 * GU2 reads `roughness_m` and `hurst`; the rest are named so later packages (GU4 materials, GU5 rocks) read the same.
 */
export interface GroundDetail {
  /** Height spread at the fact floor, m (root mean square). */
  roughness_m?: number;
  /** How fast bumps shrink with size: amplitude ∝ size^hurst (0.5 rough at every size, 1 smooth when small). */
  hurst?: number;
  loose_m?: number;
  rock_share?: number;
  rock_max_m?: number;
  crater_density?: number;
  crater_slope?: number;
  bedform?: { kind: "ripples" | "dunes" | "sastrugi"; wavelength_m: number; dir_rad: number };
  crack_m?: number;
  crack_kind?: string;
  grain_m?: number;
  swing_k?: number;
  rill_per_km?: number;
}

// tan² of the angles used, written out so the bake never calls a transcendental function (exact on every device).
const TAN2_30 = 1 / 3;
const TAN2_34 = 0.4549617392929703;
const TAN2_35 = 0.49029059656570206;

/**
 * Per material (globe.ts MATERIALS order: basalt, granite, regolith, ice, sediment, lava, cloud, organic sediment,
 * carbon), when no ground character says otherwise: the Hurst exponent of its bumps, and the angle of repose of a
 * loose top layer (degrees; 0 for rock that stands at any angle). Stand-ins, fudge register "Baked ground: shape
 * numbers by material": Shepard et al. 2001 find Hurst exponents of 0.5 to 0.9 over natural terrain, lowest on fresh
 * lava; loose grains rest at about 30 to 40 degrees (lunar soil, sand).
 */
export const MATERIAL_SHAPE: readonly { hurst: number; repose_deg: number; repose_tan2: number }[] = [
  { hurst: 0.7, repose_deg: 0, repose_tan2: 0 },
  { hurst: 0.7, repose_deg: 0, repose_tan2: 0 },
  { hurst: 0.85, repose_deg: 35, repose_tan2: TAN2_35 },
  { hurst: 0.75, repose_deg: 0, repose_tan2: 0 },
  { hurst: 0.85, repose_deg: 34, repose_tan2: TAN2_34 },
  { hurst: 0.55, repose_deg: 0, repose_tan2: 0 },
  { hurst: 0.8, repose_deg: 0, repose_tan2: 0 },
  { hurst: 0.85, repose_deg: 30, repose_tan2: TAN2_30 },
  { hurst: 0.8, repose_deg: 30, repose_tan2: TAN2_30 },
];

/**
 * Slope-damped detail: fine bumps are added less where the ground is already steep, by 1 / (1 + (slope / tan θ)²),
 * θ this angle. Plain fractal noise looks like crumpled paper; this one rule gives worn ridges and smooth valley
 * floors with no erosion run. A picture choice, fudge register "Baked ground: slope-damped detail".
 */
export const SLOPE_DAMP_DEG = 30;
const SLOPE_DAMP_TAN2 = TAN2_30;
/**
 * The largest bump at the first level below the floor, as a share of the kernel's spacing: a quarter, so a bump's
 * flanks stay under about 45 degrees. The kernel's per-sample roughness decides below that; on a real world's
 * mountains it is the measured map's own fill (L7), about 11 m at Everest's 76 m floor, which the old 5% cap (the
 * site judge's decoration cap) cut to 3.8 m and drew as flat slabs. Fudge register "Baked ground: first bump cap".
 */
export const FIRST_BUMP_CAP = 0.25;

/** The three drawing tiers' settings (design 3.2, 7): nodes a side per level (odd, so edges sit on parent nodes), finest spacing, triangle aim. */
export const CLIPMAP_TIERS = {
  ultra: { n: 255, finest_m: 0.02 },
  high: { n: 159, finest_m: 0.02 },
  basic: { n: 95, finest_m: 0.1 },
} as const;
export type ClipmapTier = keyof typeof CLIPMAP_TIERS;
/** How hard each tier works the GPU's vertex stage (gpu-ground.ts): steps toward the sun, and steps each of four ways for how much sky a point sees. */
export const GROUND_MARCH = { ultra: { sun: 14, sky: 4 }, high: { sun: 8, sky: 3 }, basic: { sun: 5, sky: 0 } } as const;

/** The tier for a TrueRun plan tier ("gpu-ultra", "gpu-high", "gpu-basic", "still"). */
export function clipmapTier(planTier: string): ClipmapTier {
  return planTier.includes("ultra") || planTier === "still" ? "ultra" : planTier.includes("high") ? "high" : "basic";
}

/** How many levels reach `finest_m` from the kernel's spacing (level 0 included), at most 16. */
export function levelCount(spacing_m: number, finest_m: number): number {
  let k = 1;
  while (k < 16 && spacing_m / 2 ** (k - 1) > finest_m * 1.5) k++;
  return k;
}

/** Triangles and bytes a tier's clipmap costs (each level's grid drawn once; heights 4 bytes a node a level, colour 16 bytes a node at level 0). */
export function clipmapBudget(tier: ClipmapTier, spacing_m: number): { levels: number; n: number; triangles: number; bytes: number; finest_m: number } {
  const { n, finest_m } = CLIPMAP_TIERS[tier];
  const levels = levelCount(spacing_m, finest_m);
  const triangles = levels * (n - 1) * (n - 1) * 2;
  const grid = n * n * 2 * 4 + (n - 1) * (n - 1) * 6 * 4;
  return { levels, n, triangles, bytes: levels * n * n * 4 + n * n * 16 + grid, finest_m: spacing_m / 2 ** (levels - 1) };
}

/** What the clipmap is baked from. */
export interface ClipmapSetup {
  /** The body's seed (place-noise.ts `seedOf` of its address). */
  seed: number;
  /** The kernel's tiles at `level`, round the site (more than the level-0 square needs; missing ones are filled from `beyond`). */
  tiles: readonly SurfaceTile[];
  /** The kernel tile level of level 0 (its spacing is the fact floor). */
  level: number;
  samples: number;
  /** The kernel's sample spacing at that level, m. */
  spacing_m: number;
  radius_m: number;
  site: { lat: number; lon: number };
  /** Nodes a side (odd). */
  n: number;
  /** Levels, level 0 included. */
  levels: number;
  /** The sea's level, m (cover sits at it). */
  sea_m?: number;
  /** Raise or lower along a direction (a lumpy small body's shape over its mean radius, as readPatch's `lump`). */
  lump?: (d: V3) => number;
  /** The ground where no tile was given: height (m), cover, material, albedo. */
  beyond: (d: V3) => { z: number; cover: number; material: number; albedo: number };
  /** The ground's character for the whole site: what a node with no `character` tile over it draws from. */
  detail: GroundDetail;
  /**
   * The kernel's ground character per sample (`read_ground_character`'s tiles at `level`, unpacked): each level-0 node
   * draws its bumps from its own sample's roughness at the floor and Hurst exponent. Where a tile says none (under a
   * liquid), nothing finer is drawn; where no tile was read, `detail` stands in.
   */
  character?: readonly GroundCharacterTile[];
  /** The landform table's features round the site below the fact floor (`read_ground_character`'s site), stamped on what is drawn. */
  landforms?: readonly Landform[];
  /** The kernel's rivers round the site (the same read's `rivers`): their channels carved into what is drawn. */
  rivers?: readonly River[];
  /** How far from the site the levels may centre, m (the walk's reach; a descent far off sees the site's ground). */
  reach_m?: number;
  /**
   * Kernel facts cut into the drawn ground after the bake (lava tube openings, TRUE6): boxes in local metres, and how
   * far the ground falls at a point. Applied to what is drawn and walked on, never to the chain of levels.
   */
  cut?: { boxes: readonly (readonly [number, number, number, number])[]; at: (x: number, y: number) => number };
}

/** One level: its origin node, its nodes (toroidal by node number mod n), and whether it changed since last drawn. */
export interface Level {
  k: number;
  /** Node number of the lower-left corner, on the cube face at this level (whole numbers). */
  ox: number;
  oy: number;
  /** Heights, m above the datum, toroidal: node (i, j) at ((j mod n) * n + (i mod n)). */
  h: Float64Array;
  /** The landforms' stamp on each node, m (drawn and walked on; never read by the next level's bake). */
  lf: Float32Array;
  /** Whether this level holds anything yet. */
  filled: boolean;
  /** Bumped whenever nodes change (the GPU re-uploads the level). */
  version: number;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

export class GroundClipmap {
  readonly s: ClipmapSetup;
  readonly face: number;
  /** Kernel samples across the face at level 0. */
  readonly N0: number;
  readonly levels: Level[];
  /** Level 0's look per node (toroidal like its heights): linear reflectance r, g, b and 1 where a liquid covers it. */
  readonly look: Float32Array;
  /** Level 0's material per node (MATERIALS index) and its surface age bucket (seeds the bumps: renewed ground, new bumps). */
  readonly material: Uint8Array;
  readonly era: Uint8Array;
  /** Level 0's first bump size per node, m (the floor's roughness, capped), and its Hurst exponent in hundredths. */
  readonly first: Float64Array;
  readonly hurstPct: Uint8Array;
  /** The landforms as stamps (null: none read). */
  readonly stamps: LandformStamps | null;
  /** The rivers' channels as carves (null: none read). */
  readonly carves: RiverCarves | null;
  private charByKey = new Map<string, GroundCharacterTile>();
  readonly frame: ReturnType<typeof siteFrame>;
  private byKey = new Map<string, SurfaceTile>();
  /** How many nodes were baked in total (for measuring). */
  baked = 0;

  constructor(setup: ClipmapSetup) {
    if (setup.n % 2 !== 1) throw new Error("clipmap nodes a side must be odd");
    this.s = setup;
    for (const t of setup.tiles) this.byKey.set(`${t.key.face}/${t.key.level}/${t.key.x}/${t.key.y}`, t);
    for (const t of setup.character ?? []) if (t.samples === setup.samples) this.charByKey.set(`${t.key.face}/${t.key.level}/${t.key.x}/${t.key.y}`, t);
    this.frame = siteFrame(setup.site.lat, setup.site.lon);
    this.face = faceOfDir(this.frame.up).face;
    this.N0 = 2 ** setup.level * setup.samples;
    const nn = setup.n * setup.n;
    this.levels = Array.from({ length: setup.levels }, (_, k) => ({ k, ox: 0, oy: 0, h: new Float64Array(nn), lf: new Float32Array(nn), filled: false, version: 0 }));
    this.look = new Float32Array(nn * 4);
    this.material = new Uint8Array(nn);
    this.era = new Uint8Array(nn);
    this.first = new Float64Array(nn);
    this.hurstPct = new Uint8Array(nn);
    this.stamps = setup.landforms?.length
      ? new LandformStamps(
          setup.landforms,
          (d) => {
            const { u, v } = faceCoords(this.face, d);
            return [((u + 1) / 2) * this.N0 - 0.5, ((v + 1) / 2) * this.N0 - 0.5];
          },
          (px, py) => this.localOfNode(px, py),
        )
      : null;
    this.carves = setup.rivers?.length
      ? new RiverCarves(
          setup.rivers,
          (d) => {
            const { u, v } = faceCoords(this.face, d);
            return [((u + 1) / 2) * this.N0 - 0.5, ((v + 1) / 2) * this.N0 - 0.5];
          },
          (px, py) => this.localOfNode(px, py),
        )
      : null;
  }

  /** Spacing of level k, m (nominal: the kernel's spacing halved k times). */
  spacing(k: number): number {
    return this.s.spacing_m / 2 ** k;
  }

  /** A local point (m east, north of the site) in level-0 node units on the site's face (node i's centre at i). */
  nodeOfLocal(x: number, y: number): [number, number] {
    const f = this.frame;
    const R = this.s.radius_m;
    const d: V3 = [f.up[0] + (x / R) * f.east[0] + (y / R) * f.north[0], f.up[1] + (x / R) * f.east[1] + (y / R) * f.north[1], f.up[2] + (x / R) * f.east[2] + (y / R) * f.north[2]];
    const { u, v } = faceCoords(this.face, d);
    return [((u + 1) / 2) * this.N0 - 0.5, ((v + 1) / 2) * this.N0 - 0.5];
  }

  /** The direction of a point given in level-0 node units on the site's face (beyond the face edge too). */
  dirOfNode(px: number, py: number): V3 {
    return direction(this.face, ((px + 0.5) / this.N0) * 2 - 1, ((py + 0.5) / this.N0) * 2 - 1);
  }

  /** A point in level-0 node units, in the site's local frame (m east, north: the tangent plane's own projection). */
  localOfNode(px: number, py: number): [number, number] {
    const d = this.dirOfNode(px, py);
    const f = this.frame;
    const R = this.s.radius_m;
    const up = d[0] * f.up[0] + d[1] * f.up[1] + d[2] * f.up[2];
    return [(R * (d[0] * f.east[0] + d[1] * f.east[1] + d[2] * f.east[2])) / up, (R * (d[0] * f.north[0] + d[1] * f.north[1] + d[2] * f.north[2])) / up];
  }

  /**
   * Centre the levels on the eye (m east, north of the site; held within `reach_m` of it) and bake the nodes newly
   * uncovered, coarse to fine. Levels finer than `finest` are left as they are (not drawn while the eye is high). A
   * level that needs a whole new fill once `budget` nodes are already baked in this call waits for a later call, with
   * every level finer than it: the coarser ground shows meanwhile (a fast picture first, sharpening over a few
   * frames). At least one whole level is baked a call. Returns the nodes baked.
   */
  update(eye_x: number, eye_y: number, finest = this.levels.length - 1, budget = Infinity): number {
    const before = this.baked;
    const reach = this.s.reach_m ?? Infinity;
    const [ex, ey] = this.nodeOfLocal(Math.max(-reach, Math.min(reach, eye_x)), Math.max(-reach, Math.min(reach, eye_y)));
    const n = this.s.n;
    const half = (n - 1) / 2;
    for (let k = 0; k < this.levels.length; k++) {
      const L = this.levels[k]!;
      if (k > finest) continue;
      const sc = 2 ** k;
      // Origins on even nodes, so each edge (n odd) falls on the parent's nodes; level 0 too, so all levels nest.
      const ox = 2 * Math.round((ex * sc - half) / 2);
      const oy = 2 * Math.round((ey * sc - half) / 2);
      if (L.filled && ox === L.ox && oy === L.oy) continue;
      const overlap = L.filled && Math.abs(ox - L.ox) < n && Math.abs(oy - L.oy) < n;
      if (!overlap && this.baked - before > 0 && n * n > budget - (this.baked - before)) {
        // Not this call: this level and every finer one wait (a finer level reads its parent's current nodes).
        for (let q = k; q < this.levels.length; q++) this.levels[q]!.filled = false;
        break;
      }
      const rects: [number, number, number, number][] = [];
      if (!overlap) rects.push([ox, oy, ox + n - 1, oy + n - 1]);
      else {
        // Columns newly uncovered (every row), then rows newly uncovered (the columns kept).
        if (ox < L.ox) rects.push([ox, oy, L.ox - 1, oy + n - 1]);
        if (ox > L.ox) rects.push([L.ox + n, oy, ox + n - 1, oy + n - 1]);
        const kx0 = Math.max(ox, L.ox);
        const kx1 = Math.min(ox, L.ox) + n - 1;
        if (oy < L.oy) rects.push([kx0, oy, kx1, L.oy - 1]);
        if (oy > L.oy) rects.push([kx0, L.oy + n, kx1, oy + n - 1]);
      }
      L.ox = ox;
      L.oy = oy;
      for (const [x0, y0, x1, y1] of rects) {
        if (k === 0) {
          for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) this.bakeKernel(i, j);
        } else this.bakeRect(L, x0, y0, x1, y1);
        // What is drawn on top of the chain: the landforms stamped, then the rivers' channels carved through them.
        if (this.stamps || this.carves) {
          if (this.stamps && k > 0) this.stamps.stamp(L.lf, n, k, this.spacing(k), x0, y0, x1, y1);
          else for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) L.lf[mod(j, n) * n + mod(i, n)] = 0;
          this.carves?.carve(L.h, L.lf, n, k, this.spacing(k), x0, y0, x1, y1);
        }
      }
      L.filled = true;
      L.version++;
      // A node a level keeps is still its own value: every node is a pure function of the kernel's samples and its key.
    }
    return this.baked - before;
  }

  /** Whether every level up to `finest` is baked and current. */
  ready(finest = this.levels.length - 1): boolean {
    return this.levels.slice(0, finest + 1).every((l) => l.filled);
  }

  /** Level 0: the kernel's own sample at node (i, j); where no tile was given, from `beyond`. */
  private bakeKernel(i: number, j: number) {
    const s = this.s;
    const S = s.samples;
    const n = s.n;
    const q = mod(j, n) * n + mod(i, n);
    let z: number, cover: number, material: number, albedo: number, age = 0;
    let rough = s.detail.roughness_m !== undefined && s.detail.roughness_m > 0 ? s.detail.roughness_m : 0;
    let hurst = Number.isFinite(s.detail.hurst) ? Math.round(s.detail.hurst! * 100) : -1;
    const inFace = i >= 0 && j >= 0 && i < this.N0 && j < this.N0;
    const t = inFace ? this.byKey.get(`${this.face}/${s.level}/${Math.floor(i / S)}/${Math.floor(j / S)}`) : undefined;
    const d = s.lump ? this.dirOfNode(i, j) : null;
    if (t) {
      const a = (j - Math.floor(j / S) * S) * S + (i - Math.floor(i / S) * S);
      z = t.elevation_dm[a]! / 10;
      cover = t.cover[a]!;
      material = t.material[a]!;
      albedo = t.albedo[a]! / 1000;
      age = t.surface_age_myr[a] ?? 0;
      const g = this.charByKey.get(`${this.face}/${s.level}/${Math.floor(i / S)}/${Math.floor(j / S)}`);
      const gr = g?.channels.roughness_mm?.[a];
      if (g && gr !== undefined) {
        // The kernel's own number for this sample: none (under a liquid) draws nothing.
        rough = gr === NONE16 ? 0 : gr / 1000;
        const gh = g.channels.hurst_pct?.[a];
        hurst = gh === undefined || gh === NONE8 ? -1 : gh;
      }
    } else {
      const b = s.beyond(d ?? this.dirOfNode(i, j));
      z = b.z;
      cover = b.cover;
      material = b.material;
      albedo = b.albedo;
    }
    if (d && s.lump) z += (s.lump(d) - 1) * s.radius_m;
    const L = this.levels[0]!;
    // The drawn ground is the floor; where a liquid covers it the sea is drawn over it as its own surface.
    L.h[q] = z;
    const depth = cover !== 0 ? Math.max(0, (s.sea_m ?? 0) - z) : 0;
    const c = groundColours({ z, cover, material, albedo, depth });
    this.look.set([c.albedo[0], c.albedo[1], c.albedo[2], cover !== 0 ? 1 : 0], q * 4);
    this.material[q] = material;
    this.era[q] = ageBucket(age);
    this.first[q] = Math.min(rough, FIRST_BUMP_CAP * s.spacing_m);
    this.hurstPct[q] = hurst >= 0 ? Math.min(100, hurst) : Math.round((MATERIAL_SHAPE[material]?.hurst ?? 0.8) * 100);
    this.baked++;
  }

  /**
   * Level k ≥ 1, the nodes of a rectangle (inclusive, node numbers at this level): the parent smoothed to each node,
   * plus this level's detail. A node between the parent's nodes gets its own keyed bump; a node on a parent node gets
   * minus the tent-weighted sum of its eight neighbours' bumps (½ on the sides, ¼ on the corners), so every parent
   * node's footprint gains exactly nothing (the update step of the lifting scheme, Sweldens 1996). Read back at the
   * parent's spacing the detail is gone: never moves a fact. Written flat for speed (no closures in the loops).
   */
  private bakeRect(L: Level, x0: number, y0: number, x1: number, y1: number) {
    const n = this.s.n;
    const k = L.k;
    const P = this.levels[k - 1]!.h;
    const H = L.h;
    const w = x1 - x0 + 3;
    const hgt = y1 - y0 + 3;
    // Bumps over the rectangle grown by one (the on-parent nodes read their neighbours'), 0 on the parent's nodes.
    const R = this.scratch(w * hgt);
    const sp2 = 4 * this.spacing(k - 1);
    const sc = 2 ** k;
    const seed = this.s.seed;
    const h2 = mix32((mix32((mix32((seed ^ 0x9e3779b9) >>> 0) ^ this.face) >>> 0) ^ k) >>> 0);
    const fall = this.fallAt(k);
    const first = this.first;
    const hp = this.hurstPct;
    const look = this.look;
    for (let jj = 0; jj < hgt; jj++) {
      const j = y0 - 1 + jj;
      const jodd = (j & 1) !== 0;
      const pj = Math.floor(j / 2);
      const pr0 = mod(pj - 1, n) * n;
      const pr1 = mod(pj, n) * n;
      const pr2 = mod(pj + 1, n) * n;
      const j0 = Math.floor((j + sc / 2) / sc);
      const q0row = mod(j0, n) * n;
      for (let ii = 0; ii < w; ii++) {
        const i = x0 - 1 + ii;
        const iodd = (i & 1) !== 0;
        if (!iodd && !jodd) {
          R[jj * w + ii] = 0;
          continue;
        }
        const i0 = Math.floor((i + sc / 2) / sc);
        const q0 = q0row + mod(i0, n);
        const amp = look[q0 * 4 + 3]! > 0.5 ? 0 : first[q0]! * fall[hp[q0]!]!;
        if (!(amp > 0)) {
          R[jj * w + ii] = 0;
          continue;
        }
        // The parent's slope round this node (central differences on its nodes), squared: no square root.
        const pi = Math.floor(i / 2);
        const c0 = mod(pi - 1, n);
        const c1 = mod(pi, n);
        const c2 = mod(pi + 1, n);
        const gx = (P[pr1 + c2]! - P[pr1 + c0]! + P[pr2 + c2]! - P[pr2 + c0]!) / sp2;
        const gy = (P[pr2 + c1]! - P[pr0 + c1]! + P[pr2 + c2]! - P[pr0 + c2]!) / sp2;
        const g = gx * gx + gy * gy;
        const m = MATERIAL_SHAPE[this.material[q0]!] ?? MATERIAL_SHAPE[2]!;
        let damp = 1 / (1 + g / SLOPE_DAMP_TAN2);
        // A loose top layer near its angle of repose lies smooth: no new bumps on a slope that cannot hold them.
        if (m.repose_tan2 > 0) damp *= Math.max(0, 1 - g / m.repose_tan2);
        const hh = mix32((mix32((mix32((h2 ^ low32(i)) >>> 0) ^ low32(j)) >>> 0) ^ this.era[q0]!) >>> 0);
        // `bump` has a spread of 1/√6: scaled to a spread of one.
        R[jj * w + ii] = amp * damp * 2.449489742783178 * bump(hh);
      }
    }
    // The values: Catmull-Rom from the parent (separable: weights -1/16, 9/16 at the half points, exact in binary).
    for (let j = y0; j <= y1; j++) {
      const jj = j - y0 + 1;
      const jodd = (j & 1) !== 0;
      const pj = Math.floor(j / 2);
      const pr0 = mod(pj - 1, n) * n;
      const pr1 = mod(pj, n) * n;
      const pr2 = mod(pj + 1, n) * n;
      const pr3 = mod(pj + 2, n) * n;
      const row = mod(j, n) * n;
      for (let i = x0; i <= x1; i++) {
        const ii = i - x0 + 1;
        const iodd = (i & 1) !== 0;
        const pi = Math.floor(i / 2);
        const c1 = mod(pi, n);
        let base: number;
        if (!iodd) {
          base = jodd ? -P[pr0 + c1]! / 16 + (9 * (P[pr1 + c1]! + P[pr2 + c1]!)) / 16 - P[pr3 + c1]! / 16 : P[pr1 + c1]!;
        } else {
          const c0 = mod(pi - 1, n);
          const c2 = mod(pi + 1, n);
          const c3 = mod(pi + 2, n);
          const h1 = -P[pr1 + c0]! / 16 + (9 * (P[pr1 + c1]! + P[pr1 + c2]!)) / 16 - P[pr1 + c3]! / 16;
          if (jodd) {
            const h0 = -P[pr0 + c0]! / 16 + (9 * (P[pr0 + c1]! + P[pr0 + c2]!)) / 16 - P[pr0 + c3]! / 16;
            const h2r = -P[pr2 + c0]! / 16 + (9 * (P[pr2 + c1]! + P[pr2 + c2]!)) / 16 - P[pr2 + c3]! / 16;
            const h3 = -P[pr3 + c0]! / 16 + (9 * (P[pr3 + c1]! + P[pr3 + c2]!)) / 16 - P[pr3 + c3]! / 16;
            base = -h0 / 16 + (9 * (h1 + h2r)) / 16 - h3 / 16;
          } else base = h1;
        }
        let add: number;
        if (!iodd && !jodd) {
          const a = jj * w + ii;
          add = -(0.5 * (R[a - 1]! + R[a + 1]! + R[a - w]! + R[a + w]!) + 0.25 * (R[a - w - 1]! + R[a - w + 1]! + R[a + w - 1]! + R[a + w + 1]!));
        } else add = R[jj * w + ii]!;
        H[row + mod(i, n)] = base + add;
      }
    }
    this.baked += (x1 - x0 + 1) * (y1 - y0 + 1);
  }

  private scratchBuf = new Float64Array(0);
  private scratch(size: number): Float64Array {
    if (this.scratchBuf.length < size) this.scratchBuf = new Float64Array(size);
    return this.scratchBuf;
  }

  private fallCache = new Map<number, Float64Array>();
  /** How much smaller level k's bumps are than the floor's, by Hurst exponent in hundredths: 2^(−k H) (worked once a level). */
  private fallAt(k: number): Float64Array {
    let a = this.fallCache.get(k);
    if (!a) {
      a = Float64Array.from({ length: 101 }, (_, h) => 2 ** ((-k * h) / 100));
      this.fallCache.set(k, a);
    }
    return a;
  }

  /** The bump size at level k at a level-0 node (toroidal index), m (0: none worked out). */
  amplitudeAt(k: number, q0: number): number {
    return this.look[q0 * 4 + 3]! > 0.5 ? 0 : this.first[q0]! * this.fallAt(k)[this.hurstPct[q0]!]!;
  }

  /** The bump size at level k on a material from the site-wide `detail` alone, m (0: none worked out). */
  amplitude(k: number, material: number): number {
    const r = this.s.detail.roughness_m;
    if (!(r !== undefined && r > 0)) return 0;
    const H = Number.isFinite(this.s.detail.hurst) ? Math.round(this.s.detail.hurst! * 100) : Math.round((MATERIAL_SHAPE[material]?.hurst ?? 0.8) * 100);
    const first = Math.min(r, FIRST_BUMP_CAP * this.s.spacing_m);
    return first * this.fallAt(k)[Math.min(100, H)]!;
  }

  /** Whether a level holds the point (level-k node units) with a margin of `m` nodes. */
  holds(k: number, px: number, py: number, m = 1): boolean {
    const L = this.levels[k]!;
    return L.filled && px >= L.ox + m && py >= L.oy + m && px <= L.ox + this.s.n - 1 - m && py <= L.oy + this.s.n - 1 - m;
  }

  /** The finest filled level holding a local point, or -1. */
  levelAt(x: number, y: number, finest = this.levels.length - 1): number {
    const [p0x, p0y] = this.nodeOfLocal(x, y);
    for (let k = Math.min(finest, this.levels.length - 1); k >= 0; k--) if (this.holds(k, p0x * 2 ** k, p0y * 2 ** k)) return k;
    return -1;
  }

  /** The drawn ground's height at a local point (the walk follows it): bilinear on the finest level holding it; NaN outside every level. */
  heightAt(x: number, y: number, finest = this.levels.length - 1): number {
    const [p0x, p0y] = this.nodeOfLocal(x, y);
    for (let k = Math.min(finest, this.levels.length - 1); k >= 0; k--) {
      const px = p0x * 2 ** k;
      const py = p0y * 2 ** k;
      if (this.holds(k, px, py)) return bilinear(this.levels[k]!.h, this.s.n, px, py) + (this.stamps || this.carves ? bilinear(this.levels[k]!.lf, this.s.n, px, py) : 0) - (this.s.cut?.at(x, y) ?? 0);
    }
    return Number.NaN;
  }

  /** The cuts on level k's current nodes: [toroidal index, metres down] for each node inside a cut's box. */
  cutsFor(k: number): [number, number][] {
    const cut = this.s.cut;
    const L = this.levels[k]!;
    if (!cut || !L.filled) return [];
    const n = this.s.n;
    const sc = 2 ** k;
    const out: [number, number][] = [];
    for (const [x0, y0, x1, y1] of cut.boxes) {
      const corners = [this.nodeOfLocal(x0, y0), this.nodeOfLocal(x1, y0), this.nodeOfLocal(x0, y1), this.nodeOfLocal(x1, y1)];
      const i0 = Math.max(L.ox, Math.floor(Math.min(...corners.map((c) => c[0])) * sc) - 2);
      const i1 = Math.min(L.ox + n - 1, Math.ceil(Math.max(...corners.map((c) => c[0])) * sc) + 2);
      const j0 = Math.max(L.oy, Math.floor(Math.min(...corners.map((c) => c[1])) * sc) - 2);
      const j1 = Math.min(L.oy + n - 1, Math.ceil(Math.max(...corners.map((c) => c[1])) * sc) + 2);
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const [x, y] = this.localOfNode(i / sc, j / sc);
          const d = cut.at(x, y);
          if (d > 0) out.push([mod(j, n) * n + mod(i, n), d]);
        }
    }
    return out;
  }

  /** A node's height at level k (it must be inside the level). */
  node(k: number, i: number, j: number): number {
    const n = this.s.n;
    return this.levels[k]!.h[mod(j, n) * n + mod(i, n)]!;
  }
}

/** The surface age bucket that seeds a node's bumps: whole doublings of age in millions of years (0 for under 1 Myr). */
export function ageBucket(age_myr: number): number {
  let b = 0;
  let a = age_myr;
  while (a >= 1 && b < 15) ((a /= 2), b++);
  return b;
}

/** Catmull-Rom weights at fraction 0 and 0.5 (the only two a level needs; both exact in binary). */
const CR_HALF = [-1 / 16, 9 / 16, 9 / 16, -1 / 16] as const;

function catmullRom(P: Level, n: number, px: number, py: number): number {
  const fx = Math.floor(px);
  const fy = Math.floor(py);
  const hx = px !== fx;
  const hy = py !== fy;
  const at = (i: number, j: number) => P.h[mod(j, n) * n + mod(i, n)]!;
  const row = (j: number) => (hx ? CR_HALF[0] * at(fx - 1, j) + CR_HALF[1] * at(fx, j) + CR_HALF[2] * at(fx + 1, j) + CR_HALF[3] * at(fx + 2, j) : at(fx, j));
  return hy ? CR_HALF[0] * row(fy - 1) + CR_HALF[1] * row(fy) + CR_HALF[2] * row(fy + 1) + CR_HALF[3] * row(fy + 2) : row(fy);
}

function parentSlope2(P: Level, n: number, px: number, py: number, spacing: number): number {
  const fx = Math.floor(px);
  const fy = Math.floor(py);
  const at = (i: number, j: number) => P.h[mod(j, n) * n + mod(i, n)]!;
  const gx = (at(fx + 1, fy) - at(fx - 1, fy) + at(fx + 1, fy + 1) - at(fx - 1, fy + 1)) / (4 * spacing);
  const gy = (at(fx, fy + 1) - at(fx, fy - 1) + at(fx + 1, fy + 1) - at(fx + 1, fy - 1)) / (4 * spacing);
  return gx * gx + gy * gy;
}

function bilinear(h: Float64Array | Float32Array, n: number, px: number, py: number): number {
  const i = Math.floor(px);
  const j = Math.floor(py);
  const a = px - i;
  const b = py - j;
  const at = (x: number, y: number) => h[mod(y, n) * n + mod(x, n)]!;
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
}

/** Normal, right and up of each cube face (globe.ts FACES, the kernel's atlas.rs). */
const FACES: readonly (readonly [V3, V3, V3])[] = [
  [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  [[-1, 0, 0], [0, -1, 0], [0, 0, 1]],
  [[0, 1, 0], [-1, 0, 0], [0, 0, 1]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [0, 1, 0], [-1, 0, 0]],
  [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
];
const dot = (a: V3, b: readonly number[]) => a[0] * b[0]! + a[1] * b[1]! + a[2] * b[2]!;

function faceOfDir(d: V3): { face: number } {
  let best = 0;
  let bv = -Infinity;
  FACES.forEach((f, i) => {
    const x = dot(d, f[0]);
    if (x > bv) ((bv = x), (best = i));
  });
  return { face: best };
}

/** (u, v) of a direction on a given face, carried past the face's edge (the kernel's equal-angle mapping). */
export function faceCoords(face: number, d: V3): { u: number; v: number } {
  const [nn, r, t] = FACES[face]!;
  const k = dot(d, nn);
  return { u: (Math.atan(dot(d, r) / k) * 4) / Math.PI, v: (Math.atan(dot(d, t) / k) * 4) / Math.PI };
}

/**
 * Where level k's grid lies round the eye, for the GPU: node offsets from the level's centre node to local metres
 * from the eye, as a second-order expansion x ≈ a + J δ + ½ δᵀ H δ (exact to centimetres over 20 km: the next term
 * is about d³/R²), and the inverse of J for marching toward the sun. Worked in doubles; handed over as small numbers.
 */
export interface LevelPlace {
  k: number;
  /** Level centre node, whole numbers (origin + (n − 1) / 2). */
  cx: number;
  cy: number;
  /** Centre in local metres from the eye. */
  a: [number, number];
  /** ∂(x, y)/∂(i, j): [dxdi, dxdj, dydi, dydj], m a node. */
  J: [number, number, number, number];
  /** Second derivatives of x and of y: [ii, ij, jj] each. */
  Hx: [number, number, number];
  Hy: [number, number, number];
  /** J⁻¹: [didx, didy, djdx, djdy]. */
  Jinv: [number, number, number, number];
  /** The level's height base, m (the GPU stores height minus this). */
  base: number;
}

export function levelPlace(c: GroundClipmap, k: number, eye_x: number, eye_y: number): LevelPlace {
  const L = c.levels[k]!;
  const half = (c.s.n - 1) / 2;
  const cx = L.ox + half;
  const cy = L.oy + half;
  const sc = 2 ** k;
  const F = (di: number, dj: number) => c.localOfNode((cx + di) / sc, (cy + dj) / sc);
  const h = half / 2;
  const f0 = F(0, 0);
  const fi1 = F(h, 0);
  const fi0 = F(-h, 0);
  const fj1 = F(0, h);
  const fj0 = F(0, -h);
  const fpp = F(h, h);
  const fpm = F(h, -h);
  const fmp = F(-h, h);
  const fmm = F(-h, -h);
  const J: [number, number, number, number] = [(fi1[0] - fi0[0]) / (2 * h), (fj1[0] - fj0[0]) / (2 * h), (fi1[1] - fi0[1]) / (2 * h), (fj1[1] - fj0[1]) / (2 * h)];
  const second = (q: 0 | 1): [number, number, number] => [(fi1[q] - 2 * f0[q] + fi0[q]) / (h * h), (fpp[q] - fpm[q] - fmp[q] + fmm[q]) / (4 * h * h), (fj1[q] - 2 * f0[q] + fj0[q]) / (h * h)];
  const det = J[0] * J[3] - J[1] * J[2];
  return { k, cx, cy, a: [f0[0] - eye_x, f0[1] - eye_y], J, Hx: second(0), Hy: second(1), Jinv: [J[3] / det, -J[1] / det, -J[2] / det, J[0] / det], base: c.node(k, cx, cy) };
}

/** The local point of a node offset by the expansion (what the GPU's vertex stage works). */
export function placeOf(p: LevelPlace, di: number, dj: number): [number, number] {
  return [
    p.a[0] + p.J[0] * di + p.J[1] * dj + 0.5 * (p.Hx[0] * di * di + 2 * p.Hx[1] * di * dj + p.Hx[2] * dj * dj),
    p.a[1] + p.J[2] * di + p.J[3] * dj + 0.5 * (p.Hy[0] * di * di + 2 * p.Hy[1] * di * dj + p.Hy[2] * dj * dj),
  ];
}

/** The finest level worth drawing for an eye `above_m` over the ground: one whose half-width is at least the height (nobody sees 2 cm bumps from 3 km up). */
export function finestFor(c: GroundClipmap, above_m: number): number {
  const half = (c.s.n - 1) / 2;
  let k = c.levels.length - 1;
  while (k > 0 && half * c.spacing(k) < Math.max(1, above_m)) k--;
  return k;
}
