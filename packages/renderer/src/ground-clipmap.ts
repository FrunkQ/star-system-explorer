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
import type { Hole } from "./ground-solids.ts";
import { cubeDirection as direction, type LiquidOptics, type LivingLook, type SurfaceTile } from "../../ui-contract/src/index.ts";
import { grove, GROVE_M, PLANT_REACH } from "./ground-plants.ts";
import { keptOpen } from "./living-look.ts";
import { offStrip, type WornStrip } from "./ground-tracks.ts";
import { nearestRuts, rutGroups, type RutGroup, type RutRun } from "./ground-tracks.ts";
import { bareAt, groundColours, isSea, openGround, plantsAt, siteFrame, wetCover, type GroundPoint } from "./surface-patch.ts";
import { bump, low32, mix32 } from "./place-noise.ts";
import { coverContrast, NO_SLOPE, slopeAtMetre } from "./ground-relief.ts";
import { bedAt, bedHeight } from "./ground-beds.ts";

/** Ledges (GU3e): slope (tan) where beds begin to show, and where fully; how strongly hard beds stand and soft ones weather back, per unit contrast. */
const LEDGE_SLOPE_FROM = 0.2;
const LEDGE_SLOPE_FULL = 0.6;
const LEDGE_HARD = 0.9;
const LEDGE_SOFT = 0.6;
/** 0 at `a`, 1 at `b` (either order), smooth between. */
function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
import { LANDFORM_RESOLVE_NODES, LandformStamps, NONE16, NONE8, type GroundCharacterTile, type Landform } from "./ground-landforms.ts";
import { RiverCarves, type River } from "./ground-rivers.ts";
import { GroundWorks, changedShapes, stoneSwept, workReach, workWidth, type DrawnWork } from "./ground-works.ts";
import { cliffOf, packRecipe, recipeOf, reflectanceTable, MATT, STRUCTURE, STRUCTURES, TALUS } from "./ground-materials.ts";
import { rockOfCell, cellsOver, CELL_HI, cellGround, ROCK_TALL, pebbleClasses, rockClasses, rockProfile, ROCK_MIN_M, rocksIn, stampWeight, type CellAt, type CellGround, type Rock, type RockGround } from "./ground-rocks.ts";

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
 * The angle a loose layer lying on material `material` rests at, as its tangent: the material's own where it is loose
 * itself, else the loose cover an airless world grinds (regolith) or a world with air lays down (sediment). Same
 * stand-in numbers as `MATERIAL_SHAPE` (fudge register "Baked ground: shape numbers by material"); the tangent comes
 * from the stored tan² by a square root, never a transcendental call, so it is the same on every device.
 */
export function looseReposeTan(material: number, air: boolean): number {
  const own = MATERIAL_SHAPE[material]?.repose_tan2 ?? 0;
  return Math.sqrt(own > 0 ? own : MATERIAL_SHAPE[air ? 4 : 2]!.repose_tan2);
}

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
/** The last of the water, m, over which a bed's bumps and rocks come out as a sea leaves it (fudge register, GD2-shoal). */
const SHOAL_M = 0.5;

/** A groundwork as the levels lay it: alone, the width a level must resolve to show it, and level 0's nodes it reaches. */
interface LaidWork {
  shape: DrawnWork;
  one: GroundWorks;
  wide_m: number;
  box: [number, number, number, number];
}
/** The three drawing tiers' settings (design 3.2, 7): nodes a side per level (odd, so edges sit on parent nodes), finest spacing, triangle aim. */
export const CLIPMAP_TIERS = {
  ultra: { n: 255, finest_m: 0.02 },
  high: { n: 159, finest_m: 0.02 },
  basic: { n: 95, finest_m: 0.1 },
} as const;
export type ClipmapTier = keyof typeof CLIPMAP_TIERS;
/**
 * How hard each tier works the GPU (gpu-ground.ts): steps toward the sun, and steps each of four ways for how much sky
 * a point sees, in the vertex stage; and how many rocks are drawn as shapes near the eye (gpu-rocks.ts; none on the
 * basic tier and phones, where rocks are bumps in the ground only: design 7).
 */
export const GROUND_MARCH = { ultra: { sun: 14, sky: 4, rocks: 12000, plants: PLANT_REACH.ultra }, high: { sun: 9, sky: 3, rocks: 6000, plants: PLANT_REACH.high }, basic: { sun: 6, sky: 0, rocks: 0, plants: PLANT_REACH.basic } } as const;
const LIGHT_MARCH = { ...GROUND_MARCH.basic, plants: PLANT_REACH.light } as const;

/** The work for a tier on this device: Light keeps a few trees, but not on a phone, which draws plants as colour and carpet only (Alex, 27 Dec 2026). */
export function groundMarch(tier: ClipmapTier, phone: boolean): (typeof GROUND_MARCH)[ClipmapTier] | typeof LIGHT_MARCH {
  return tier === "basic" && !phone ? LIGHT_MARCH : GROUND_MARCH[tier];
}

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

/** The ground's finest shape seen from close to it, m: a few cells of it across the nearest picture. */
const CLOSE_FINEST_M = 0.0012;
/** An eye under this height, m, sees shape finer than its tier's own (`closeLevels`). */
const CLOSE_FROM_M = 0.9;
/** How many levels more carry a tier's ground on down to CLOSE_FINEST_M. They are baked and drawn only for an eye under CLOSE_FROM_M. */
export function closeLevels(spacing_m: number, levels: number): number {
  let more = 0;
  while (more < 8 && spacing_m / 2 ** (levels + more - 1) > CLOSE_FINEST_M * 1.5) more++;
  return more;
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
  /** The body's place seed, as the kernel's ground read gives it (`place_seed`). */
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
  /** How many of them are only for an eye close to the ground (`closeLevels`; absent: none). */
  close_levels?: number;
  /** The sea's level, m (cover sits at it). */
  sea_m?: number;
  /** Raise or lower along a direction (a lumpy small body's shape over its mean radius, as readPatch's `lump`). */
  lump?: (d: V3) => number;
  /** The ground where no tile was given: height (m), cover, the liquid's depth over it (m; the sea's when left out), material, albedo. */
  beyond: (d: V3) => { z: number; cover: number; depth?: number; material: number; albedo: number; bare?: GroundPoint["bare"]; plants?: GroundPoint["plants"] };
  /** The ground's character for the whole site: what a node with no `character` tile over it draws from. */
  detail: GroundDetail;
  /**
   * The kernel's ground character per sample (`read_ground_character`'s tiles at `level`, unpacked): each level-0 node
   * draws its bumps from its own sample's roughness at the floor and Hurst exponent. Where a tile says none (under a
   * liquid), nothing finer is drawn; where no tile was read, `detail` stands in.
   */
  character?: readonly GroundCharacterTile[];
  /** Whether the world has air (a dust mantle and wind-laid sand need one; GU4's recipes). Absent: none. */
  air?: boolean;
  /** The landform table's features round the site below the fact floor (`read_ground_character`'s site), stamped on what is drawn. */
  landforms?: readonly Landform[];
  /** The landforms the kernel stamped into its own heights round the site (the same read's `stamped`, GU3b): drawn sharp below the floor. */
  stamped?: readonly Landform[];
  /** The kernel's rivers round the site (the same read's `rivers`): their channels carved into what is drawn. */
  rivers?: readonly River[];
  /** What was dug out or filled in round the site (ground-works.ts), in the order made. */
  works?: readonly DrawnWork[];
  /** Is this spot (m east, north) under a dam's wall or its lake? Nothing grows or lies loose there. */
  drowned?: (x: number, y: number) => boolean;
  /** How far from the site the levels may centre, m (the walk's reach; a descent far off sees the site's ground). */
  reach_m?: number;
  /** The middle the levels may centre round, m east and north of the site; it moves as the ground follows someone (`feed`). Absent: the site. */
  middle?: readonly [number, number];
  /**
   * Kernel facts cut into the drawn ground after the bake (lava tube openings, TRUE6): boxes in local metres, and how
   * far the ground falls at a point. Applied to what is drawn and walked on, never to the chain of levels.
   */
  cut?: { boxes: readonly (readonly [number, number, number, number])[]; at: (x: number, y: number) => number };
  /**
   * Where true 3D pieces take the ground away (ground-solids.ts: cave openings and mouths), site metres. Cut exactly
   * in the drawn ground's fragment stage, never in its heights: the solid's own surfaces fill the hole.
   */
  holes?: readonly Hole[];
  /** Ground cleared for what stands on it (ground-built.ts `footprint`): discs in site metres where nothing grows and no rock lies. */
  clear?: readonly { x: number; y: number; r: number }[];
  /** Ground kept clear of trees and bushes round what is built and where a craft stands (ground-built.ts `clearing`): grass
   * and stones may lie there, but nothing at all grows within `low`. `kept`: people keep it open, so it is a meadow, and
   * the wood round it thins toward it (`keptAt`). */
  woods?: readonly { x: number; y: number; r: number; low?: number; kept?: boolean }[];
  /** Ground worn bare between and round what is built (ground-tracks.ts): nothing grows there, and rain makes mud of it. */
  worn?: readonly WornStrip[];
  /** What this world's plants look like (VG4), when its tiles carry a living cover: drawn round the eye (ground-plants.ts). */
  living?: LivingLook;
  /** The ground's own read (its caves, rocks and landforms) is still awaited. */
  unread?: boolean;
  /** What they will look like once the ground's own read has landed, where `living` must still wait for it: nothing grows, but the plants' shaders are built meanwhile. */
  living_next?: LivingLook;
}

/** The wood round ground people keep open thins over this much of the clearing's own reach, half to one and a half times it (fudge register, LP2-cleared). */
const KEPT_EDGE = 0.3;
/** Mown and driven over, a kept meadow is thinner by up to this share here and there, in patches of this many level-0 nodes (fudge register, LP2-cleared). */
const KEPT_WORN = 0.1;
const KEPT_PATCH = 2.5;

/** The site's face has nodes closer together toward its corners than its nominal spacing, by up to this. */
const WORK_BOX_SLACK = 1.5;

/** A rock drawn as a shape near the eye: the rock, its centre in local metres, the ground under it (m), its level-0 node (toroidal index), how near for its size. */
export interface NearRock {
  rock: Rock;
  x: number;
  y: number;
  z: number;
  q0: number;
  rank: number;
}

/**
 * How much a rock lifts the ground at a node, where it rises `profile` over its foot and its top is `over` above the bare
 * ground there. A rock stands upright, so on a slope the uphill ground buries part of it: lifted by the whole profile,
 * that ground stood out over the drawn stone as a ragged fin. Downhill it is filled to the profile, no more.
 */
const rockLift = (profile: number, over: number): number => Math.max(0, Math.min(profile, over));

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
  /** The rocks' part of `lf`, m. */
  rk: Float32Array;
  /** Whether this level holds anything yet. */
  filled: boolean;
  /** Bumped whenever nodes change (the GPU re-uploads the level). */
  version: number;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** How far off a listener hears the woods, a ring to each doubling, m. */
const WOODS_RINGS_M = [10, 20, 40, 80, 160, 320] as const;
export class GroundClipmap {
  readonly s: ClipmapSetup;
  readonly face: number;
  /** Kernel samples across the face at level 0. */
  readonly N0: number;
  readonly levels: Level[];
  /**
   * Level 0's look per node (toroidal like its heights): linear reflectance r, g, b with what grows there laid on, and
   * 1 where a liquid covers it, or minus how high its closed canopy stands over the ground, m (VG3's carpet).
   */
  readonly look: Float32Array;
  /**
   * Level 0's grain per node (toroidal), for what is drawn finer than the levels (ground-relief.ts): how much redder,
   * greener, bluer bare rock is than the ground as a whole where some of it is mantled (`coverContrast`, linear
   * reflectance; 0: no telling them apart), and the ground's roughness as log2 of its slope at a metre (`slopeAtMetre`).
   */
  readonly grain: Float32Array;
  /** The ground's Hurst exponent over level 0, its mean over the nodes that are rough at all. */
  hurst = 0.8;
  /** Level 0's material per node (MATERIALS index) and its surface age bucket (seeds the bumps: renewed ground, new bumps). */
  readonly material: Uint8Array;
  readonly era: Uint8Array;
  /** Level 0's first bump size per node, m (the floor's roughness, capped), and its Hurst exponent in hundredths. */
  readonly first: Float64Array;
  readonly hurstPct: Uint8Array;
  /** Each level-0 sample's rock layers (ground character, GU3e): bed thickness in dm (0: unlayered), hard beds' contrast and share in per cent, dip in degrees and its heading in 256ths of a turn. */
  readonly bedDm: Uint16Array;
  readonly bedContrast: Uint8Array;
  readonly bedHard: Uint8Array;
  readonly dipDeg: Uint8Array;
  readonly dipDir: Uint8Array;
  /** The landforms as stamps (null: none read). */
  stamps: LandformStamps | null = null;
  /** The rivers' channels as carves (null: none read). */
  carves: RiverCarves | null = null;
  /** Level 0's ground recipe per node (GU4, ground-materials.ts packRecipe): two RGBA bytes, toroidal like its heights. */
  readonly recipe0: Uint8Array;
  readonly recipe1: Uint8Array;
  /** The structures the recipes use (for making the kit's pictures first that are needed). */
  readonly structuresUsed = new Set<number>();
  /** Level 0's rocks per node (GU5): share of ground under rocks, largest block (m), roundness in 255ths. */
  readonly rockShare: Float32Array;
  readonly rockMax: Float32Array;
  readonly rockRound: Uint8Array;
  /** The rock size classes drawn (cell levels; empty: no rocks known anywhere round the site). */
  rockClasses: number[] = [];
  /** The classes under them, drawn as shapes near the eye alone (`pebbleClasses`). */
  pebbleClasses: number[] = [];
  /** Level 0's plants per node (VG3), four bytes: canopy closed, low cover, moisture (255ths), canopy height (half metres). Null: nothing grows here. */
  readonly plants: Uint8Array | null;
  /** Whether anything is drawn on top of the chain of levels (landforms, rivers, rocks). */
  private onTop = false;
  /** What was dug out or filled in, laid last. Each work alone, with the width a level must resolve to show it. */
  private works: LaidWork[] = [];
  /** Each work as it is laid, kept while its shape is: a drive adds one every few metres and the rest are as they were. */
  private readonly laidAs = new WeakMap<DrawnWork, LaidWork>();
  /** The vehicles' tracks among them, as the ground's own shading draws them where its nodes are too far apart. */
  private ruts: RutGroup[] = [];
  private laid: DrawnWork[] = [];
  private charByKey = new Map<string, GroundCharacterTile>();
  readonly frame: ReturnType<typeof siteFrame>;
  private byKey = new Map<string, SurfaceTile>();
  /** How many nodes were baked in total (for measuring). */
  baked = 0;
  /** The world's liquid and its optics where the tiles carry them (liquid-optics.ts): a sea's colour. */
  private liquid: LiquidOptics | undefined;

  constructor(setup: ClipmapSetup) {
    if (setup.n % 2 !== 1) throw new Error("clipmap nodes a side must be odd");
    this.s = setup;
    this.frame = siteFrame(setup.site.lat, setup.site.lon);
    this.face = faceOfDir(this.frame.up).face;
    this.N0 = 2 ** setup.level * setup.samples;
    const nn = setup.n * setup.n;
    this.levels = Array.from({ length: setup.levels }, (_, k) => ({ k, ox: 0, oy: 0, h: new Float64Array(nn), lf: new Float32Array(nn), rk: new Float32Array(nn), filled: false, version: 0 }));
    this.look = new Float32Array(nn * 4);
    this.grain = new Float32Array(nn * 4);
    this.material = new Uint8Array(nn);
    this.era = new Uint8Array(nn);
    this.first = new Float64Array(nn);
    this.hurstPct = new Uint8Array(nn);
    this.bedDm = new Uint16Array(nn);
    this.bedContrast = new Uint8Array(nn);
    this.bedHard = new Uint8Array(nn);
    this.dipDeg = new Uint8Array(nn);
    this.dipDir = new Uint8Array(nn);
    this.recipe0 = new Uint8Array(nn * 4);
    this.recipe1 = new Uint8Array(nn * 4);
    this.rockShare = new Float32Array(nn);
    this.rockMax = new Float32Array(nn);
    this.rockRound = new Uint8Array(nn);
    this.plants = setup.tiles.some((t) => t.living) ? new Uint8Array(nn * 4) : null;
    this.take(setup);
    this.setWorks(setup.works ?? []);
  }

  /** What it bakes from: the kernel's tiles, their character, and the landforms and rivers round its middle. */
  private take(setup: ClipmapSetup): void {
    this.byKey = new Map(setup.tiles.map((t) => [`${t.key.face}/${t.key.level}/${t.key.x}/${t.key.y}`, t]));
    this.liquid ??= setup.tiles.find((t) => t.liquid)?.liquid;
    this.charByKey = new Map();
    // The character may be read coarser than the tiles (the kernel reads it at a few samples a tile): each node takes
    // the character sample it falls in.
    for (const t of setup.character ?? []) if (t.samples > 0 && t.samples <= setup.samples && setup.samples % t.samples === 0) this.charByKey.set(`${t.key.face}/${t.key.level}/${t.key.x}/${t.key.y}`, t);
    // Rocks are drawn where the kernel's ground character says so (or the site's, where no tile was read).
    const anyRocks = (setup.character ?? []).some((t) => t.channels.rock_share_pm?.some((v) => v > 0 && v !== NONE16)) || (setup.detail.rock_share ?? 0) > 0;
    if (!this.rockClasses.length) this.rockClasses = anyRocks ? rockClasses(setup.spacing_m, ROCK_CLASSES_UP_TO_M) : [];
    if (!this.pebbleClasses.length && anyRocks) this.pebbleClasses = pebbleClasses(setup.spacing_m);
    this.stamps = setup.landforms?.length || setup.stamped?.length
      ? new LandformStamps(
          setup.landforms ?? [],
          (d) => {
            const { u, v } = faceCoords(this.face, d);
            return [((u + 1) / 2) * this.N0 - 0.5, ((v + 1) / 2) * this.N0 - 0.5];
          },
          (px, py) => this.localOfNode(px, py),
          setup.stamped ?? [],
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
    // Layered rock anywhere in the ground character: its ledges are drawn on top as well.
    const layered = (setup.character ?? []).some((t) => (t.channels.layer_dm as Uint16Array | undefined)?.some((v) => v !== NONE16 && v > 0));
    this.onTop = !!(this.stamps || this.carves || this.rockClasses.length || layered);
  }

  /**
   * The ground further on (GV8): what is baked from now on is baked from these, about a new middle. Every node already
   * baked is a pure function of the same kernel samples, so it stays, and one that comes back is what it was. What is
   * given must cover every node within reach of the new middle.
   */
  feed(more: Pick<ClipmapSetup, "tiles" | "character" | "landforms" | "stamped" | "rivers" | "living" | "middle">): void {
    Object.assign(this.s, more);
    this.opens = undefined;
    this.take(this.s);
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

  /**
   * The ground structure (the recipe's first, ground-materials.ts STRUCTURES index) at a local point, from level 0 as
   * baked; -1 where level 0 holds no baked node there.
   */
  recipeAt(x: number, y: number): number {
    const L = this.levels[0]!;
    if (!L.filled) return -1;
    const [px, py] = this.nodeOfLocal(x, y);
    const i = Math.round(px);
    const j = Math.round(py);
    const n = this.s.n;
    if (i < L.ox || j < L.oy || i > L.ox + n - 1 || j > L.oy + n - 1) return -1;
    return this.recipe0[(mod(j, n) * n + mod(i, n)) * 4]!;
  }

  /**
   * The kernel's loose top layer at a point, m (ground character `loose_cm` at the level-0 sample under it; the site's
   * `detail.loose_m` where no character was read there; 0 when neither says). Read by true 3D pieces that cut through
   * it (ground-solids.ts: a loose layer cannot stand in a wall, so an opening's rim slumps to its angle of repose).
   */
  looseAt(x: number, y: number): number {
    const fallback = Number.isFinite(this.s.detail.loose_m) ? Math.max(0, this.s.detail.loose_m!) : 0;
    const S = this.s.samples;
    const [px, py] = this.nodeOfLocal(x, y);
    const i = Math.round(px);
    const j = Math.round(py);
    if (i < 0 || j < 0 || i >= this.N0 || j >= this.N0) return fallback;
    const gt = this.charByKey.get(`${this.face}/${this.s.level}/${Math.floor(i / S)}/${Math.floor(j / S)}`);
    const v = gt?.channels.loose_cm;
    if (!gt || !v) return fallback;
    const step = S / gt.samples;
    const ga = Math.floor((j - Math.floor(j / S) * S) / step) * gt.samples + Math.floor((i - Math.floor(i / S) * S) / step);
    const c = v[ga];
    return c === undefined || c === NONE16 ? fallback : c / 100;
  }

  /** The ground's own colour at a point: linear reflectance, from the node nearest it; null off level 0. */
  colourAt(x: number, y: number): [number, number, number] | null {
    const [px, py] = this.nodeOfLocal(x, y);
    const [i, j] = [Math.round(px), Math.round(py)];
    const L = this.levels[0]!;
    const n = this.s.n;
    if (!L.filled || i < L.ox || j < L.oy || i > L.ox + n - 1 || j > L.oy + n - 1) return null;
    const q = (mod(j, n) * n + mod(i, n)) * 4;
    return [this.look[q]!, this.look[q + 1]!, this.look[q + 2]!];
  }

  /** What grows at a point (level-0 node units), from the node nearest it; null under a liquid, where nothing does, or off level 0. */
  growthAt(px: number, py: number): { closure: number; low: number; moist: number; canopy_m: number } | null {
    const L = this.levels[0]!;
    const i = Math.round(px);
    const j = Math.round(py);
    const n = this.s.n;
    if (!this.plants || !L.filled || i < L.ox || j < L.oy || i > L.ox + n - 1 || j > L.oy + n - 1) return null;
    const q = mod(j, n) * n + mod(i, n);
    if (this.look[q * 4 + 3]! > 0.5) return null;
    const p = this.plants;
    return { closure: p[q * 4]! / 255, low: p[q * 4 + 1]! / 255, moist: p[q * 4 + 2]! / 255, canopy_m: p[q * 4 + 3]! / 2 };
  }

  /**
   * What grows round a listener at a local point (m east, north of the site): how closed the woods are and how tall, as
   * the ear weighs them. Each doubling of distance holds as much sound as the last, so each ring counts the same, and a
   * clearing only quiets the rings that lie in it.
   */
  woodsRound(x: number, y: number): { closure: number; canopy_m: number } | null {
    if (!this.plants || !this.levels[0]!.filled) return null;
    let [shut, tall, n] = [0, 0, 0];
    for (const r of WOODS_RINGS_M)
      for (let k = 0; k < 8; k++, n++) {
        const a = (k * Math.PI) / 4;
        const g = this.growthAt(...this.nodeOfLocal(x + r * Math.cos(a), y + r * Math.sin(a)));
        if (g) (shut += g.closure), (tall += g.closure * g.canopy_m);
      }
    return shut > 0 ? { closure: shut / n, canopy_m: tall / shut } : null;
  }

  /** The direction of a point given in level-0 node units on the site's face (beyond the face edge too). */
  dirOfNode(px: number, py: number): V3 {
    return direction(this.face, ((px + 0.5) / this.N0) * 2 - 1, ((py + 0.5) / this.N0) * 2 - 1);
  }

  /** A point in level-0 node units, in the site's local frame (m east, north: the tangent plane's own projection). */
  localOfNode(px: number, py: number): [number, number] {
    return this.localOfDir(this.dirOfNode(px, py));
  }

  /** A direction from the world's centre, in the same frame. */
  private localOfDir(d: V3): [number, number] {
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
    const [mx, my] = this.s.middle ?? [0, 0];
    const [ex, ey] = this.nodeOfLocal(mx + Math.max(-reach, Math.min(reach, eye_x - mx)), my + Math.max(-reach, Math.min(reach, eye_y - my)));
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
        if (this.onTop) this.layTop(L, x0, y0, x1, y1);
      }
      L.filled = true;
      L.version++;
      if (k === 0) this.hurst = this.meanHurst();
      // A node a level keeps is still its own value: every node is a pure function of the kernel's samples and its key.
    }
    return this.baked - before;
  }

  /** The mean Hurst exponent of level 0's nodes that have any roughness (0.8 where none has). */
  private meanHurst(): number {
    let sum = 0;
    let of = 0;
    for (let q = 0; q < this.first.length; q++) if (this.first[q]! > 0) ((sum += this.hurstPct[q]! / 100), of++);
    return of ? sum / of : 0.8;
  }

  /** Level 0's square on the site: its middle (m), half its width in nodes, and the turn from site metres to its nodes (d i/d x, d i/d y, d j/d x, d j/d y). */
  square(): { x: number; y: number; half: number; inv: [number, number, number, number] } {
    const p = levelPlace(this, 0, 0, 0);
    return { x: p.a[0], y: p.a[1], half: (this.s.n - 1) / 2, inv: p.Jinv };
  }

  /**
   * Level 0's grain as a whole, for the coarser ground round it: bare rock's colour over the ground's, less 1, the
   * share mantled, the roughness (`grain`), and how its structures give back the sun (`reflectanceTable`'s first two
   * rows, mixed as the shader mixes them at a node). Over its dry nodes; the roughness over those that have any (NO_SLOPE where none has).
   */
  meanGrain(): { contrast: [number, number, number]; over: number; log2_slope: number; hurst: number; grit: number; numbers: number[] } {
    const c: [number, number, number] = [0, 0, 0];
    let over = 0;
    let slope = 0;
    let of = 0;
    let rough = 0;
    let grit = 0;
    const table = reflectanceTable();
    const numbers = new Array<number>(8).fill(0);
    for (let q = 0; q < this.first.length; q++) {
      if (this.look[q * 4 + 3]! > 0.5) continue;
      of++;
      const s = this.grain[q * 4 + 3]!;
      if (s > NO_SLOPE) ((slope += s), (grit += Math.tan(((STRUCTURES[this.recipe0[q * 4]!]?.rough_deg ?? 0) * Math.PI) / 180)), rough++);
      const [own, second, wb, w] = [this.recipe0[q * 4]!, this.recipe0[q * 4 + 1]!, this.recipe0[q * 4 + 2]! / 510, this.recipe0[q * 4 + 3]! / 255];
      const top = this.recipe1[q * 4]!;
      over += w;
      for (let r = 0; r < 8; r++) numbers[r] = numbers[r]! + (table[own * 12 + r]! * (1 - wb) + table[second * 12 + r]! * wb) * (1 - w) + table[top * 12 + r]! * w;
      for (let b = 0; b < 3; b++) c[b] = c[b]! + this.grain[q * 4 + b]! / Math.max(1e-3, this.look[q * 4 + b]!);
    }
    if (!of) return { contrast: [0, 0, 0], over: 0, log2_slope: NO_SLOPE, hurst: this.hurst, grit: 0, numbers: [...MATT] };
    return { contrast: [c[0] / of, c[1] / of, c[2] / of], over: over / of, log2_slope: rough ? slope / rough : NO_SLOPE, hurst: this.hurst, grit: rough ? grit / rough : 0, numbers: numbers.map((v) => v / of) };
  }

  /**
   * What is drawn on top of the chain: the landforms stamped, the rocks laid on, then the rivers' channels carved
   * through them, and last what was dug out or filled in.
   */
  private layTop(L: Level, x0: number, y0: number, x1: number, y1: number) {
    const n = this.s.n;
    const k = L.k;
    if (this.stamps && k > 0) this.stamps.stamp(L.lf, n, k, this.spacing(k), x0, y0, x1, y1);
    else for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) L.lf[mod(j, n) * n + mod(i, n)] = 0;
    if (k > 0) this.ledges(L, x0, y0, x1, y1);
    if (k > 0 && this.rockClasses.length) this.stampRocks(L, x0, y0, x1, y1);
    this.carves?.carve(L.h, L.lf, n, k, this.spacing(k), x0, y0, x1, y1);
    for (const w of this.works) {
      const nodes = w.wide_m / this.spacing(k);
      const weight = Math.min(1, Math.max(0, (nodes - LANDFORM_RESOLVE_NODES) / LANDFORM_RESOLVE_NODES));
      const box = weight > 0 ? this.boxOf(w, k) : null;
      if (!box) continue;
      const sc = 2 ** k;
      for (let j = Math.max(y0, box[1]); j <= Math.min(y1, box[3]); j++)
        for (let i = Math.max(x0, box[0]); i <= Math.min(x1, box[2]); i++) {
          const q = mod(j, n) * n + mod(i, n);
          const h = L.h[q]! + L.lf[q]!;
          L.lf[q] = L.lf[q]! + (w.one.over(this.dirOfNode(i / sc, j / sc), h) - h) * weight;
        }
    }
  }

  private laidWork(shape: DrawnWork): LaidWork {
    let w = this.laidAs.get(shape);
    if (!w) this.laidAs.set(shape, (w = { shape, one: new GroundWorks([shape], this.s.radius_m), wide_m: workWidth(shape), box: this.box0(shape) }));
    return w;
  }

  /** The nodes of level k a groundwork can reach, inclusive. */
  private boxOf({ box: [x0, y0, x1, y1] }: LaidWork, k: number): [number, number, number, number] {
    const sc = 2 ** k;
    return [Math.floor(x0 * sc), Math.floor(y0 * sc), Math.ceil(x1 * sc), Math.ceil(y1 * sc)];
  }

  /** The same, in level 0's node units. */
  private box0(s: DrawnWork): [number, number, number, number] {
    // A straight run between two points bows off the face's own straight line by its length squared over 8 radii.
    const run = s.line.reduce((most, p, i) => (i ? Math.max(most, Math.hypot(p[0] - s.line[i - 1]![0], ((p[1] - s.line[i - 1]![1] + 540) % 360) - 180) * (Math.PI / 180) * this.s.radius_m) : 0), 0);
    const pad = ((workReach(s, ROCK_MIN_M) + (run * run) / (8 * this.s.radius_m)) / this.s.spacing_m) * WORK_BOX_SLACK + 1;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [la, lo] of s.line) {
      const f = siteFrame(la, lo).up;
      const { u, v } = faceCoords(this.face, f);
      const x = ((u + 1) / 2) * this.N0 - 0.5;
      const y = ((v + 1) / 2) * this.N0 - 0.5;
      ((x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y)));
    }
    return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
  }

  /**
   * Lay these groundworks in place of the last ones. Only the nodes under a work that changed are laid again, and
   * nothing is baked: the ground below them is as it was. Returns how many nodes were laid.
   */
  setWorks(now: readonly DrawnWork[]): number {
    const changed = changedShapes(this.laid, now);
    if (!changed.length) return 0;
    this.laid = [...now];
    const here = this.frame.up;
    // A work past the horizon of the site's face cannot be in any level's window.
    const near = (s: DrawnWork) => s.line.some(([la, lo]) => dot(siteFrame(la, lo).up, here) > 0.5);
    this.works = now.filter(near).map((shape) => this.laidWork(shape));
    this.ruts = rutGroups(this.works.flatMap(({ shape: s }): RutRun[] => {
      if (s.ruts_m === undefined || !("by_m" in s.change)) return [];
      const more = { apart: s.ruts_m / 2, half: s.half_width_m, side: s.side_m, depth: -s.change.by_m };
      const at = s.line.map((p) => this.localOfDir(siteFrame(...p).up));
      return at.slice(1).map(([bx, by], i) => ({ ax: at[i]![0], ay: at[i]![1], bx, by, ...more }));
    }));
    this.onTop ||= this.works.length > 0;
    const n = this.s.n;
    let laid = 0;
    for (const L of this.levels) {
      if (!L.filled) continue;
      for (const s of changed) {
        const b = this.boxOf(this.laidWork(s), L.k);
        const [x0, y0, x1, y1] = [Math.max(b[0], L.ox), Math.max(b[1], L.oy), Math.min(b[2], L.ox + n - 1), Math.min(b[3], L.oy + n - 1)];
        if (x0 > x1 || y0 > y1) continue;
        // What grows is level 0's own look: cleared where the ground is fresh, back where it is not.
        if (L.k === 0 && this.plants) for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) this.bakeKernel(i, j);
        this.layTop(L, x0, y0, x1, y1);
        laid += (x1 - x0 + 1) * (y1 - y0 + 1);
        L.version++;
      }
    }
    return laid;
  }

  /** Whether every level up to `finest` is baked and current. */
  ready(finest = this.levels.length - 1): boolean {
    return this.levels.slice(0, finest + 1).every((l) => l.filled);
  }

  /** What the open ground of a rock looks like here, worked out once for the tiles. */
  private open(material: number): ReturnType<ReturnType<typeof openGround>> {
    return (this.opens ??= openGround(this.s.tiles))(material);
  }
  private opens: ReturnType<typeof openGround> | undefined;

  /** Level 0: the kernel's own sample at node (i, j); where no tile was given, from `beyond`. */
  private bakeKernel(i: number, j: number) {
    const s = this.s;
    const S = s.samples;
    const n = s.n;
    const q = mod(j, n) * n + mod(i, n);
    let z: number, cover: number, material: number, albedo: number, age = 0;
    let rough = s.detail.roughness_m !== undefined && s.detail.roughness_m > 0 ? s.detail.roughness_m : 0;
    let hurst = Number.isFinite(s.detail.hurst) ? Math.round(s.detail.hurst! * 100) : -1;
    let rockShare = s.detail.rock_share !== undefined && s.detail.rock_share > 0 ? s.detail.rock_share : 0;
    let rockMax = s.detail.rock_max_m !== undefined && s.detail.rock_max_m > 0 ? s.detail.rock_max_m : 0;
    let slope = 0;
    let snow = 0;
    let dust = 0;
    let sand = 0;
    let grain: number | undefined, crack: number | undefined, crackM: number | undefined, bed: number | undefined, bedM: number | undefined, bedDir: number | undefined;
    let layer: [number, number, number, number, number] | undefined;
    let plants: GroundPoint["plants"];
    let bare: GroundPoint["bare"];
    let rock: GroundPoint["bare"];
    if (this.plants) this.plants.fill(0, q * 4, q * 4 + 4);
    let canopy = 0;
    /** The liquid's depth where it is not the sea's: a lake's own (L7j). */
    let deep: number | undefined;
    const inFace = i >= 0 && j >= 0 && i < this.N0 && j < this.N0;
    const t = inFace ? this.byKey.get(`${this.face}/${s.level}/${Math.floor(i / S)}/${Math.floor(j / S)}`) : undefined;
    const d = s.lump ? this.dirOfNode(i, j) : null;
    if (t) {
      const a = (j - Math.floor(j / S) * S) * S + (i - Math.floor(i / S) * S);
      z = t.elevation_dm[a]! / 10;
      cover = t.cover[a]!;
      if ((t.lake_dm?.[a] ?? 0) > 0) deep = t.lake_dm![a]! / 10;
      material = t.material[a]!;
      albedo = t.albedo[a]! / 1000;
      age = t.surface_age_myr[a] ?? 0;
      plants = plantsAt(t, a);
      const own = bareAt(t, a);
      if (own) ((bare = own.bare), (rock = own.rock));
      const lv = t.living;
      if (this.plants && lv) {
        const tall = lv.canopy_dm[a]! / 10;
        let [closure, low] = [lv.closure[a]!, lv.ground[a]!];
        const open = cover === 0 && s.living ? this.keptAt(i, j) : 0;
        if (open > 0) {
          const k = keptOpen(s.living!, closure / 255, low / 255, lv.moist[a]! / 255, open);
          const thin = 1 - KEPT_WORN * open * grove(s.seed + 1, i / KEPT_PATCH, j / KEPT_PATCH);
          [closure, low] = [Math.round(k.closure * 255), Math.round(k.low * thin * 255)];
          plants = [k.rgba[0], k.rgba[1], k.rgba[2], Math.round(k.rgba[3] * thin)];
        }
        this.plants.set([closure, low, lv.moist[a]!, Math.min(255, Math.round(tall * 2))], q * 4);
        // No carpet of far crowns over what is built. The plants themselves are asked one by one (ground-plants.ts): a
        // node here is tens of metres across, and clearing the whole of it for a track left a bare field either side.
        if (!this.unwooded(...this.localOfNode(i, j), s.spacing_m / 2) && !((s.clear?.length || s.worn?.length || this.works.length || s.drowned) && this.cleared(...this.localOfNode(i, j), s.spacing_m / 2))) canopy = (tall * closure) / 255;
      }
      const gt = this.charByKey.get(`${this.face}/${s.level}/${Math.floor(i / S)}/${Math.floor(j / S)}`);
      const g = gt;
      const step = gt ? S / gt.samples : 1;
      const ga = gt ? Math.floor((j - Math.floor(j / S) * S) / step) * gt.samples + Math.floor((i - Math.floor(i / S) * S) / step) : a;
      const gr = g?.channels.roughness_mm?.[ga];
      const rs = g?.channels.rock_share_pm?.[ga];
      if (g && rs !== undefined) {
        const rm = g.channels.rock_max_cm?.[ga];
        rockShare = rs === NONE16 ? 0 : rs / 1000;
        rockMax = rm === undefined || rm === NONE16 ? 0 : rm / 100;
      }
      slope = (t.slope_ddeg[a] ?? 0) / 10;
      snow = (t.snow?.[a] ?? 0) / 255;
      // Absent dust on a world with air: the whole tile is mantled (globe.ts SurfaceTile.dust).
      dust = t.dust ? t.dust[a]! / 255 : s.air ? 1 : 0;
      // Loose sand caught on a crater floor (kernel channel `sand`, "Draw rays, caps and marks"; absent: none).
      sand = (t.sand?.[a] ?? 0) / 255;
      if (g) {
        const ch = g.channels;
        const v16 = (c: string) => {
          const x = ch[c]?.[ga];
          return x === undefined || x === NONE16 ? undefined : x;
        };
        const v8 = (c: string) => {
          const x = ch[c]?.[ga];
          return x === undefined || x === NONE8 ? undefined : x;
        };
        const gu = v16("grain_um");
        grain = gu === undefined ? undefined : gu / 1e6;
        crack = v8("crack");
        const cc = v16("crack_cm");
        crackM = cc === undefined ? undefined : cc / 100;
        bed = v8("bedform");
        const bc = v16("bedform_cm");
        bedM = bc === undefined ? undefined : bc / 100;
        const bd = v8("bedform_dir");
        bedDir = bd === undefined ? undefined : (bd / 256) * 2 * Math.PI;
        const ld = v16("layer_dm");
        layer = ld === undefined ? undefined : [ld, v8("layer_contrast_pct") ?? 0, v8("hard_share_pct") ?? 0, v8("dip_deg") ?? 0, v8("dip_dir") ?? 0];
      }
      if (g && gr !== undefined) {
        // The kernel's own number for this sample: none (under a liquid) draws nothing.
        rough = gr === NONE16 ? 0 : gr / 1000;
        const gh = g.channels.hurst_pct?.[ga];
        hurst = gh === undefined || gh === NONE8 ? -1 : gh;
      }
    } else {
      const b = s.beyond(d ?? this.dirOfNode(i, j));
      z = b.z;
      cover = b.cover;
      deep = b.depth;
      material = b.material;
      albedo = b.albedo;
      plants = b.plants;
      bare = b.bare;
    }
    if (d && s.lump) z += (s.lump(d) - 1) * s.radius_m;
    const L = this.levels[0]!;
    // The drawn ground is the floor; where a liquid covers it the sea is drawn over it as its own surface.
    L.h[q] = z;
    const depth = cover !== 0 ? (deep ?? Math.max(0, (s.sea_m ?? 0) - z)) : 0;
    // Ice on land is ground (snow structures, rocks where the kernel has them); only a liquid or sea ice is wet.
    const wet = wetCover(cover, depth);
    // A sea is a sheet of its own, seen from over it: what is drawn here shows only where the ground stands out of it, the
    // shore between this sample and a dry one. So the bed is coloured as the open ground it is there. Drawn as sea floor,
    // a strip of sand tens of metres wide was smooth, dark and shone like water, and turned to sand in one picture as the
    // sea left its sample (Ixora, 29 Dec 2026).
    const floor = wet && isSea(cover);
    // Its bumps and rocks come out over the last of the water, not at once; deeper they stay flat, or a rough shelf
    // would grow islands. A lake's own level is not known here, so its bed stays flat.
    const out = !wet ? 1 : floor && z <= (s.sea_m ?? 0) ? Math.max(0, 1 - depth / SHOAL_M) : 0;
    const shown = floor ? this.open(material) : null;
    if (shown?.bare && !bare) ((bare = shown.bare), (rock = shown.rock));
    const c = groundColours(floor ? { z, cover: 0, material, albedo: shown ? shown.albedo / 1000 : albedo, depth: 0, ...(bare ? { bare } : {}) } : { z, cover, material, albedo, depth, ...(this.liquid ? { liquid: this.liquid } : {}), ...(bare && !wet ? { bare } : {}), ...(plants && !wet ? { plants } : {}) });
    this.look.set([c.albedo[0], c.albedo[1], c.albedo[2], !wet ? -canopy : out > 0 ? 0 : 1], q * 4);
    const over = snow > 0.02 ? snow : s.air ? dust : 0;
    const contrast = bare && rock && (!wet || floor) ? coverContrast(bare, rock, over) : ([0, 0, 0] as const);
    this.material[q] = material;
    this.era[q] = ageBucket(age);
    const bump0 = Math.min(rough, FIRST_BUMP_CAP * s.spacing_m);
    this.first[q] = bump0 * out;
    this.bedDm[q] = layer ? layer[0] : 0;
    this.bedContrast[q] = layer ? layer[1] : 0;
    this.bedHard[q] = layer ? layer[2] : 0;
    this.dipDeg[q] = layer ? layer[3] : 0;
    this.dipDir[q] = layer ? layer[4] : 0;
    this.hurstPct[q] = hurst >= 0 ? Math.min(100, hurst) : Math.round((MATERIAL_SHAPE[material]?.hurst ?? 0.8) * 100);
    this.grain.set([contrast[0], contrast[1], contrast[2], wet && !floor ? NO_SLOPE : slopeAtMetre(bump0, s.spacing_m, this.hurstPct[q]! / 100)], q * 4);
    // No rocks under a liquid (the bed is drawn smooth under the sea's own surface).
    this.rockShare[q] = rockShare * out;
    this.rockMax[q] = rockMax;
    this.rockRound[q] = Math.round(255 * rockRoundness(this.era[q]!, slope));
    for (const row of this.cellCache) if (row) row[q] = undefined;
    // The ground recipe (GU4): which structures, at what scale, under what overlay, from the kernel's numbers.
    const rc = recipeOf({ material, era: this.era[q]!, snow, dust, sand, air: !!s.air, grain_m: grain, crack, crack_m: crackM, bedform: bed, bedform_m: bedM, bedform_dir_rad: bedDir, rock_share: this.rockShare[q]!, roundness: this.rockRound[q]! / 255 });
    packRecipe(rc, this.recipe0, this.recipe1, q);
    this.structuresUsed.add(rc.a);
    if (rc.wb > 0) this.structuresUsed.add(rc.b);
    if (rc.share > 0) this.structuresUsed.add(rc.over);
    // Any drawn slope may stand steep at a finer level than this sample: its face and the talus below it are wanted too.
    this.structuresUsed.add(cliffOf(rc.a));
    this.structuresUsed.add(STRUCTURE[TALUS]!);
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

  /** Each class's numbers per level-0 node, worked once while the node is kept (undefined: not yet; null: none). */
  private cellCache: (CellGround | null | undefined)[][] = [];

  /** A class's numbers under a cell centre (level-0 node units), from the kept per-node numbers. */
  cellAt: CellAt = (px, py, c, cell_m) => {
    const L = this.levels[0]!;
    const i = Math.round(px);
    const j = Math.round(py);
    const n = this.s.n;
    if (!L.filled || i < L.ox || j < L.oy || i > L.ox + n - 1 || j > L.oy + n - 1) return null;
    const q = mod(j, n) * n + mod(i, n);
    const row = (this.cellCache[c] ??= []);
    let g = row[q];
    if (g === undefined) g = row[q] = cellGround(this.rockGround(px, py), cell_m);
    return g;
  };

  /** The kernel's rocks under a point in level-0 node units (null outside level 0's square, or where none). */
  rockGround = (px: number, py: number): RockGround | null => {
    const L = this.levels[0]!;
    const i = Math.round(px);
    const j = Math.round(py);
    const n = this.s.n;
    if (!L.filled || i < L.ox || j < L.oy || i > L.ox + n - 1 || j > L.oy + n - 1) return null;
    const q = mod(j, n) * n + mod(i, n);
    const share = this.rockShare[q]!;
    if (!(share > 0)) return null;
    return { share, max_m: this.rockMax[q]!, roundness: this.rockRound[q]! / 255 };
  };

  /** The rocks whose cells overlap a rectangle of level-0 node units, less any standing in an opening cut into the ground. */
  rocksIn(x0: number, y0: number, x1: number, y1: number, classes: readonly number[] = this.rockClasses): Rock[] {
    const all = rocksIn(this.s.seed, this.face, classes, this.s.spacing_m, x0, y0, x1, y1, this.cellAt);
    const cut = this.s.cut;
    if (!cut && !this.s.clear?.length && !this.s.worn?.length && !this.works.length && !this.s.drowned) return all;
    return all.filter((r) => {
      const [x, y] = this.localOfNode(r.px, r.py);
      return !(cut && cut.at(x, y) > 0) && !this.cleared(x, y, r.d / 2, r.d / 2, r.d);
    });
  }

  /** The highest rock that stands over `least_m` high within `r_m` of a spot, m (0: none). */
  boulderAt(x: number, y: number, r_m: number, least_m: number): number {
    // No rock stands more than ROCK_TALL of its width.
    const classes = this.rockClasses.filter((c) => (this.s.spacing_m / 2 ** c) * CELL_HI * ROCK_TALL > least_m);
    if (!classes.length || !this.levels[0]!.filled) return 0;
    const [px, py] = this.nodeOfLocal(x, y);
    const span = (r_m / this.s.spacing_m) * WORK_BOX_SLACK;
    let high = 0;
    for (const r of this.rocksIn(px - span, py - span, px + span, py + span, classes)) {
      if (!(r.h > Math.max(least_m, high))) continue;
      const [rx, ry] = this.localOfNode(r.px, r.py);
      if (Math.hypot(rx - x, ry - y) < r_m + r.b / 2) high = r.h;
    }
    return high;
  }

  /**
   * Is this spot on ground freshly dug or filled, where nothing grows and no rock lies yet? Ground that was only swept
   * keeps the stones too big to move: `stone_m` is the width of the one asked about (0: a plant).
   */
  private fresh(x: number, y: number, stone_m = 0): boolean {
    if (!this.works.length) return false;
    const [px, py] = this.nodeOfLocal(x, y);
    const d = this.dirOfNode(px, py);
    return this.works.some((w) => !w.shape.grown && (w.shape.sweeps && stone_m > 0 ? stone_m <= stoneSwept(w.shape.sweeps, w.one.off(d)) : w.one.share(d) > 0.1));
  }

  /** The vehicles' tracks nearest to a local point (ground-tracks.ts). */
  rutsNear(x: number, y: number): readonly RutGroup[] {
    return nearestRuts(this.ruts, x, y);
  }

  /** How far from the eye the levels up to `finest` still show a rut this wide as shape, m (0: none does). */
  rutsShaped(wide_m: number, finest: number): number {
    for (let k = finest; k > 0; k--) if (wide_m / this.spacing(k) < 1.5 * LANDFORM_RESOLVE_NODES) return k === finest ? 0 : (this.s.n / 2) * this.spacing(k + 1);
    return (this.s.n / 2) * this.spacing(0);
  }

  /** The nearest blast zones to a local point, at most `most`: the middle and how far out the ground's old skin is gone, m. */
  sweptNear(x: number, y: number, most: number): { x: number; y: number; r: number }[] {
    const out: { x: number; y: number; r: number; d: number }[] = [];
    for (const { shape: s } of this.works) {
      if (s.grown || !s.sweeps?.bared_m) continue;
      const [ax, ay] = this.localOfDir(siteFrame(...s.line[0]!).up);
      out.push({ x: ax, y: ay, r: s.sweeps.bared_m, d: Math.hypot(ax - x, ay - y) });
    }
    return out.sort((a, b) => a.d - b.d).slice(0, most);
  }

  /** The drawn ground's height at a local point before anyone dug or filled there, m; NaN where nothing is baked. */
  heightBeforeWorks(x: number, y: number): number {
    if (!this.works.length) return this.heightAt(x, y);
    const [p0x, p0y] = this.nodeOfLocal(x, y);
    for (let k = this.levels.length - 1; k >= 0; k--) {
      const [px, py] = [p0x * 2 ** k, p0y * 2 ** k];
      if (!this.holds(k, px, py)) continue;
      // The four nodes round it laid without the works, read, and laid back: nothing drawn changes.
      const L = this.levels[k]!;
      const [i, j] = [Math.floor(px), Math.floor(py)];
      const works = this.works;
      this.works = [];
      this.layTop(L, i, j, i + 1, j + 1);
      const z = this.heightAt(x, y);
      this.works = works;
      this.layTop(L, i, j, i + 1, j + 1);
      return z;
    }
    return Number.NaN;
  }

  /** Is this spot kept clear of trees and bushes, or (`low`) of everything that grows? `more`: how far a plant here reaches. */
  unwooded(x: number, y: number, more = 0, low = false): boolean {
    return !!this.s.woods?.some((c) => Math.hypot(x - c.x, y - c.y) < (low ? (c.low ?? -Infinity) : c.r) + more);
  }

  /**
   * How far people have opened the wood at a level-0 node, 0..1: wholly inside the ground they keep, then less and less
   * over KEPT_EDGE of its size past that, here sooner and there later. A clearing cut to a circle showed from above as one
   * (Starbase, 31 Dec 2026).
   */
  private keptAt(i: number, j: number): number {
    const kept = this.s.woods?.filter((c) => c.kept);
    if (!kept?.length) return 0;
    const [x, y] = this.localOfNode(i, j);
    let open = 0;
    for (const c of kept) {
      const past = Math.hypot(x - c.x, y - c.y) - c.r;
      const edge = KEPT_EDGE * c.r;
      if (past >= 1.5 * edge) continue;
      const m = this.s.spacing_m / (3 * GROVE_M);
      const t = Math.max(0, Math.min(1, past / (edge * (0.5 + grove(this.s.seed, i * m, j * m)))));
      open = Math.max(open, 1 - t * t * (3 - 2 * t));
    }
    return open;
  }

  /** Is this spot (and `more` metres round it) on ground cleared for something built? Worn ground asks only for `foot`. */
  cleared(x: number, y: number, more = 0, foot = more, stone_m = 0): boolean {
    return !!this.s.clear?.some((c) => Math.hypot(x - c.x, y - c.y) < c.r + more) || !!this.s.worn?.some((w) => offStrip(w, x, y) < foot) || this.fresh(x, y, stone_m) || !!this.s.drowned?.(x, y);
  }

  /**
   * How much ground level 0 is sure to lie on round the middle, for an eye anywhere within `roam_m` of it each way, m:
   * half the widest square along east and north that it always covers, the radius of the widest circle it always covers,
   * and how far east, west, north or south it reaches with the eye in the middle. It is a square of the cube face's nodes: turned from north by
   * up to 45 degrees, its nodes nearer together than the kernel's spacing says away from the face's middle. So what the
   * coarser ground leaves open for it is measured here, never from the spacing.
   */
  coverage(roam_m: number): { square_m: number; circle_m: number; out_m: number } {
    const [mx, my] = this.s.middle ?? [0, 0];
    // The levels sit on even nodes, and the outermost cell is not read.
    const half = (this.s.n - 1) / 2 - 2;
    const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]] as const;
    const eyes = corners.map(([a, b]) => this.nodeOfLocal(mx + a * roam_m, my + b * roam_m));
    /** The furthest along a way (not a unit: 1 in its larger part or its length) that every one of those squares holds. */
    const along = (a: number, b: number): number => {
      let [lo, hi] = [0, 4 * half * this.s.spacing_m];
      for (let i = 0; i < 32; i++) {
        const t = (lo + hi) / 2;
        const [u, v] = this.nodeOfLocal(mx + a * t, my + b * t);
        if (eyes.every(([p, q]) => Math.abs(u - p) <= half && Math.abs(v - q) <= half)) lo = t;
        else hi = t;
      }
      return lo;
    };
    const round = Array.from({ length: 32 }, (_, i) => along(Math.cos((i * Math.PI) / 16), Math.sin((i * Math.PI) / 16)));
    const [p, q] = this.nodeOfLocal(mx, my);
    const rim = corners.map(([a, b]) => this.localOfNode(p + a * (half + 3), q + b * (half + 3)));
    return {
      square_m: Math.min(...corners.map(([a, b]) => along(a, b))),
      circle_m: Math.min(...round),
      out_m: Math.max(...rim.map(([x, y]) => Math.max(Math.abs(x - mx), Math.abs(y - my)))),
    };
  }

  /** Metres east and north per level-0 node unit along i and along j, at a point: [dxdi, dxdj, dydi, dydj]. */
  metresPerNode(px: number, py: number): [number, number, number, number] {
    const a = this.localOfNode(px - 0.5, py);
    const b = this.localOfNode(px + 0.5, py);
    const c = this.localOfNode(px, py - 0.5);
    const d = this.localOfNode(px, py + 0.5);
    return [b[0] - a[0], d[0] - c[0], b[1] - a[1], d[1] - c[1]];
  }

  /**
   * Lay the rocks on a rectangle of level k's nodes (inclusive): each rock with STAMP_FROM_NODES nodes or more across
   * at this level adds its profile to `lf`, faded in to twice that. Rocks are summed in the order the scatter lists them
   * (class, then row, then column), so a node's value is the same whichever way the eye walked up.
   */
  /**
   * Ledges where layered rock stands on a slope (GU3e, research item 3): each bed's height is reshaped within it so a
   * hard bed stands steep in its middle and caps flat at its edges, a soft bed weathers back to a gentler slope, by the
   * kernel's beds (ground-beds.ts `bedAt`, the mirror of `ground::bed_at`). The reshaping is zero-mean over each bed
   * (a sine over the bed, so a slope keeps its average height and no fact moves), only on slopes, and only on levels
   * fine enough to draw a bed (a quarter of its thickness or finer). Heights in the site's frame (fudge GU3e-ledges).
   */
  private ledges(L: Level, x0: number, y0: number, x1: number, y1: number) {
    const k = L.k;
    const n = this.s.n;
    const sp = this.spacing(k);
    const sc = 2 ** k;
    const H = L.h;
    const F = L.lf;
    const seed = this.s.seed;
    for (let j = y0; j <= y1; j++) {
      const j0 = Math.floor((j + sc / 2) / sc);
      const row = mod(j, n) * n;
      const rn = mod(j + 1, n) * n;
      const rs = mod(j - 1, n) * n;
      for (let i = x0; i <= x1; i++) {
        const q0 = mod(j0, n) * n + mod(Math.floor((i + sc / 2) / sc), n);
        const dm = this.bedDm[q0]!;
        if (!dm) continue;
        const thick = dm / 10;
        const fine = smooth(thick / 2, thick / 6, sp);
        if (!(fine > 0)) continue;
        const q = row + mod(i, n);
        const ie = mod(i + 1, n);
        const iw = mod(i - 1, n);
        const gx = (H[row + ie]! + F[row + ie]! - H[row + iw]! - F[row + iw]!) / (2 * sp);
        const gy = (H[rn + mod(i, n)]! + F[rn + mod(i, n)]! - H[rs + mod(i, n)]! - F[rs + mod(i, n)]!) / (2 * sp);
        const onSlope = smooth(LEDGE_SLOPE_FROM, LEDGE_SLOPE_FULL, Math.hypot(gx, gy));
        if (!(onSlope > 0)) continue;
        const [x, y] = this.localOfNode(i / sc, j / sc);
        const layers = { bed_m: thick, contrast: this.bedContrast[q0]! / 100, hard_share: this.bedHard[q0]! / 100, soluble_share: 0, dip_deg: this.dipDeg[q0]!, dip_dir_rad: (this.dipDir[q0]! / 256) * 2 * Math.PI };
        const z = H[q]! + F[q]!;
        const b = bedAt(seed, bedHeight(layers, z, x, y), thick, layers.contrast, layers.hard_share, 0);
        const span = b.top_m - b.base_m;
        const t = (bedHeight(layers, z, x, y) - b.base_m) / span;
        // Hard: steep middle, flat caps (k > 0); soft: the reverse (k < 0); both by the beds' contrast.
        const kk = (b.hardness >= 1 ? LEDGE_HARD : -LEDGE_SOFT) * layers.contrast;
        F[q] = F[q]! - ((kk * span * Math.sin(2 * Math.PI * t)) / (2 * Math.PI)) * onSlope * fine;
      }
    }
  }

  private stampRocks(L: Level, x0: number, y0: number, x1: number, y1: number) {
    const k = L.k;
    const n = this.s.n;
    const sp = this.spacing(k);
    const sc = 2 ** k;
    const classes = this.rockClasses.filter((c) => stampWeight((this.s.spacing_m / 2 ** c) * CELL_HI, sp) > 0);
    if (!classes.length) return;
    // Where rocks lie over each other the ground is lifted to the highest, not by their sum, which stood out over them all.
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) L.rk[mod(j, n) * n + mod(i, n)] = 0;
    const rocks = this.rocksIn(x0 / sc, y0 / sc, x1 / sc, y1 / sc, classes);
    for (const r of rocks) {
      const w = stampWeight(r.d, sp);
      if (!(w > 0)) continue;
      const J = this.metresPerNode(r.px, r.py);
      const unit = Math.min(Math.hypot(J[0], J[2]), Math.hypot(J[1], J[3]));
      // The rock's reach in level-k nodes (its long half-axis, with room for the face's stretch).
      const reach = ((r.a / 2) / unit) * sc * 1.1 + 1;
      const foot = this.rockFoot(r);
      // The ground falls from the last node on a rock to the first one off it, so its bump keeps a node inside the rock's
      // edge (at most a third of the way in), or that fall stands out round the drawn shape as teeth.
      const inside = (axis: number) => 1 / Math.max(2 / 3, 1 - (2 * unit) / (sc * axis));
      const [in_a, in_b] = [inside(r.a), inside(r.b)];
      const ci = r.px * sc;
      const cj = r.py * sc;
      const i0 = Math.max(x0, Math.floor(ci - reach));
      const i1 = Math.min(x1, Math.ceil(ci + reach));
      const j0 = Math.max(y0, Math.floor(cj - reach));
      const j1 = Math.min(y1, Math.ceil(cj + reach));
      for (let j = j0; j <= j1; j++) {
        const dj = (j - cj) / sc;
        const row = mod(j, n) * n;
        for (let i = i0; i <= i1; i++) {
          const di = (i - ci) / sc;
          const ex = J[0] * di + J[1] * dj;
          const ny = J[2] * di + J[3] * dj;
          const z = rockProfile(r, (r.cos * ex + r.sin * ny) * in_a, (-r.sin * ex + r.cos * ny) * in_b);
          if (z > 0) {
            const q = row + mod(i, n);
            L.rk[q] = Math.max(L.rk[q]!, w * rockLift(z, foot + z - L.h[q]! - L.lf[q]!));
          }
        }
      }
    }
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        const q = mod(j, n) * n + mod(i, n);
        L.lf[q] = L.lf[q]! + L.rk[q]!;
      }
  }

  /**
   * The rocks round the eye worth drawing as shapes (wider than `min_m`, each within `per_m` times its width of the
   * eye, and in the drawn ground), nearest and widest first, at most `cap`: each with its centre in local metres and
   * the ground it sits on (the drawn ground less its own stamp).
   */
  rocksNear(eye_x: number, eye_y: number, cap: number, min_m = 0.1, per_m = 120): NearRock[] {
    if (cap <= 0) return [];
    const out: NearRock[] = [];
    for (const c of this.rockClasses) out.push(...this.rocksNearIn(c, eye_x, eye_y, min_m, per_m));
    out.sort((a, b) => a.rank - b.rank);
    return out.slice(0, cap);
  }

  /** A rock's id on its world, as the kernel knows it (crates/sse-surface/src/rocks.rs `RockCell`): the level of a grid
   * whose cells are its class's, then its cell. */
  rockId(r: { c: number; i: number; j: number }): string {
    return `rock@${this.face}.${this.s.level + Math.round(Math.log2(this.s.samples)) + r.c}.${r.i}.${r.j}`;
  }

  /** One class's rocks round an eye `above_m` over the ground, worth drawing as shapes (as `rocksNear`, unsorted; empty for a class too small, or too small to see from there). */
  rocksNearIn(c: number, eye_x: number, eye_y: number, min_m = 0.1, per_m = 120, above_m = 0): NearRock[] {
    const out: NearRock[] = [];
    for (const row of this.rocksNearRows(c, eye_x, eye_y, min_m, per_m, above_m)) for (const r of row) out.push(r);
    return out;
  }

  /** The finest level too coarse to show a rock `d_m` wide (`stampWeight`): the one whose ground it stands on. */
  footLevel(d_m: number): number {
    let k = 0;
    while (k + 1 < this.levels.length && stampWeight(d_m, this.spacing(k + 1)) <= 0) k++;
    return k;
  }

  /** The top of what stands on the ground at a point (local metres), rocks and pebbles as their drawn shapes reach, `over` times their size; NaN where none does. */
  rockTop(x: number, y: number, over: number): number {
    const [px, py] = this.nodeOfLocal(x, y);
    let top = Number.NaN;
    const [xi, xj, yi, yj] = this.metresPerNode(px, py);
    for (const r of this.rocksIn(px, py, px, py, [...this.rockClasses, ...this.pebbleClasses])) {
      const [di, dj] = [px - r.px, py - r.py];
      const [e, n] = [di * xi + dj * xj, di * yi + dj * yj];
      const up = rockProfile(r, (e * r.cos + n * r.sin) / over, (n * r.cos - e * r.sin) / over);
      if (!(up > 0)) continue;
      const z = this.rockFoot(r) + up * over;
      if (!(z <= top)) top = z;
    }
    return top;
  }

  /** How many levels, from the coarsest, hold ground now. */
  get filledLevels(): number {
    let k = 0;
    while (k < this.levels.length && this.levels[k]!.filled) k++;
    return k;
  }

  /**
   * The ground a rock stands on, without any rock's bump: at its middle, on `footLevel`. The same whichever level it is
   * drawn on and from wherever it is seen, so its bump and its shape, worked at different times, always meet.
   */
  private rockFoot(r: Rock): number {
    return this.heightAtNode(r.px, r.py, this.footLevel(r.d), Number.NaN, Number.NaN, true);
  }

  /** `rocksNearIn` a row of cells at a time (the array is used again for the next row), so a frame can stop between rows. */
  *rocksNearRows(c: number, eye_x: number, eye_y: number, min_m = 0.1, per_m = 120, above_m = 0): Generator<NearRock[], void, void> {
    const cell = this.s.spacing_m / 2 ** c;
    if (!(this.rockClasses.includes(c) || this.pebbleClasses.includes(c)) || cell * CELL_HI < min_m || per_m * cell * CELL_HI <= above_m || !this.levels[0]!.filled) return;
    const [ex, ey] = this.nodeOfLocal(eye_x, eye_y);
    // Local metres of a point in level-0 node units by level 0's second-order expansion round the eye (exact to
    // centimetres over its whole square: levelPlace), instead of the cube mapping for every rock.
    const P = levelPlace(this, 0, eye_x, eye_y);
    const cut = this.s.cut;
    const out: NearRock[] = [];
    const n = this.s.n;
    const span = Math.sqrt((per_m * cell * CELL_HI) ** 2 - above_m * above_m) / this.s.spacing_m;
    const box = cellsOver(c, ex - span, ey - span, ex + span, ey + span);
    for (let j = box.j0; j <= box.j1; j++) {
      out.length = 0;
      for (let i = box.i0; i <= box.i1; i++) {
        const r = rockOfCell(this.s.seed, this.face, c, i, j, cell, this.cellAt);
        if (!r || r.d < min_m) continue;
        const [lx, ly] = placeOf(P, r.px - P.cx, r.py - P.cy);
        const dist = Math.hypot(lx, ly, above_m);
        if (dist > per_m * r.d) continue;
        const x = lx + eye_x;
        const y = ly + eye_y;
        if ((cut && cut.at(x, y) > 0) || this.cleared(x, y, r.d / 2, r.d / 2, r.d)) continue;
        const z = this.rockFoot(r);
        if (!Number.isFinite(z)) continue;
        const q0 = mod(Math.round(r.py), n) * n + mod(Math.round(r.px), n);
        out.push({ rock: r, x, y, z, q0, rank: dist / r.d });
      }
      yield out;
    }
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
    return this.levelAtNode(p0x, p0y, finest);
  }

  /** The finest filled level holding a point in level-0 node units, or -1. */
  levelAtNode(p0x: number, p0y: number, finest = this.levels.length - 1): number {
    for (let k = Math.min(finest, this.levels.length - 1); k >= 0; k--) if (this.holds(k, p0x * 2 ** k, p0y * 2 ** k)) return k;
    return -1;
  }

  /** The drawn ground's height at a local point (the walk follows it): bilinear on the finest level holding it; NaN outside every level. */
  heightAt(x: number, y: number, finest = this.levels.length - 1): number {
    const [p0x, p0y] = this.nodeOfLocal(x, y);
    return this.heightAtNode(p0x, p0y, finest, x, y);
  }

  /** The drawn ground's height at a point in level-0 node units (its local point, for the cuts, if known). */
  heightAtNode(p0x: number, p0y: number, finest = this.levels.length - 1, x = Number.NaN, y = Number.NaN, bare = false): number {
    if (!bare && this.s.cut && !Number.isFinite(x)) [x, y] = this.localOfNode(p0x, p0y);
    for (let k = Math.min(finest, this.levels.length - 1); k >= 0; k--) {
      const px = p0x * 2 ** k;
      const py = p0y * 2 ** k;
      if (this.holds(k, px, py)) return bilinear(this.levels[k]!.h, this.s.n, px, py) + (this.onTop ? bilinear(this.levels[k]!.lf, this.s.n, px, py) - (bare ? bilinear(this.levels[k]!.rk, this.s.n, px, py) : 0) : 0) - (bare ? 0 : (this.s.cut?.at(x, y) ?? 0));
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

/** The widest classes are worked only up to blocks this wide, m (the kernel's largest blocks stay well under it). */
export const ROCK_CLASSES_UP_TO_M = 16;

/**
 * How round a node's rocks are, 0 angular to 1 round: old ground wears blocks round, fresh ground and steep slopes
 * (talus) break angular ones. A stand-in rule, fudge register "Rocks: shape from age and slope": whole doublings of
 * age in Myr over 12 (4 Gyr ground is round), less the share of the way to 35 degrees.
 */
export function rockRoundness(era: number, slope_deg: number): number {
  return Math.max(0, Math.min(1, era / 12) * (1 - Math.min(1, slope_deg / 35)));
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

/** The finest level worth drawing for an eye `above_m` over the ground: one whose half-width is at least the height (nobody sees 2 cm bumps from 3 km up), and the close ones from close to the ground alone. */
export function finestFor(c: GroundClipmap, above_m: number): number {
  const half = (c.s.n - 1) / 2;
  const usual = c.levels.length - 1 - (c.s.close_levels ?? 0);
  let k = above_m < CLOSE_FROM_M ? c.levels.length - 1 : usual;
  while (k > 0 && half * c.spacing(k) < (k > usual ? above_m : Math.max(1, above_m))) k--;
  return k;
}
