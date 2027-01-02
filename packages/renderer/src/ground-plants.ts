// Plants near the eye (VG5): which stands where, how big it is and what it is shaped like. How much grows on a patch
// of ground, how tall, and what kinds a world has are the kernel's (op `read_living_cover`: living-look.ts,
// ui-contract living.ts); which plant stands on which spot is drawn, keyed to the place by whole numbers like the
// rocks (ground-rocks.ts), so walking away and back finds the same tree.
//
// Three storeys, each on its own cells of the cube face: tall plants (one a cell, enough of them to close the share of
// the sky the kernel gives), bushes, and the low cover's tufts; and, less often, the fungi that rot them (Alex, 19 Dec
// 2026: "Less common - different colour to break up"). Tall plants are kept in chunks of ground: farther chunks draw
// fewer, wider crowns, and past the last of them the wood is a carpet on the ground itself (gpu-ground.ts).
//
// No plant stands in a liquid, on a cliff, over a cave's opening or where a lander stands. Plants stop nobody.
import type { LivingLook, PlantKind } from "../../ui-contract/src/index.ts";
import type { GroundClipmap } from "./ground-clipmap.ts";
import { kindRgb, kindWeight } from "./living-look.ts";
import { low32, mix32, unit24 } from "./place-noise.ts";
import { inHole } from "./ground-solids.ts";

/** The salts that keep each storey's draw apart from every other keyed draw on the same cells. */
const SALT = { tall: 0x54414c4c, bush: 0x42555348, ground: 0x47524e44, fungal: 0x46554e47 } as const;
export type Storey = keyof typeof SALT;

/** How far each drawing tier draws plants, m: as shapes, as cards, the low cover's tufts; and the most of each. `light` is the basic tier's few trees, flat pictures all (their number is measured: package log VG8); `basic` is a phone's, none (ground-clipmap.ts `groundMarch`). */
export const PLANT_REACH = {
  ultra: { shape_m: 110, card_m: 2000, tuft_m: 34, bush_m: 220, shapes: 1400, cards: 40000, tufts: 9000 },
  high: { shape_m: 60, card_m: 1200, tuft_m: 20, bush_m: 120, shapes: 500, cards: 14000, tufts: 3200 },
  light: { shape_m: 0, card_m: 600, tuft_m: 0, bush_m: 0, shapes: 0, cards: 800, tufts: 0 },
  basic: { shape_m: 0, card_m: 0, tuft_m: 0, bush_m: 0, shapes: 0, cards: 0, tufts: 0 },
} as const;
export type PlantReach = { readonly [K in keyof (typeof PLANT_REACH)["ultra"]]: number };

/** Ground steeper than this (rise over run) holds no tall plant or bush, and steeper than the second no tuft (fudge register, VG2-living-cover: what holds on a slope). */
const STEEP_TALL = 1;
const STEEP_LOW = 1.7;
/** The share of the low cover's ground that bushes take where a world is not set thicker, and how often a fungus stands on a tuft-sized patch of good ground (fudge register, VG5-storeys). */
const BUSH_SHARE = 0.16;
const FUNGAL_SHARE = 0.03;
/** The moisture at which bushes stand full size and full thick, where tall plants close their canopy (sse-life cover.rs `alpha_closed`); drier, they are lower and fewer in step (fudge register, VG5-storeys). */
const BUSH_WET = 0.65;
/** Set to grow thicker, a low plant or a bush is made bigger only up to this width, m, so the eye still stands over the first and among the second (fudge register, VG7-thick-growth). */
const LEAF_TO_M = { ground: 1.3, bush: 3 } as const;
/** And those whose crowns would hold the eye part round it, this much clear, m: a jungle is walked through, not worn. */
const PART_M = 0.8;
/** How wide the groves of the world's second lineage are, m, and how strongly they gather (fudge register, VG5-storeys). */
export const GROVE_M = 90;
const GROVE_PULL = 7;

/** One plant. Its foot in the site's metres, its height and the width of its crown, m. */
export interface Plant {
  kind: number;
  x: number;
  y: number;
  z: number;
  h: number;
  w: number;
  /** Its facing as a unit vector, a keyed number of its own (0..1), and its rank among its neighbours (0..1: the low ranks are kept farthest). */
  cos: number;
  sin: number;
  own: number;
  rank: number;
}

/** What grows at a point: shares 0..1 and the canopy's height, m. */
export interface GrowthAt {
  closure: number;
  low: number;
  moist: number;
  canopy_m: number;
}

/** The crown's half-width at height share `t` of the crown (0 its foot, 1 its top), 0..1, for a crown shape 0 spire, 1 dome, 2 flat top. */
export function crownRadius(crown: number, t: number): number {
  if (t <= 0 || t >= 1) return 0;
  const spire = Math.min(1, t * 9) * Math.pow(1 - t, 0.85);
  const dome = Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2));
  const flat = Math.pow(t, 0.65) * Math.sqrt(Math.max(0, 1 - Math.pow(t, 9)));
  return crown <= 1 ? spire + (dome - spire) * Math.max(0, crown) : dome + (flat - dome) * Math.min(1, crown - 1);
}

/** The level whose cells are nearest `cell_m` wide without being narrower, on ground of the kernel's spacing. */
export function cellLevel(spacing_m: number, cell_m: number): number {
  let c = 0;
  while (c < 14 && spacing_m / 2 ** (c + 1) >= cell_m) c++;
  return c;
}

/** Chance a cell holds a plant whose crown covers `area` m², so that crowns falling at random close `share` of the sky (Poisson: 1 - e^(-n)); over 1 the crowns must be wider instead. */
export function cellChance(share: number, area: number, cell_m: number): number {
  if (!(share > 0) || !(area > 0)) return 0;
  return (-Math.log(1 - Math.min(0.97, share)) * cell_m * cell_m) / area;
}

const hashOf = (seed: number, storey: Storey, face: number, i: number, j: number): number => {
  let h = mix32((mix32((seed ^ 0x9e3779b9) >>> 0) ^ SALT[storey]) >>> 0);
  h = mix32((h ^ face) >>> 0);
  h = mix32((h ^ low32(i)) >>> 0);
  return mix32((h ^ low32(j)) >>> 0);
};

/** Smooth keyed noise over whole cells, 0..1 (where a grove gathers). */
export function grove(seed: number, x: number, y: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const f = (t: number) => t * t * (3 - 2 * t);
  const at = (a: number, b: number) => unit24(mix32((mix32((mix32((seed ^ 0x67726f76) >>> 0) ^ low32(i + a)) >>> 0) ^ low32(j + b)) >>> 0));
  const u = f(x - i);
  const v = f(y - j);
  return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
}

const PARTS: Record<Storey, PlantKind["part"]> = { tall: "tall", bush: "bush", ground: "ground", fungal: "fungal" };

/** What a site's plants are worked from: the world's kinds by storey, each with its place in the look's list. */
export class PlantLife {
  readonly look: LivingLook;
  readonly storeys: Record<Storey, { k: PlantKind; at: number }[]>;
  /** Cell levels of each storey on this ground's spacing. */
  readonly level: Record<Storey, number>;
  /** How the low plants are packed: `leaf` times bigger, `apart` times as far apart, bushes on this share of the low cover. */
  readonly growth: { leaf: number; apart: number; bushes: number };
  /** The tallest tall plant here, m. */
  readonly top_m: number;

  constructor(look: LivingLook, spacing_m: number) {
    this.look = look;
    this.growth = look.growth ?? { leaf: 1, apart: 1, bushes: BUSH_SHARE };
    const of = (s: Storey) => look.kinds.map((k, at) => ({ k, at })).filter((x) => x.k.part === PARTS[s] && kindRgb(look, x.k));
    this.storeys = { tall: of("tall"), bush: of("bush"), ground: of("ground"), fungal: of("fungal") };
    const wide = (s: Storey) => {
      const a = this.storeys[s];
      return a.length ? a.reduce((t, x) => t + x.k.width * x.k.height_m, 0) / a.length : 1;
    };
    this.top_m = this.storeys.tall.reduce((t, x) => Math.max(t, x.k.height_m), 0);
    this.level = {
      // Half a crown apart: a cell a crown and a half of its own area can close all but the last few per cent.
      tall: cellLevel(spacing_m, Math.max(1.5, 0.55 * wide("tall"))),
      bush: cellLevel(spacing_m, Math.max(1.2, 0.9 * this.growth.apart * wide("bush"))),
      ground: cellLevel(spacing_m, 0.42 * this.growth.apart),
      fungal: cellLevel(spacing_m, 1.6),
    };
  }
}

/** How many times bigger a kind stands in a growth set thicker than its world feeds. */
function bigger(life: PlantLife, storey: "bush" | "ground", k: PlantKind): number {
  return Math.min(life.growth.leaf, Math.max(1, LEAF_TO_M[storey] / Math.max(1e-3, k.height_m * k.width)));
}

/** The kind that takes a cell: drawn by weight at its moisture, the second lineage gathered in groves. */
function kindOf(life: PlantLife, storey: Storey, moist: number, gather: number, u: number): { k: PlantKind; at: number } | null {
  const list = life.storeys[storey];
  let sum = 0;
  const w = list.map((x) => {
    // Mean-keeping to first order: a grove holds many of the second lineage, the ground between hardly any.
    const pull = x.k.colour === "second" ? Math.exp(GROVE_PULL * (gather - 0.62)) : 1;
    const v = kindWeight(x.k, moist) * pull;
    sum += v;
    return v;
  });
  if (!(sum > 0)) return null;
  let t = u * sum;
  for (let i = 0; i < list.length; i++) if ((t -= w[i]!) < 0) return list[i]!;
  return list[list.length - 1]!;
}

/**
 * The plant of one cell of a storey, or null: its kind, size, place in the cell (level-0 node units) and rank. Whole
 * numbers and the kernel's cover only; its foot's height is read by the caller. `keep` drops cells past a rank before
 * any more work is done, the crowns kept made wider to hide what they stand for.
 */
export function plantOfCell(life: PlantLife, seed: number, face: number, storey: Storey, i: number, j: number, spacing_m: number, growth: (px: number, py: number) => GrowthAt | null, keep = 1): (Omit<Plant, "x" | "y" | "z"> & { px: number; py: number }) | null {
  const h0 = hashOf(seed, storey, face, i, j);
  const rank = unit24(mix32((h0 ^ 7) >>> 0));
  if (rank >= keep) return null;
  const sc = 2 ** life.level[storey];
  const cell = spacing_m / sc;
  const px = (i + unit24(mix32((h0 ^ 2) >>> 0)) - 0.5) / sc;
  const py = (j + unit24(mix32((h0 ^ 3) >>> 0)) - 0.5) / sc;
  const g = growth(px, py);
  if (!g) return null;
  const gather = grove(seed, (px * spacing_m) / GROVE_M, (py * spacing_m) / GROVE_M);
  const got = kindOf(life, storey, g.moist, gather, unit24(mix32((h0 ^ 4) >>> 0)));
  if (!got) return null;
  const k = got.k;
  const size = unit24(mix32((h0 ^ 5) >>> 0));
  let h: number;
  let share: number;
  if (storey === "tall") {
    if (!(g.canopy_m > 1.5)) return null;
    // A stand of all ages: most near the canopy's height, some half grown, a few standing over it.
    h = g.canopy_m * k.height * (0.55 + 0.6 * Math.sqrt(size));
    share = g.closure;
  } else if (storey === "bush") {
    // Wood needs water: on dry ground bushes are low and far apart. A world set to grow thicker keeps what it was set to.
    const fed = life.look.growth ? 1 : Math.min(1, g.moist / BUSH_WET);
    h = k.height_m * bigger(life, storey, k) * (0.5 + 0.7 * size) * fed;
    // Each crown covers `fed` squared as much, and `fed` as many stand.
    share = life.growth.bushes * g.low * fed ** 3;
  } else if (storey === "ground") {
    h = k.height_m * bigger(life, storey, k) * (0.6 + 0.6 * size) * (0.45 + 0.55 * Math.sqrt(g.low));
    share = g.low;
  } else {
    // Rotters want something to rot, and damp.
    h = k.height_m * (0.35 + 0.65 * size);
    share = FUNGAL_SHARE * Math.max(g.closure, 0.4 * g.low) * g.moist;
  }
  let w = Math.max(0.02, h * k.width);
  // Tufts are laid evenly, not by their crowns: the share of the cells is the share of the ground.
  const want = storey === "ground" || storey === "fungal" ? share : cellChance(share, (Math.PI / 4) * w * w, cell);
  if (unit24(h0) >= want) return null;
  // A tuft spreads to meet its neighbours: a meadow is closed by many small plants, one of which stands for its patch.
  const set = life.look.growth;
  if (storey === "ground" && (set || !k.form.includes("rosette"))) w = Math.max(w, cell * ((set ? 1.5 : 0.9) + 0.5 * size));
  if (storey === "tall" || storey === "bush") w *= Math.min(1.5, Math.max(1, Math.sqrt(want))) / Math.sqrt(keep);
  const a = unit24(mix32((h0 ^ 6) >>> 0)) * 2 * Math.PI;
  return { kind: got.at, px, py, h, w, cos: Math.cos(a), sin: Math.sin(a), own: unit24(mix32((h0 ^ 8) >>> 0)), rank };
}

/** How many cells a chunk of tall plants is across. */
export const CHUNK_CELLS = 16;

export interface Chunk {
  key: string;
  /** The middle of the chunk, site metres. */
  x: number;
  y: number;
  plants: Plant[];
  /** The share of its plants kept, and the level its feet were read from. */
  keep: number;
  level: number;
  /** The lowest foot and the highest top of its plants, m. */
  low: number;
  high: number;
}

/** The share of a chunk's tall plants kept at a distance: all to 300 m, then fewer, wider crowns (never so few that a crown grows past belief). */
export function keepAt(d_m: number): number {
  return d_m <= 300 ? 1 : d_m <= 700 ? 0.5 : 0.4;
}

/**
 * Does this tree's crown hold the eye? `foot_m` is its foot and `clear` how much of its height is bare stem. A camera
 * that flies among the tops would see one leaf and nothing else, so the crown it is in is left out; a walker under
 * the crowns is in none of them.
 */
export function crownHoldsEye(p: Pick<Plant, "x" | "y" | "w" | "h">, foot_m: number, clear: number, eye: readonly [number, number, number]): boolean {
  const up = eye[2] - foot_m;
  return up > p.h * clear - PART_M && up < p.h + PART_M && Math.hypot(p.x - eye[0], p.y - eye[1]) < p.w / 2 + PART_M;
}

/** Plants on the drawn ground round the eye. */
export class PlantField {
  readonly life: PlantLife;
  private readonly chunks = new Map<string, Chunk>();
  private readonly map: GroundClipmap;
  private readonly growth: (px: number, py: number) => GrowthAt | null;
  /** Bumped when the tall plants held change. */
  version = 0;
  /** Chunks still to be worked out round the eye. */
  waiting = 0;

  constructor(map: GroundClipmap, look: LivingLook) {
    this.map = map;
    this.life = new PlantLife(look, map.s.spacing_m);
    this.growth = (px, py) => map.growthAt(px, py);
  }

  /** A plant with its foot set on the drawn ground, or null where none can stand. */
  private stand(p: ReturnType<typeof plantOfCell>, storey: Storey, finest: number): Plant | null {
    if (!p) return null;
    const m = this.map;
    const [x, y] = m.localOfNode(p.px, p.py);
    if (m.unwooded(x, y, p.w / 2, storey !== "tall" && storey !== "bush")) return null;
    const z = m.heightAtNode(p.px, p.py, finest, x, y);
    if (!Number.isFinite(z)) return null;
    // The slope over a stride (a tall plant's over its own foot): nothing big stands on a face.
    const e = storey === "tall" ? 1.5 : storey === "bush" ? 0.8 : 0.4;
    const dx = m.heightAt(x + e, y, finest) - z;
    const dy = m.heightAt(x, y + e, finest) - z;
    if (Math.hypot(dx, dy) > e * (storey === "tall" || storey === "bush" ? STEEP_TALL : STEEP_LOW)) return null;
    if (m.s.holes?.some((h) => inHole(h, x, y))) return null;
    if (m.s.cut && m.s.cut.at(x, y) > 0) return null;
    // A crown keeps off what is built; over a yard or a track it closes, its trunk standing at the edge.
    if (m.cleared(x, y, p.w / 2, storey === "tall" ? FOOT_M : p.w / 2)) return null;
    const { px: _px, py: _py, ...rest } = p;
    return { ...rest, x, y, z };
  }

  /**
   * Keep the tall plants' chunks within `reach_m` of the eye up to date, nearest first, working for at most `budget_ms`.
   *
   * Once nothing waits, what stands depends on where the eye is and on nothing before it: a chunk is read from one level,
   * the finest that holds all of it. Two runs that came down on one spot by different frames had grown 2,807 and 2,932
   * trees, each chunk keeping the ground it first happened to be read from (30 Dec 2026).
   *
   * `finest`: the finest level drawn now (finer ones may be left from another place). `enough`: once this many plants are
   * sure to stand nearer than the next chunk, thinned by at most `thin`, the rest are not asked for.
   */
  tall(eye: readonly [number, number, number], reach_m: number, budget_ms: number, o: { finest?: number; enough?: number; thin?: number } = {}, now: () => number = () => performance.now()): readonly Chunk[] {
    const m = this.map;
    if (!m.levels[0]!.filled || !this.life.storeys.tall.length) return [];
    const { finest = m.levels.length - 1, enough = Infinity, thin = 1 } = o;
    const settled = m.ready(finest);
    const sc = 2 ** this.life.level.tall;
    const [ex, ey] = m.nodeOfLocal(eye[0], eye[1]);
    const size = CHUNK_CELLS / sc;
    const span = Math.ceil(reach_m / (m.s.spacing_m * size));
    const ci = Math.floor(ex / size);
    const cj = Math.floor(ey / size);
    const half = 0.71 * size * m.s.spacing_m;
    // The finest level holding a chunk's every plant, and the stride its slope is read over.
    const levelOf = (i: number, j: number) => {
      const [a, b] = [-1 / CHUNK_CELLS, 1 + 1 / CHUNK_CELLS];
      let level = Math.min(finest, FEET_LEVEL);
      for (const [u, v] of [[a, a], [b, a], [a, b], [b, b]] as const) level = Math.min(level, m.levelAtNode((i + u) * size, (j + v) * size, level));
      return level;
    };
    const round: { key: string; i: number; j: number; d: number; to: number; x: number; y: number }[] = [];
    const wanted = new Set<string>();
    for (let j = cj - span; j <= cj + span; j++)
      for (let i = ci - span; i <= ci + span; i++) {
        const [x, y] = m.localOfNode((i + 0.5) * size, (j + 0.5) * size);
        const to = Math.hypot(x - eye[0], y - eye[1]);
        const d = Math.max(0, to - half);
        if (d > reach_m) continue;
        const key = `${i}/${j}`;
        wanted.add(key);
        round.push({ key, i, j, d, to, x, y });
      }
    let changed = false;
    for (const key of [...this.chunks.keys()]) if (!wanted.has(key)) (this.chunks.delete(key), (changed = true));
    round.sort((a, b) => a.to - b.to || a.i - b.i || a.j - b.j);
    const t0 = now();
    let done = 0;
    let sure = 0;
    let counted = 0;
    this.waiting = 0;
    for (const t of round) {
      if (enough < Infinity && !this.waiting) {
        for (; counted < round.length; counted++) {
          const q = round[counted]!;
          const c = this.chunks.get(q.key);
          if (q.to >= t.to) break;
          const up = c?.plants.length ? Math.max(Math.abs(eye[2] - c.low), Math.abs(eye[2] - c.high)) : 0;
          if (Math.hypot(q.to + half, up) > thin * t.d) break;
          sure += c?.plants.length ?? 0;
        }
        if (sure > enough) break;
      }
      const had = this.chunks.get(t.key);
      const keep = keepAt(t.d);
      const level = levelOf(t.i, t.j);
      // Off the ground's own square nothing is known of what grows.
      if (level < 0) {
        if (had && settled) (this.chunks.delete(t.key), (changed = true));
        continue;
      }
      // While finer ground is still on its way, a chunk read from it before is kept rather than read again coarser.
      if (had && had.keep === keep && (had.level === level || (!settled && had.level > level))) continue;
      if (done && now() - t0 > budget_ms) {
        this.waiting++;
        continue;
      }
      done++;
      const plants: Plant[] = [];
      let [low, high] = [Infinity, -Infinity];
      for (let b = 0; b < CHUNK_CELLS; b++)
        for (let a = 0; a < CHUNK_CELLS; a++) {
          const p = this.stand(plantOfCell(this.life, m.s.seed, m.face, "tall", t.i * CHUNK_CELLS + a, t.j * CHUNK_CELLS + b, m.s.spacing_m, this.growth, keep), "tall", level);
          if (p) (plants.push(p), (low = Math.min(low, p.z)), (high = Math.max(high, p.z + p.h)));
        }
      this.chunks.set(t.key, { key: t.key, x: t.x, y: t.y, plants, keep, level, low, high });
      changed = true;
    }
    if (changed) this.version++;
    return [...this.chunks.values()];
  }

  /** The bushes, tufts or fungi within `reach_m` of the eye, nearest first, at most `cap`. */
  near(storey: Exclude<Storey, "tall">, eye_x: number, eye_y: number, reach_m: number, cap: number, finest = this.map.levels.length - 1): Plant[] {
    const m = this.map;
    if (!m.levels[0]!.filled || !this.life.storeys[storey].length || !(reach_m > 0)) return [];
    const sc = 2 ** this.life.level[storey];
    const [ex, ey] = m.nodeOfLocal(eye_x, eye_y);
    const r = (reach_m / m.s.spacing_m) * sc;
    const out: { p: Plant; d: number }[] = [];
    const [i0, j0] = [Math.round(ex * sc), Math.round(ey * sc)];
    const R = Math.ceil(r);
    for (let b = -R; b <= R; b++)
      for (let a = -R; a <= R; a++) {
        if (a * a + b * b > r * r) continue;
        const p = this.stand(plantOfCell(this.life, m.s.seed, m.face, storey, i0 + a, j0 + b, m.s.spacing_m, this.growth), storey, finest);
        if (!p) continue;
        const d = Math.hypot(p.x - eye_x, p.y - eye_y);
        if (this.life.look.growth && storey === "bush" && d < p.w / 2 + PART_M) continue;
        out.push({ p, d });
      }
    out.sort((a, b) => a.d - b.d);
    return out.slice(0, cap).map((x) => x.p);
  }
}

/** How far a trunk's middle stands off worn ground, m. */
const FOOT_M = 1;

/** Feet are read from ground this many levels under the kernel's at the finest: finer bumps are smaller than a root. */
const FEET_LEVEL = 5;
