// The ground round a landing site (SL1): the kernel's surface atlas tiles at the fact floor, read into one local
// grid in metres about the site, ready to be drawn at eye height or flown over. Nothing here makes terrain: the
// heights, covers, materials and albedos are the kernel's tile samples, interpolated. Finer than the kernel's
// spacing the ground is the baked ground (ground-clipmap.ts, GU2), which nothing in play reads (surface design 3.4).
//
// The local frame: x east, y north, z up, in metres, origin on the datum below the site. The ground falls away
// with the world's curve, (x² + y²) / 2R, so the horizon is the true one for the world's size.
import { bareColour, faceOf, sampleColour, SURFACE_COVERS, type DescentSample, type LiquidOptics, type SurfaceTile } from "../../ui-contract/src/index.ts";

export type TileKey = { face: number; level: number; x: number; y: number };

/** The site's frame: up, east and north as unit vectors in the world's own frame. */
export function siteFrame(lat_deg: number, lon_deg: number): { up: [number, number, number]; east: [number, number, number]; north: [number, number, number] } {
  const la = (lat_deg * Math.PI) / 180;
  const lo = (lon_deg * Math.PI) / 180;
  const up: [number, number, number] = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
  const east: [number, number, number] = [-Math.sin(lo), Math.cos(lo), 0];
  const north: [number, number, number] = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)];
  return { up, east, north };
}

/** The direction from the world's centre of a point x m east and y m north of the site, on a world of radius R. */
export function localToDir(f: ReturnType<typeof siteFrame>, x: number, y: number, radius_m: number): [number, number, number] {
  const a = x / radius_m;
  const b = y / radius_m;
  const d: [number, number, number] = [f.up[0] + a * f.east[0] + b * f.north[0], f.up[1] + a * f.east[1] + b * f.north[1], f.up[2] + a * f.east[2] + b * f.north[2]];
  const l = Math.hypot(d[0], d[1], d[2]);
  return [d[0] / l, d[1] / l, d[2] / l];
}

/** Where a direction falls on a level's tiles: the tile and its fractional sample position (sample centres at i + 0.5). */
export function tileSpot(d: readonly [number, number, number], level: number, samples: number): { key: TileKey; si: number; sj: number } {
  const { face, u, v } = faceOf(d);
  const n = 2 ** level;
  const fu = ((u + 1) / 2) * n;
  const fv = ((v + 1) / 2) * n;
  const x = Math.min(n - 1, Math.max(0, Math.floor(fu)));
  const y = Math.min(n - 1, Math.max(0, Math.floor(fv)));
  return { key: { face, level, x, y }, si: (fu - x) * samples - 0.5, sj: (fv - y) * samples - 0.5 };
}

const keyText = (k: TileKey) => `${k.face}/${k.level}/${k.x}/${k.y}`;

/** The coarsest level whose spacing is at or below `floor_m`, from a level-0 spacing (the kernel's `level_for`). */
export function levelFor(spacing0_m: number, floor_m: number): number {
  let l = 0;
  while (l < 30 && spacing0_m / 2 ** l > floor_m) l++;
  return l;
}

/** The floor level a kernel refusal names ("BelowFactFloor { level: 12, floor_level: 9 }"), if it names one. */
export function floorFromRefusal(why: string): number | null {
  const m = /floor_level: (\d+)/.exec(why) ?? /max_level: Some\((\d+)\)/.exec(why);
  return m ? Number(m[1]) : null;
}

/** The tiles a square patch of half-width `half_m` about the site needs at a level (checked on a grid finer than a tile). */
export function patchKeys(lat_deg: number, lon_deg: number, half_m: number, level: number, radius_m: number, samples = 256): TileKey[] {
  const f = siteFrame(lat_deg, lon_deg);
  const keys = new Map<string, TileKey>();
  const N = 24;
  for (let j = 0; j <= N; j++)
    for (let i = 0; i <= N; i++) {
      const s = tileSpot(localToDir(f, -half_m + (2 * half_m * i) / N, -half_m + (2 * half_m * j) / N, radius_m), level, samples);
      keys.set(keyText(s.key), s.key);
    }
  return [...keys.values()];
}

/** A square grid of the ground about the site. Index j * n + i, x = -half + i·step east, y = -half + j·step north. */
export interface Patch {
  n: number;
  half_m: number;
  step_m: number;
  /** Its middle, m east and north of the site; left out: the site itself. */
  about?: readonly [number, number];
  /** The kernel's sample spacing the grid was read from (the fact floor at this level). */
  spacing_m: number;
  level: number;
  /** Ground height above the datum, m (cover's surface where there is liquid: the sea's level, not its floor). */
  height_m: Float32Array;
  /** The ground beneath any liquid, m (the same as `height_m` on land). */
  floor_m: Float32Array;
  cover: Uint8Array;
  material: Uint8Array;
  /** Reflectance 0 to 1. */
  albedo: Float32Array;
  /** The ground's own colour as the globe draws it, linear reflectance, three per point (`bareAt`; NaN: none laid on). */
  bare?: Float32Array;
  /** True where a tile was missing (the grid there is the nearest known height). */
  missing: number;
  /** The tiles read, by their kernel hash. */
  tiles: string[];
  /** The world's liquid and its optics, where the tiles carry them (liquid-optics.ts). */
  liquid?: LiquidOptics;
  /** What grows at each point: its colour (sRGB 0..255) and the share of the ground it hides (0..255), four bytes. */
  plants?: Uint8Array;
  /** 1 where a lake stands (L7j), not the sea; left out where there is none. */
  lake?: Uint8Array;
}

/** What grows on a tile's sample: its colour (sRGB 0..255) and the share of the ground it hides (0..255); undefined where nothing does. */
export function plantsAt(t: SurfaceTile, q: number): GroundPoint["plants"] {
  const p = t.plants_rgba;
  return p && p[q * 4 + 3]! > 0 ? [p[q * 4]!, p[q * 4 + 1]!, p[q * 4 + 2]!, p[q * 4 + 3]!] : undefined;
}

/**
 * A tile's ground at one sample in the colours the globe draws it (its measured rows and stains laid on by
 * `withGround` and `stainTiles`), linear reflectance at the three bands, without what grows on it: `bare` the ground as
 * a whole, snow and all; `rock` what shows where its cover (the snow, or the dust mantle) does not lie. Undefined where
 * the tile carries no colour of its own (then `groundColours` takes the material's palette at the kernel's albedo).
 */
export function bareAt(t: SurfaceTile, q: number): { bare: [number, number, number]; rock: [number, number, number] } | undefined {
  const g = t.ground_rgb;
  if (!g || !(g[q * 3]! >= 0)) return undefined;
  const lin = (c: ArrayLike<number>, o = 0): [number, number, number] => [srgbToLinear(c[o]!), srgbToLinear(c[o + 1]!), srgbToLinear(c[o + 2]!)];
  if ((t.snow?.[q] ?? 0) > 0) {
    // Ground and snow mixed by area, as bright as the kernel says the place is (its albedo already mixes the two).
    let bald = BALD.get(t);
    if (!bald) BALD.set(t, (bald = { ...t }));
    delete bald.plants_rgba;
    const c = lin(sampleColour(bald, q));
    const k = t.albedo[q]! / 1000 / Math.max(1e-3, 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]);
    return { bare: [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)], rock: lin(bareColour(t, q)) };
  }
  if (t.cover[q] !== 0) return undefined;
  const bare = lin(g, q * 3);
  const r = t.rock_rgb;
  return { bare, rock: r && r[q * 3]! >= 0 ? lin(r, q * 3) : bare };
}
/** Tiles without their plants, kept per tile (the plants are laid over the ground apart, `groundColours`). */
const BALD = new WeakMap<SurfaceTile, SurfaceTile>();

/**
 * Read the tiles into a grid of n × n points over ±half_m about the site. Liquid covers sit flat at sea level, a lake at its own. A body
 * below the round size gives `lump`, its radius along a direction in its mean radius (small-body.ts `smallBodyShape`
 * `mean`): the ground is raised or lowered by the lump under it, so Land stands on the same lump the globe draws.
 */
export function readPatch(tiles: readonly SurfaceTile[], lat_deg: number, lon_deg: number, radius_m: number, half_m: number, n: number, sea_m = 0, lump?: (d: [number, number, number]) => number, about: readonly [number, number] = [0, 0]): Patch {
  const byKey = new Map<string, SurfaceTile>();
  for (const t of tiles) byKey.set(keyText(t.key), t);
  const level = tiles[0]?.key.level ?? 0;
  const samples = tiles[0]?.samples ?? 256;
  const f = siteFrame(lat_deg, lon_deg);
  const step = (2 * half_m) / (n - 1);
  const N = n * n;
  const p: Patch = { n, half_m, step_m: step, ...(about[0] || about[1] ? { about } : {}), spacing_m: tiles[0]?.spacing_m ?? 0, level, height_m: new Float32Array(N), floor_m: new Float32Array(N), cover: new Uint8Array(N), material: new Uint8Array(N), albedo: new Float32Array(N), missing: 0, tiles: tiles.map((t) => t.hash) };
  const liquid = tiles.find((t) => t.liquid)?.liquid;
  if (liquid) p.liquid = liquid;
  if (tiles.some((t) => t.plants_rgba)) p.plants = new Uint8Array(N * 4);
  if (tiles.some((t) => t.ground_rgb)) p.bare = new Float32Array(N * 3).fill(NaN);
  let last = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const dir = localToDir(f, about[0] - half_m + i * step, about[1] - half_m + j * step, radius_m);
      const s = tileSpot(dir, level, samples);
      const t = byKey.get(keyText(s.key));
      if (!t) {
        p.missing++;
        p.height_m[k] = p.floor_m[k] = last;
        continue;
      }
      const raise = lump ? (lump(dir) - 1) * radius_m : 0;
      const S = t.samples;
      const i0 = Math.min(S - 1, Math.max(0, Math.floor(s.si)));
      const j0 = Math.min(S - 1, Math.max(0, Math.floor(s.sj)));
      const i1 = Math.min(S - 1, i0 + 1);
      const j1 = Math.min(S - 1, j0 + 1);
      const fx = Math.min(1, Math.max(0, s.si - i0));
      const fy = Math.min(1, Math.max(0, s.sj - j0));
      const at = (a: number, b: number) => b * S + a;
      const e = (q: number) => t.elevation_dm[q]! / 10;
      const ground = (e(at(i0, j0)) * (1 - fx) + e(at(i1, j0)) * fx) * (1 - fy) + (e(at(i0, j1)) * (1 - fx) + e(at(i1, j1)) * fx) * fy + raise;
      const near = at(fx < 0.5 ? i0 : i1, fy < 0.5 ? j0 : j1);
      const cover = t.cover[near]!;
      const al = (q: number) => t.albedo[q]! / 1000;
      // A lake (L7j) lies flat at its own level, whatever the sea's.
      const lake = t.lake_dm?.[near] ?? 0;
      p.floor_m[k] = ground;
      if (lake > 0 && cover !== 0) (p.lake ??= new Uint8Array(N))[k] = 1;
      p.height_m[k] = cover !== 0 ? Math.max(ground, lake > 0 ? e(near) + lake / 10 : sea_m) : ground;
      p.cover[k] = cover;
      p.material[k] = t.material[near]!;
      p.albedo[k] = (al(at(i0, j0)) * (1 - fx) + al(at(i1, j0)) * fx) * (1 - fy) + (al(at(i0, j1)) * (1 - fx) + al(at(i1, j1)) * fx) * fy;
      const grows = p.plants && cover === 0 ? plantsAt(t, near) : undefined;
      if (grows) p.plants!.set(grows, k * 4);
      const own = p.bare ? bareAt(t, near) : undefined;
      if (own) p.bare!.set(own.bare, k * 3);
      last = p.height_m[k]!;
    }
  return p;
}

/** Height at a point of the patch (bilinear), m; the patch's edge value outside it. */
export function heightAt(p: Patch, x: number, y: number): number {
  if (p.about) ((x -= p.about[0]), (y -= p.about[1]));
  const fi = Math.min(p.n - 1.0001, Math.max(0, (x + p.half_m) / p.step_m));
  const fj = Math.min(p.n - 1.0001, Math.max(0, (y + p.half_m) / p.step_m));
  const i = Math.floor(fi);
  const j = Math.floor(fj);
  const a = fi - i;
  const b = fj - j;
  const h = (ii: number, jj: number) => p.height_m[jj * p.n + ii]!;
  return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
}

/** How far the ground has fallen below the site's level plane at a distance d on a world of radius R (the curve). */
export const curveDrop = (d_m: number, radius_m: number): number => radius_m - Math.sqrt(Math.max(0, radius_m * radius_m - d_m * d_m));

/**
 * How an eye far from the site stands over the ground under it: its height, and the turn that takes the site's axes to
 * its own, up being straight away from the world's middle there. Near the site (within `LEVEL_M`) the site's level is the
 * eye's own, and this is null. The sky, the air and the cloud are drawn about the eye's own up, so a craft still a
 * thousand kilometres out is over its own horizon and not twelve kilometres under the site's.
 */
export function eyeLevel(eye: readonly [number, number, number], radius_m: number): { height_m: number; turn: (v: readonly [number, number, number]) => [number, number, number]; axis: [number, number, number]; angle: number } | null {
  const d = Math.hypot(eye[0], eye[1]);
  if (d < LEVEL_M) return null;
  const r = Math.hypot(d, eye[2] + radius_m);
  const angle = Math.atan2(d, eye[2] + radius_m);
  // Turned about the level line square to the way it lies, by its angle round the world.
  const [ux, uy] = [eye[0] / d, eye[1] / d];
  const axis: [number, number, number] = [uy, -ux, 0];
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return {
    height_m: r - radius_m,
    axis,
    angle,
    turn: (v) => {
      const out = v[0] * ux + v[1] * uy;
      const side = v[1] * ux - v[0] * uy;
      const o = out * c - v[2] * s;
      const z = out * s + v[2] * c;
      return [o * ux - side * uy, o * uy + side * ux, z];
    },
  };
}
const LEVEL_M = 5000;

/** The true distance to the horizon from an eye h metres above smooth ground on a world of radius R. */
export const horizonDistance = (h_m: number, radius_m: number): number => Math.sqrt(Math.max(0, 2 * radius_m * h_m + h_m * h_m));

/**
 * The flown camera's track: where the lander is at each telemetry sample, in the site's frame. The kernel flies the
 * descent along its ground track without a heading; it is laid along `heading_deg` (from north, toward the site),
 * ending at the site, with the ground falling away by the world's curve. Altitude is the kernel's, above the site.
 */
export function descentTrack(tel: readonly DescentSample[], site_height_m: number, radius_m: number, heading_deg = 90): { t_s: number; x: number; y: number; z: number; to_go_km: number }[] {
  if (!tel.length) return [];
  const end = tel[tel.length - 1]!.downrange_km;
  const h = (heading_deg * Math.PI) / 180;
  const dx = Math.sin(h);
  const dy = Math.cos(h);
  return tel.map((s) => {
    const back = (end - s.downrange_km) * 1000;
    // On the curve: `back` along the ground is an angle back / R round the world's centre.
    const th = back / radius_m;
    const r = radius_m + site_height_m + s.altitude_m;
    const along = r * Math.sin(th);
    return { t_s: s.t_s, x: -dx * along, y: -dy * along, z: r * Math.cos(th) - radius_m, to_go_km: back / 1000 };
  });
}

/**
 * The flown eye's height (m, site frame) for the kernel track's height `track_z`: the kernel flies down to its own
 * ground at the site (`kernel_site_z`), the lander sets down on the drawn ground there (`drawn_site_z`, the baked
 * ground's finer heights, which can stand tens of metres above it), so the track is lifted by the difference and kept
 * `clear_m` over the drawn ground under the eye (`drawn_under_z`; NaN where none is drawn). Kept over the kernel's
 * coarser ground instead, the eye sank inside Kala Patthar's top in the last second of the Everest flight (15 Dec 2026).
 */
export function flownEyeZ(track_z: number, kernel_site_z: number, drawn_site_z: number, drawn_under_z: number, clear_m = 3): number {
  const z = track_z + (Number.isFinite(drawn_site_z) ? drawn_site_z - kernel_site_z : 0);
  return Number.isFinite(drawn_under_z) ? Math.max(z, drawn_under_z + clear_m) : z;
}

/**
 * How much of the star's disc the eye sees past the ground (0 to 1): the ground's highest angle above the eye along
 * the star's bearing, against the star's elevation and angular radius (the share of the disc's height above it).
 * `groundAt(x, y)` is the ground's height in the site's frame (m); the curve is taken off with the distance from the
 * site, as the meshes are laid. Steps grow by a twelfth from 10 m out to `reach_m`.
 */
export function sunSeenFrom(eye: readonly [number, number, number], sun: readonly [number, number, number], sun_radius: number, radius_m: number, reach_m: number, groundAt: (x: number, y: number) => number): number {
  const flat = Math.hypot(sun[0], sun[1]);
  const elev = Math.atan2(sun[2], flat);
  if (elev < -sun_radius - 0.2) return 0;
  if (flat < 1e-9) return 1;
  const ux = sun[0] / flat;
  const uy = sun[1] / flat;
  let top = -Math.PI / 2;
  for (let s = 10; s <= reach_m; s *= 13 / 12) {
    const x = eye[0] + ux * s;
    const y = eye[1] + uy * s;
    const z = groundAt(x, y) - curveDrop(Math.hypot(x, y), radius_m);
    if (!Number.isFinite(z)) continue;
    top = Math.max(top, Math.atan2(z - eye[2], s));
  }
  const r = Math.max(sun_radius, 1e-6);
  return Math.min(1, Math.max(0, (elev - top + r) / (2 * r)));
}

/** The kernel's cover codes for water and liquid hydrocarbon. */
export const COVER_WATER = 1;
export const COVER_HYDROCARBON = 3;
export const COVER_MAGMA = 2;
/** The kernel's cover code for ice (sse-surface atlas COVERS: none, water, magma, hydrocarbon, ice). */
export const COVER_ICE = 4;

/**
 * Whether a cover is drawn as a liquid's own surface over the floor (the sea's mesh, smooth, no rocks, no structure):
 * water, magma and hydrocarbon wherever they lie, and ice only where it floats on a sea (its floor below the sea's
 * level, `depth` > 0). Ice on land is solid ground: Everest's summit and glaciers are drawn as ground in the ice's own
 * colour with the snow structures and the kernel's heights (they drew as a flat sheet of "sea" at the ice's height,
 * smooth and grey: the trailer's Everest flight, 15 Dec 2026).
 */
export function wetCover(cover: number, depth: number): boolean {
  return cover !== 0 && !(cover === COVER_ICE && !(depth > 0));
}

/** A cover that is a sea's or a lake's liquid. */
export const isSea = (cover: number): boolean => cover === COVER_WATER || cover === COVER_HYDROCARBON;
/** Nothing stands on it: a liquid of any kind, molten rock too. */
export const isLiquid = (cover: number): boolean => isSea(cover) || cover === COVER_MAGMA;

const ANY_ROCK = -1;
/**
 * What this world's own open ground of a rock looks like (of any rock where none of it is open; null where no ground is
 * open at all), the mean over the tiles' places with nothing lying on them: what it sends back, thousandths, and its own
 * colour and its rock's where the tiles carry them (`bareAt`).
 */
export function openGround(tiles: readonly SurfaceTile[]): (material: number) => { albedo: number; bare?: [number, number, number]; rock?: [number, number, number] } | null {
  // Albedo and its count, then the colour's sums and their count.
  const open = new Map<number, Float64Array>();
  const add = (m: number, a: number, c: ReturnType<typeof bareAt>) => {
    let o = open.get(m);
    if (!o) open.set(m, (o = new Float64Array(9)));
    ((o[0] = o[0]! + a), (o[1] = o[1]! + 1));
    if (!c) return;
    for (let i = 0; i < 3; i++) ((o[2 + i] = o[2 + i]! + c.bare[i]!), (o[5 + i] = o[5 + i]! + c.rock[i]!));
    o[8] = o[8]! + 1;
  };
  for (const t of tiles)
    for (let k = 0; k < t.cover.length; k++)
      if (t.cover[k] === 0 && !(t.snow?.[k]! > 0)) {
        const c = bareAt(t, k);
        (add(t.material[k]!, t.albedo[k]!, c), add(ANY_ROCK, t.albedo[k]!, c));
      }
  return (m) => {
    const o = open.get(m) ?? open.get(ANY_ROCK);
    if (!o) return null;
    const mean = (at: number) => [o[at]! / o[8]!, o[at + 1]! / o[8]!, o[at + 2]! / o[8]!] as [number, number, number];
    return { albedo: Math.round(o[0]! / o[1]!), ...(o[8]! > 0 ? { bare: mean(2), rock: mean(5) } : {}) };
  };
}

/**
 * Whether a liquid is drawn over a point where the drawn ground stands at `z`, and the kernel's sample that says what is
 * seen there. The liquid runs level past its last wet sample (`wetOnly`), so its edge is where the ground rises through
 * it, not where the nearest sample turns wet: samples are tens of metres apart.
 */
export function seenAt(p: Patch, x: number, y: number, z: number): { point: GroundPoint; wet: boolean } {
  const i = Math.min(p.n - 2, Math.max(0, Math.floor((x + p.half_m) / p.step_m)));
  const j = Math.min(p.n - 2, Math.max(0, Math.floor((y + p.half_m) / p.step_m)));
  let wet = false;
  const best: [GroundPoint | null, GroundPoint | null] = [null, null];
  const far = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
  for (let c = 0; c < 4; c++) {
    const [cx, cy] = [-p.half_m + (i + (c & 1)) * p.step_m, -p.half_m + (j + (c >> 1)) * p.step_m];
    const g = patchPoint(p, cx, cy);
    const w = wetCover(g.cover, g.depth) ? 1 : 0;
    if (w && g.z > z) wet = true;
    const d = (cx - x) ** 2 + (cy - y) ** 2;
    if (d < far[w]!) ((far[w] = d), (best[w] = g));
  }
  // And over the next cell, as the sheet does, unless ground there lies dry below the water.
  if (!wet && !best[1])
    for (let c = 0; c < 16 && !wet; c++) {
      const g = patchPoint(p, -p.half_m + (i - 1 + (c & 3)) * p.step_m, -p.half_m + (j - 1 + (c >> 2)) * p.step_m);
      if (!wetCover(g.cover, g.depth) || !(g.z > z)) continue;
      let dryBelow = false;
      for (let k = 0; k < 4; k++) if (p.height_m[(j + (k >> 1)) * p.n + i + (k & 1)]! < g.z - LEVEL_TOL_M) dryBelow = true;
      if (!dryBelow) ((wet = true), (best[1] = g));
    }
  return { point: best[wet ? 1 : 0] ?? best[wet ? 0 : 1]!, wet };
}
/** Heights come in tenths of a metre, and a cell's far side falls a little with the world's curve: closer than this is level, m. */
const LEVEL_TOL_M = 0.1;

/** One point of ground for a mesh: height above the datum, and what lies there. */
export interface GroundPoint {
  z: number;
  cover: number;
  material: number;
  albedo: number;
  /** Depth of any liquid over the ground, m. */
  depth: number;
  /** The kernel's own height here, before anything finer is drawn (contours follow it); `z` when left out. */
  kernel_z?: number;
  /** The ground's own colour as the globe draws it (`bareAt`), linear reflectance; left out: the palette at `albedo`. */
  bare?: readonly [number, number, number] | undefined;
  /** The liquid lying here and its own optics (liquid-optics.ts), which colour it; a liquid without them is drawn clear. */
  liquid?: LiquidOptics;
  /** What grows here: its colour (sRGB 0..255) and the share of the ground it hides (0..255). */
  plants?: readonly [number, number, number, number] | undefined;
}

const srgbToLinear = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : Math.pow((v / 255 + 0.055) / 1.055, 2.4));

/**
 * A point's two colours: its reflectance (linear, for the True look: the palette's hue at the kernel's albedo, as
 * on the globe) and its chart colour (display values, the globe's diagram palette).
 */
export function groundColours(g: GroundPoint): { albedo: [number, number, number]; chart: [number, number, number] } {
  const t = { elevation_dm: [g.cover !== 0 ? -g.depth * 10 : g.z * 10], cover: [g.cover], material: [g.material], albedo: [g.albedo * 1000], ...(g.liquid ? { liquid: g.liquid } : {}) } as unknown as SurfaceTile;
  const c = sampleColour(t, 0);
  const chart: [number, number, number] = [c[0] / 255, c[1] / 255, c[2] / 255];
  const lin = chart.map((v) => Math.pow(v, 2.2)) as [number, number, number];
  // A liquid with its own optics is as bright as they make it (its floor seen through it, its deep colour, its surface).
  const cov = SURFACE_COVERS[g.cover];
  if ((cov === "water" || cov === "hydrocarbon") && g.liquid?.deep_rgb && g.liquid.absorb_per_m) return { albedo: [Math.min(1, lin[0]), Math.min(1, lin[1]), Math.min(1, lin[2])], chart };
  const lum = Math.max(0.01, 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]);
  const k = Math.max(0.01, g.albedo) / lum;
  const bare: [number, number, number] = g.bare ? [g.bare[0], g.bare[1], g.bare[2]] : [Math.min(1, lin[0] * k), Math.min(1, lin[1] * k), Math.min(1, lin[2] * k)];
  const p = g.plants;
  if (!p) return { albedo: bare, chart };
  // Plants over the ground, mixed by the share of it they hide (living-look.ts), in light and in the chart's colours.
  const s = p[3] / 255;
  const over = (a: readonly number[], c: (j: number) => number) => [0, 1, 2].map((j) => a[j]! * (1 - s) + c(j) * s) as [number, number, number];
  return { albedo: over(bare, (j) => srgbToLinear(p[j]!)), chart: over(chart, (j) => p[j]! / 255) };
}

/**
 * A square grid mesh of n × n points over ±half_m about the site, the ground falling away with the world's curve,
 * leaving out the cells wholly inside ±hole_m (where a finer ring lies). `at` gives the ground at a point. A higher
 * `layer` is drawn over lower ones where rings overlap. `without` names cells (row times n plus column) drawn elsewhere.
 */
export function groundMesh(key: string, n: number, half_m: number, hole_m: number, radius_m: number, at: (x: number, y: number) => GroundPoint, layer = 0, without?: ReadonlySet<number>, o: { about?: readonly [number, number] | undefined; hole_about?: readonly [number, number] | undefined } = {}): { key: string; positions: Float32Array; albedo: Float32Array; chart: Float32Array; kernel_z: Float32Array; wet: Float32Array; depth: Float32Array; floor: Float32Array; indices: Uint32Array; layer: number; grid?: number } {
  const N = n * n;
  const positions = new Float32Array(N * 3);
  const kernel_z = new Float32Array(N);
  const wet = new Float32Array(N);
  const depth = new Float32Array(N);
  const floor = new Float32Array(N);
  const albedo = new Float32Array(N * 3);
  const chart = new Float32Array(N * 3);
  const step = (2 * half_m) / (n - 1);
  const [cx, cy] = o.about ?? [0, 0];
  const [hx, hy] = o.hole_about ?? [0, 0];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = cx - half_m + i * step;
      const y = cy - half_m + j * step;
      const g = at(x, y);
      const k = j * n + i;
      positions[k * 3] = x;
      positions[k * 3 + 1] = y;
      positions[k * 3 + 2] = g.z - curveDrop(Math.hypot(x, y), radius_m);
      kernel_z[k] = g.kernel_z ?? g.z;
      const w = wetCover(g.cover, g.depth);
      wet[k] = w ? 1 : 0;
      depth[k] = w ? g.depth : 0;
      floor[k] = g.albedo;
      const c = groundColours(g);
      albedo.set(c.albedo, k * 3);
      chart.set(c.chart, k * 3);
    }
  const idx: number[] = [];
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      if (without?.has(j * n + i)) continue;
      const x0 = cx - hx - half_m + i * step;
      const y0 = cy - hy - half_m + j * step;
      if (hole_m > 0 && x0 >= -hole_m && x0 + step <= hole_m && y0 >= -hole_m && y0 + step <= hole_m) continue;
      const a = j * n + i;
      idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
    }
  return { key, positions, albedo, chart, kernel_z, wet, depth, floor, indices: new Uint32Array(idx), layer, grid: n };
}

/**
 * `wet` where a liquid's sheet runs on past its last wet sample (`wetOnly`): a hair over the 1 of a wet sample, so True
 * can tell the two apart where no baked ground covers what runs on (gpu-surface.ts), and all else takes it for wet.
 * Over, not under: a sheet's own shore goes from 0 to 1, and would pass through any number between.
 */
export const RUNS_ON = 1.001;

/**
 * Only the cells of a mesh that touch a liquid (GU2: in True the sea is its own surface over the baked ground, which
 * draws the floor beneath it; where they meet is the shore). The liquid runs level to the far side of the cells it
 * touches, so its edge is where the drawn ground rises through it and not the side of a cell. And one cell further, under
 * ground that stands above it: the drawn ground is smoothed, so it can lie a little lower than the samples either side,
 * and a cell's water went out in one picture as a falling sea left its last sample. Never over dry ground that lies
 * below the water: the kernel says no water reaches there.
 */
export function wetOnly<M extends { positions: Float32Array; wet: Float32Array; indices: Uint32Array }>(m: M): M {
  const keep: number[] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const a = m.indices[t]!;
    const b = m.indices[t + 1]!;
    const c = m.indices[t + 2]!;
    if (m.wet[a]! > 0.5 || m.wet[b]! > 0.5 || m.wet[c]! > 0.5) keep.push(a, b, c);
  }
  const positions = m.positions.slice();
  const wet = m.wet.slice();
  // A dry corner takes the level of the wet ones it shares a cell with, their mean.
  const level = new Map<number, [number, number]>();
  for (let t = 0; t < keep.length; t += 3) {
    const cell = [keep[t]!, keep[t + 1]!, keep[t + 2]!];
    for (const d of cell)
      if (!(m.wet[d]! > 0.5))
        for (const w of cell)
          if (m.wet[w]! > 0.5) {
            const l = level.get(d) ?? [0, 0];
            level.set(d, [l[0] + m.positions[w * 3 + 2]!, l[1] + 1]);
          }
  }
  for (const [d, [sum, n]] of level) ((positions[d * 3 + 2] = sum / n), (wet[d] = RUNS_ON));
  const over = (d: number, z: number) => m.positions[d * 3 + 2]! >= z - LEVEL_TOL_M;
  const next = new Map<number, [number, number]>();
  for (let t = 0; t < m.indices.length; t += 3) {
    const cell = [m.indices[t]!, m.indices[t + 1]!, m.indices[t + 2]!];
    if (cell.some((k) => m.wet[k]! > 0.5)) continue;
    const from = cell.filter((k) => level.has(k));
    if (!from.length) continue;
    const z = from.reduce((s, k) => s + positions[k * 3 + 2]!, 0) / from.length;
    if (!cell.every((k) => over(k, z))) continue;
    keep.push(...cell);
    for (const k of cell)
      if (!level.has(k)) {
        const l = next.get(k) ?? [0, 0];
        next.set(k, [l[0] + z, l[1] + 1]);
      }
  }
  for (const [d, [sum, n]] of next) ((positions[d * 3 + 2] = sum / n), (wet[d] = RUNS_ON));
  return { ...m, positions, wet, indices: new Uint32Array(keep) };
}

/**
 * Whether any point of a patch lies under a sea (water or hydrocarbon cover). The weather report a landing reads is
 * for the whole band of latitude, so waves, tide and open water are spoken of only where the ground in view has a sea:
 * Everest's band holds the Bay of Bengal, its patch none. A lake is not a sea: it has no tide to speak of.
 */
export function patchHasSea(p: Pick<Patch, "cover" | "lake"> | null | undefined): boolean {
  if (!p) return false;
  for (let k = 0; k < p.cover.length; k++) if ((p.cover[k] === 1 || p.cover[k] === 3) && !p.lake?.[k]) return true;
  return false;
}

/** Is a point on a patch? */
export const onPatch = (p: Patch, x: number, y: number): boolean => Math.max(Math.abs(x - (p.about?.[0] ?? 0)), Math.abs(y - (p.about?.[1] ?? 0))) <= p.half_m * (1 + 1e-9);

/** A patch's ground at a point (nearest cover and material, bilinear height and albedo). */
export function patchPoint(p: Patch, x: number, y: number): GroundPoint {
  const i = Math.min(p.n - 1, Math.max(0, Math.round((x - (p.about?.[0] ?? 0) + p.half_m) / p.step_m)));
  const j = Math.min(p.n - 1, Math.max(0, Math.round((y - (p.about?.[1] ?? 0) + p.half_m) / p.step_m)));
  const k = j * p.n + i;
  const z = heightAt(p, x, y);
  return { z, cover: p.cover[k]!, material: p.material[k]!, albedo: p.albedo[k]!, depth: Math.max(0, p.height_m[k]! - p.floor_m[k]!), ...(p.liquid ? { liquid: p.liquid } : {}), ...(p.bare && p.bare[k * 3]! >= 0 ? { bare: [p.bare[k * 3]!, p.bare[k * 3 + 1]!, p.bare[k * 3 + 2]!] as const } : {}), ...(p.plants && p.plants[k * 4 + 3]! > 0 ? { plants: [p.plants[k * 4]!, p.plants[k * 4 + 1]!, p.plants[k * 4 + 2]!, p.plants[k * 4 + 3]!] as const } : {}) };
}

/**
 * The near water, a surface of its own over the baked ground (`wetOnly`), out to `reach_m`: the near patch's, then the
 * coarser patch's. It has to run as far as the baked ground does. Past the near patch the coarser sheet is laid under the
 * baked ground, its water with it, so without this the bare sea floor showed there as a dark band with square corners
 * (Kennedy from 500 m up, RTX 4070, 29 Dec 2026).
 */
export function nearSea(near: Patch, coarse: Patch, reach_m: number, radius_m: number, o: { about?: readonly [number, number]; at?: (x: number, y: number) => Patch } = {}) {
  const more = Math.max(0, Math.ceil((reach_m - near.half_m) / near.step_m));
  return wetOnly(groundMesh("sea", near.n + 2 * more, near.half_m + more * near.step_m, 0, radius_m, (x, y) => patchPoint(o.at?.(x, y) ?? (onPatch(near, x, y) ? near : coarse), x, y), 1, undefined, { about: o.about }));
}

/** Where the near water is cut fine enough to stand in waves: its middle, how far out, and its least cell, m. */
export interface Swell {
  x: number;
  y: number;
  reach_m: number;
  cell_m: number;
}

/** The parts one of the water's own cells is cut into each way, by how many cells out from the middle it lies. */
const CUTS = [
  [4, 16],
  [8, 8],
  [16, 4],
  [32, 2],
] as const;
/** The cut water's reach, in cells of the water it is cut from. */
const CUT_REACH = CUTS[CUTS.length - 1]![0];

/** How wide the cut water's cells are at `far` m from its middle, never less than they are (`CUTS`). */
export const swellCell = (s: Swell, far: number) => Math.max(s.cell_m, far / 32);

/**
 * How much of a wave the cut water can carry: all of one eight cells long, none of one four cells long, and none at
 * the rim, where it joins the level water round it.
 */
export function swellShare(s: Swell, x: number, y: number, wavelength_m: number): number {
  const far = Math.max(Math.abs(x - s.x), Math.abs(y - s.y));
  const step = (a: number, b: number, v: number) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  return step(4, 8, wavelength_m / swellCell(s, far)) * (1 - step(0.7, 0.97, far / s.reach_m));
}

/**
 * The near water in two pieces: the water within reach of a middle cut fine, to rise and fall in waves, and the rest as
 * it was. True draws the two; every other look draws the water level and whole, so `rest` keeps all its cells, the ones
 * left to the fine piece last (`true_count`). The fine piece is the same surface to the last corner, only cut into smaller cells, so its shore is the same.
 * Its cells line up right across, so no crack opens between one size and the next. `about` is the middle of the water's
 * own grid, where that isn't the site (GV8).
 */
export function swellSea(sea: ReturnType<typeof nearSea>, step_m: number, x = 0, y = 0, about: readonly [number, number] = [0, 0]): { rest: ReturnType<typeof nearSea> & { true_count?: number }; near: (ReturnType<typeof nearSea> & { swell: Swell }) | null } {
  const n = sea.grid ?? 0;
  const half = ((n - 1) / 2) * step_m;
  const [ci, cj] = [Math.round((x - about[0] + half) / step_m), Math.round((y - about[1] + half) / step_m)];
  const lines = (c: number) => {
    const at: number[] = [];
    for (let k = -CUT_REACH; k < CUT_REACH; k++) {
      const i = c + k;
      if (i < 0 || i >= n - 1) continue;
      const out = k < 0 ? -k : k + 1;
      const parts = CUTS.find(([to]) => out <= to)![1];
      for (let p = 0; p < parts; p++) at.push(i + p / parts);
      if (k === CUT_REACH - 1 || i === n - 2) at.push(i + 1);
    }
    return at;
  };
  // Which half of each cell the water lies on: 1 the lower left, 2 the upper right.
  const lies = new Uint8Array(n * n);
  const rest: number[] = [];
  const under: number[] = [];
  const inside = (i: number, c: number) => i >= c - CUT_REACH && i < c + CUT_REACH;
  let any = false;
  for (let t = 0; t < sea.indices.length; t += 3) {
    const [a, b, c] = [sea.indices[t]!, sea.indices[t + 1]!, sea.indices[t + 2]!];
    // (a, a + 1, a + n) or (a + 1, a + n + 1, a + n).
    const lower = b === a + 1;
    const cell = lower ? a : a - 1;
    if (inside(cell % n, ci) && inside(Math.floor(cell / n), cj)) ((lies[cell] = lies[cell]! | (lower ? 1 : 2)), (any = true), under.push(a, b, c));
    else rest.push(a, b, c);
  }
  if (!any) return { rest: sea, near: null };
  const [us, vs] = [lines(ci), lines(cj)];
  const [w, h] = [us.length, vs.length];
  const N = w * h;
  const made = { positions: new Float32Array(N * 3), albedo: new Float32Array(N * 3), chart: new Float32Array(N * 3), kernel_z: new Float32Array(N), wet: new Float32Array(N), depth: new Float32Array(N), floor: new Float32Array(N) };
  const fields = [["positions", 3], ["albedo", 3], ["chart", 3], ["kernel_z", 1], ["wet", 1], ["depth", 1], ["floor", 1]] as const;
  const cellOf = (u: number) => Math.min(n - 2, Math.floor(u));
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const [ui, vj] = [cellOf(us[i]!), cellOf(vs[j]!)];
      // A corner on a line belongs to the cells either side of it: one with water on it says how it lies.
      let cell = vj * n + ui;
      for (const [di, dj] of [[0, 0], [-1, 0], [0, -1], [-1, -1]] as const) {
        const [a, b] = [ui + di, vj + dj];
        if (a < 0 || b < 0 || us[i]! > a + 1 || vs[j]! > b + 1) continue;
        if (lies[b * n + a]) {
          cell = b * n + a;
          break;
        }
      }
      const fu = us[i]! - (cell % n);
      const fv = vs[j]! - Math.floor(cell / n);
      const lower = lies[cell] === 3 || !lies[cell] ? fu + fv <= 1 : lies[cell] === 1;
      const parts: [number, number][] = lower
        ? [[cell, 1 - fu - fv], [cell + 1, fu], [cell + n, fv]]
        : [[cell + n + 1, fu + fv - 1], [cell + 1, 1 - fv], [cell + n, 1 - fu]];
      const k = j * w + i;
      for (const [name, size] of fields)
        for (let c = 0; c < size; c++) made[name][k * size + c] = parts.reduce((s, [from, share]) => s + share * sea[name][from * size + c]!, 0);
    }
  const idx: number[] = [];
  for (let j = 0; j < h - 1; j++)
    for (let i = 0; i < w - 1; i++) {
      const cell = cellOf(vs[j]!) * n + cellOf(us[i]!);
      const fu = (us[i]! + us[i + 1]!) / 2 - (cell % n);
      const fv = (vs[j]! + vs[j + 1]!) / 2 - Math.floor(cell / n);
      const on = lies[cell]!;
      if (!on || (on === 1 && fu + fv > 1 + 1e-9) || (on === 2 && fu + fv < 1 - 1e-9)) continue;
      const a = j * w + i;
      idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
  const { grid: _, ...flat } = sea;
  const swell = { x: about[0] + ci * step_m - half, y: about[1] + cj * step_m - half, reach_m: CUT_REACH * step_m, cell_m: step_m / CUTS[0][1] };
  return { rest: { ...sea, indices: Uint32Array.from(rest.concat(under)), true_count: rest.length }, near: { ...flat, ...made, key: "swell", indices: new Uint32Array(idx), swell } as ReturnType<typeof nearSea> & { swell: Swell } };
}

/**
 * How much light the ground of a patch sends back up, red, green, blue: the mean over it of what each point is drawn
 * as, liquid and plants included. In steps of a fiftieth, so a patch read again a little finer is the same ground.
 */
export function groundBack(p: Patch): [number, number, number] {
  const sum = [0, 0, 0];
  const stride = Math.max(1, Math.floor(p.n / 48));
  let count = 0;
  for (let j = 0; j < p.n; j += stride)
    for (let i = 0; i < p.n; i += stride) {
      const c = groundColours(patchPoint(p, (p.about?.[0] ?? 0) + i * p.step_m - p.half_m, (p.about?.[1] ?? 0) + j * p.step_m - p.half_m)).albedo;
      for (let k = 0; k < 3; k++) sum[k]! += Math.min(1, Math.max(0, c[k]!));
      count++;
    }
  return sum.map((s) => Math.round((50 * s) / count) / 50) as [number, number, number];
}

/** The last metres of a landing, and the least of the playback each of their seconds takes: as much as falling past the
 * eye at about its own height every two and a half seconds. */
const LAST_M = 30;
const LAST_PACE = 0.4;

/**
 * Where a flown descent is at each playback moment, 0 to 1: the track is played at a steady apparent motion of the
 * ground (how fast it slides and swells in the eye: the distance moved over the height above it), so a long fall
 * under a parachute and a fast pass high up take their fair share of the screen time. Returns, per sample, its
 * place in the playback.
 *
 * Told the time (`t_s`), the last metres keep a pace of their own: a craft that slows to nothing over the ground hardly
 * moves in the eye, and the slowest of its flight was played the fastest, 2.6 times life (30 Dec 2026).
 */
export function playbackKeys(track: readonly { x: number; y: number; z: number; t_s?: number }[], ground_z: number): number[] {
  const keys = [0];
  for (let i = 1; i < track.length; i++) {
    const a = track[i - 1]!;
    const b = track[i]!;
    const h = Math.max(0, Math.min(a.z, b.z) - ground_z) + 30;
    const moved = Math.hypot(b.x - a.x, b.y - a.y) + Math.abs(b.z - a.z);
    const slow = h < 30 + LAST_M && a.t_s !== undefined && b.t_s !== undefined ? LAST_PACE * (b.t_s - a.t_s) : 0;
    keys.push(keys[i - 1]! + Math.max(moved / h, slow));
  }
  const end = keys[keys.length - 1]! || 1;
  return keys.map((k) => k / end);
}
