// The Body globe (V6 part 4): a world's S1 surface tiles (physics track,
// crates/sse-surface/src/atlas.rs) drawn on an orthographic globe. This file
// holds the pure parts: the cube-sphere mapping (the same FACES and tangent
// warp as the kernel's `direction` and `face_of`), sampling a direction, the
// colours, and the numbers the view states in words. The kernel builds the
// tiles; nothing here invents terrain.
import { drain } from "./steps.ts";

/**
 * One tile channel: the plain answer's numbers, or (unpacked from a packed tile, KR5 and OT2) a typed array of the
 * kernel's own width, a quarter to an eighth of the memory. Read it by index and `length`.
 */
export type Channel = number[] | Uint8Array | Uint16Array | Int32Array | Uint32Array;

/** One S1 tile as `resolved_system` returns it. Elevation in decimetres; layers indexed j * samples + i. */
export interface SurfaceTile {
  address: string;
  key: { face: number; level: number; x: number; y: number };
  samples: number;
  spacing_m: number;
  epoch_myr: number;
  elevation_dm: Channel;
  material: Channel;
  cover: Channel;
  albedo: Channel;
  slope_ddeg: Channel;
  surface_age_myr: Channel;
  pending: string[];
  hash: string;
  /** How much water gathers here (kernel wear's drainage), 0 none to 255; absent on worlds never worn. */
  flow?: Channel;
  /** Space weathering of bare ground (kernel SW1), 0 fresh to 255 fully mature; absent where nothing from space reaches the ground. */
  maturity?: Channel;
  /** Share of the ground hidden by lying snow or an air's frost (kernel PQ15c), 0 to 255; absent where none lies. */
  snow?: Channel;
  /**
   * Share of bare ground under a dust mantle (kernel PQ19), 0 to 255; absent where the whole tile is mantled or no mantle
   * is worked out (no air): read as fully mantled. A stain the air lays on the dust (rust) shows by it.
   */
  dust?: Channel;
  /** How wet the ground is, 0 (dry) to 255 (waterlogged), the kernel's own; absent where the whole tile is dry. */
  wetness?: Channel;
  /** L5: share of bare ground under sand the wind caught on a crater floor, 0 to 255 (darkness already in `albedo`); absent where none lies. */
  sand?: Channel;
  /** L5: share of bare ground under red short-chain sulphur a Pele-type plume laid, 0 to 255; absent where none lies. */
  plume_s?: Channel;
  /** L5: share of bare ground under SO2 frost a Prometheus-type plume laid, 0 to 255; absent where none lies. */
  plume_so2?: Channel;
  /**
   * PQ10a: the kernel's top layer of open airless ice, reflectance at 650, 550 and 450 nm in thousandths, three per
   * sample (0, 0, 0 where the ground is not open airless ice). Its 550 nm value is `albedo`.
   */
  top_rgb?: Channel;
  /** L7i: how deep a lake stands over the ground, decimetres (0 off the lakes and in the sea); absent where no lake lies. */
  lake_dm?: Channel;
  /**
   * Presentation only, never from the kernel: bare ground's measured colour, sRGB 0..255 as r, g, b per sample, laid on
   * by the renderer from the data sheet's reflectance rows and `maturity` (renderer ground-optics.ts). NaN where not known.
   */
  ground_rgb?: Float32Array | number[];
  /**
   * Presentation only: the same ground where the wind keeps it swept of its mantle, sRGB 0..255 as r, g, b per sample
   * (renderer stain-look.ts `stainTiles`): what bare rock shows, beside `ground_rgb`, rock and mantle together. Absent
   * where the mantle colours nothing.
   */
  rock_rgb?: Float32Array;
  /**
   * Presentation only: the world's lying snow or frost where it hides all the ground, sRGB 0..255 as r, g, b, laid on
   * by the renderer at the kernel's own albedo for it (renderer ground-optics.ts `withGround`). The clean ice hue where
   * absent.
   */
  frost_rgb?: readonly number[];
  /**
   * Presentation only: the plants standing on each sample, their colour (sRGB 0..255) and the share of the ground they
   * hide (0..255), four bytes a sample, laid on by the renderer from the kernel's living cover (renderer living-look.ts).
   * Drawn over the ground and whatever stains it, under lying snow. Absent on a world with nothing living on its land.
   */
  plants_rgba?: Uint8Array;
  /** The kernel's living cover on this tile (ui-contract living.ts), where a view needs more than its colour: Land. */
  living?: import("./living.ts").LivingTile;
  /**
   * Presentation only: the liquid lying on this world and its own optics as the kernel works them out from the data
   * sheet (sea.rs `optics`, sent on the surface record as `sea`), laid on by the renderer (renderer liquid-optics.ts
   * `withLiquid`). A sea is coloured from these and nothing else; absent, or without absorption and backscatter, the
   * liquid is drawn clear over its floor (fudge register, "A liquid the sheet has no optics for is drawn clear").
   */
  liquid?: LiquidOptics;
}

/** A liquid's own optics at 650, 550 and 450 nm (kernel sea.rs `optics`): what colours it. */
export interface LiquidOptics {
  /** The liquid's name on the sheet (water, methane, ...). */
  liquid?: string;
  /** Reflectance of a deep column of it, linear, 0.33 b_b / (a + b_b) (Morel and Prieur 1977). */
  deep_rgb?: readonly number[];
  /** Absorption coefficient, per m. */
  absorb_per_m?: readonly number[];
  /** Refractive index at 550 nm. */
  refractive_index?: number;
}

/**
 * Light coming back up out of a liquid `depth_m` deep over a floor of reflectance `floor` (linear, three bands): the
 * deep liquid's own reflectance where it is thick, the floor where it is thin, faded by the round trip down and up,
 * exp(-2 a z) per band (Beer-Lambert; the diffuse path taken as the depth, fudge register). The floor alone without
 * the liquid's absorption and deep colour.
 */
export function liquidBody(o: LiquidOptics | undefined, depth_m: number, floor: readonly number[]): [number, number, number] {
  const d = o?.deep_rgb;
  const a = o?.absorb_per_m;
  if (!d || !a || d.length < 3 || a.length < 3) return [floor[0]!, floor[1]!, floor[2]!];
  const z = Math.max(0, depth_m);
  const at = (i: number) => {
    const t = Math.exp(-2 * a[i]! * z);
    return d[i]! * (1 - t) + floor[i]! * t;
  };
  return [at(0), at(1), at(2)];
}

/** Reflectance of a liquid's surface seen straight down, ((n - 1) / (n + 1))^2 (Fresnel at normal incidence); 0 without an index. */
export function liquidSurface(o: LiquidOptics | undefined): number {
  const n = o?.refractive_index;
  return n && n > 1 ? ((n - 1) / (n + 1)) ** 2 : 0;
}

/**
 * Each channel of a packed tile (`resolved_system` with `packed: true`, kernel KR5): bytes per value and whether signed,
 * as the kernel's `PACKED_CHANNELS` (crates/sse-kernel/src/adopt.rs).
 */
const PACKED_CHANNELS: Readonly<Record<string, readonly [1 | 2 | 4, boolean]>> = {
  elevation_dm: [4, true],
  material: [1, false],
  cover: [1, false],
  slope_ddeg: [2, false],
  surface_age_myr: [4, false],
  albedo: [2, false],
  flow: [1, false],
  wetness: [1, false],
  deposit: [1, false],
  structure: [1, false],
  colour: [4, false],
  maturity: [1, false],
  snow: [1, false],
  dust: [1, false],
  sand: [1, false],
  plume_s: [1, false],
  plume_so2: [1, false],
  top_rgb: [2, false],
  lake_dm: [4, false],
};

/** The typed array a channel of `width` bytes per value unpacks to. */
function typedOf(width: 1 | 2 | 4, signed: boolean, bytes: Uint8Array): Exclude<Channel, number[]> {
  // A fresh, aligned buffer of exactly the channel's bytes (a lane segment already is one; base64 text is decoded into one).
  const buf = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer : bytes.slice().buffer;
  if (width === 1) return new Uint8Array(buf);
  if (width === 2) return new Uint16Array(buf);
  return signed ? new Int32Array(buf) : new Uint32Array(buf);
}

/** One packed channel (base64 of its little-endian values, or on the binary lane the typed array itself) as a typed array of `width` bytes a value. */
export function unpackChannel(key: string, value: string | Exclude<Channel, number[]>, width: 1 | 2 | 4, signed: boolean): Exclude<Channel, number[]> {
  if (typeof value !== "string") {
    if (value.BYTES_PER_ELEMENT !== width) throw new Error(`packed tile channel ${key} came ${value.BYTES_PER_ELEMENT} bytes wide, not ${width}`);
    return value;
  }
  const bin = atob(value);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return typedOf(width, signed, bytes);
}

/**
 * A tile as the kernel sends it, packed or plain, as the plain tile: each channel of a packed tile's `packed` object
 * (base64 of its little-endian values, or on the binary lane the typed array itself) becomes a typed array of the
 * kernel's width with the same numbers a plain tile carries. Unknown channels are refused rather than dropped, so a
 * kernel that packs a new channel fails loudly here.
 */
export function unpackTile(raw: Record<string, unknown>): SurfaceTile {
  const packed = raw.packed as Record<string, string | Exclude<Channel, number[]>> | undefined;
  if (!packed) return raw as unknown as SurfaceTile;
  const out: Record<string, unknown> = { ...raw };
  delete out.packed;
  for (const [key, value] of Object.entries(packed)) {
    const spec = PACKED_CHANNELS[key];
    if (!spec) throw new Error(`packed tile channel ${key} is not known`);
    out[key] = unpackChannel(key, value, spec[0], spec[1]);
  }
  return out as unknown as SurfaceTile;
}

/** The kernel's names for the material and cover codes (atlas.rs MATERIALS and COVERS). */
export const MATERIALS = ["basalt", "granite", "regolith", "ice", "sediment", "lava", "cloud", "organic sediment", "carbon"] as const;
export const COVERS = ["none", "water", "magma", "hydrocarbon", "ice"] as const;

type V3 = readonly [number, number, number];
/** Normal, right and up of each cube face, as atlas.rs FACES. */
const FACES: readonly (readonly [V3, V3, V3])[] = [
  [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  [[-1, 0, 0], [0, -1, 0], [0, 0, 1]],
  [[0, 1, 0], [-1, 0, 0], [0, 0, 1]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [0, 1, 0], [-1, 0, 0]],
  [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Unit direction of face coordinates (u, v) in [-1, 1]: the kernel's `direction`. */
export function direction(face: number, u: number, v: number): [number, number, number] {
  const [n, r, t] = FACES[face]!;
  const a = Math.tan((u * Math.PI) / 4);
  const b = Math.tan((v * Math.PI) / 4);
  const d = [n[0] + a * r[0] + b * t[0], n[1] + a * r[1] + b * t[1], n[2] + a * r[2] + b * t[2]];
  const l = Math.hypot(d[0]!, d[1]!, d[2]!);
  return [d[0]! / l, d[1]! / l, d[2]! / l];
}

/** The face and (u, v) a direction falls on: the kernel's `face_of`. */
export function faceOf(d: V3): { face: number; u: number; v: number } {
  let best = 0;
  let bv = -Infinity;
  FACES.forEach((f, i) => {
    const x = dot(d, f[0]);
    if (x > bv) ((bv = x), (best = i));
  });
  const [n, r, t] = FACES[best]!;
  const k = dot(d, n);
  return { face: best, u: (Math.atan(dot(d, r) / k) * 4) / Math.PI, v: (Math.atan(dot(d, t) / k) * 4) / Math.PI };
}

/** The six level-0 tiles of one world, by face. */
export type Globe = readonly (SurfaceTile | undefined)[];

/** Index of the sample a direction falls in, on its face's level-0 tile. */
export function sampleAt(globe: Globe, d: V3): { tile: SurfaceTile; i: number } | null {
  const { face, u, v } = faceOf(d);
  const tile = globe[face];
  if (!tile) return null;
  const s = tile.samples;
  const i = Math.min(s - 1, Math.max(0, Math.floor(((u + 1) / 2) * s)));
  const j = Math.min(s - 1, Math.max(0, Math.floor(((v + 1) / 2) * s)));
  return { tile, i: j * s + i };
}

// ---------------------------------------------------------------- natural outlines

/*
 * Natural outlines (Alex 25 Nov: "they look a bit bitmap"): the kernel's cells drawn with sub-cell coasts, ice edges
 * and patch shapes instead of square steps. One deterministic step, keyed only on the direction (and an optional
 * seed), never on time, so the same place always wiggles the same way and a time-lapse does not shimmer: an edge moves
 * only where the facts move. Presentation only; never a kernel fact. Fudge register: "Natural outlines".
 *
 * The step is a domain warp: the direction a view looks up is nudged sideways by fractal noise, by at most
 * NATURAL_WARP of a cell. A cell's centre is never nudged out of its own cell, so every cell keeps its own fact
 * where the kernel computed it; only the shapes between centres change.
 */

/** The most a direction is nudged, as a share of the cell's angular size (under half, so no centre leaves its cell). */
export const NATURAL_WARP = 0.42;
/** Octaves of the edge noise, from two cells across down to an eighth of a cell. */
const NATURAL_OCTAVES = 4;

/** A lattice hash to -1..1: integer mixing only, the same in every browser. */
function lattice(x: number, y: number, z: number, seed: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x1b873593) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return ((h >>> 0) / 4294967295) * 2 - 1;
}

/** Smooth 3D value noise at a point, -1..1 (quintic easing, so its slope has no creases). */
function valueNoise(x: number, y: number, z: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const e = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const fx = e(x - xi);
  const fy = e(y - yi);
  const fz = e(z - zi);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => lattice(xi + dx, yi + dy, zi + dz, seed);
  return l(l(l(c(0, 0, 0), c(1, 0, 0), fx), l(c(0, 1, 0), c(1, 1, 0), fx), fy), l(l(c(0, 0, 1), c(1, 0, 1), fx), l(c(0, 1, 1), c(1, 1, 1), fx), fy), fz);
}

/**
 * The edge noise at a direction, about -1..1: fractal value noise whose largest wiggle is about two cells across for
 * cells `cell_rad` radians wide, keyed only on the direction and `seed`. The time-lapse and every globe share it.
 */
export function edgeNoise(d: readonly number[], cell_rad: number, seed = 0): number {
  const f0 = 1 / (2 * Math.max(1e-9, cell_rad));
  let sum = 0;
  let amp = 0.5;
  let f = f0;
  for (let o = 0; o < NATURAL_OCTAVES; o++) {
    sum += amp * valueNoise(d[0]! * f, d[1]! * f, d[2]! * f, seed + o * 1013);
    f *= 2;
    amp *= 0.5;
  }
  return sum / 0.9375;
}

/**
 * The direction to look a cell up at, for natural outlines: `d` nudged sideways along the sphere by the edge noise,
 * at most NATURAL_WARP of a cell `cell_rad` radians wide. Look up the nearest cell at the result, as before.
 */
export function naturalDirection(d: readonly number[], cell_rad: number, seed = 0): [number, number, number] {
  const r: V3 = [d[0]!, d[1]!, d[2]!];
  const a = edgeNoise(r, cell_rad, seed + 17);
  const b = edgeNoise(r, cell_rad, seed + 7919);
  // Two directions along the sphere at r.
  const ref: V3 = Math.abs(r[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  let e: V3 = [ref[1] * r[2] - ref[2] * r[1], ref[2] * r[0] - ref[0] * r[2], ref[0] * r[1] - ref[1] * r[0]];
  const el = Math.hypot(e[0], e[1], e[2]);
  e = [e[0] / el, e[1] / el, e[2] / el];
  const n: V3 = [r[1] * e[2] - r[2] * e[1], r[2] * e[0] - r[0] * e[2], r[0] * e[1] - r[1] * e[0]];
  let s = Math.hypot(a, b);
  const k = s > 1 ? 1 / s : 1;
  s = NATURAL_WARP * cell_rad * k;
  const o: V3 = [r[0] + s * (a * e[0] + b * n[0]), r[1] + s * (a * e[1] + b * n[1]), r[2] + s * (a * e[2] + b * n[2])];
  const l = Math.hypot(o[0], o[1], o[2]);
  return [o[0] / l, o[1] / l, o[2] / l];
}

/**
 * Which side of an edge a blended field falls once the edge noise is added: true where `value` (blended between
 * cells) is above `threshold`, the noise moving the edge by up to `scale` in the field's own units. Keep `scale`
 * under the field's step between neighbouring cells' values so each cell keeps its own side at its centre.
 */
export function naturalEdge(d: readonly number[], value: number, threshold: number, scale: number, cell_rad: number, seed = 0): boolean {
  return value + scale * edgeNoise(d, cell_rad, seed) > threshold;
}

/** The smallest angle a level-0 sample of this globe spans (the equiangular map's cells are smallest at the corners). */
export function globeCellAngle(globe: Globe): number {
  const t = globe.find((x) => !!x);
  return t ? (Math.PI / 2 / (t.samples * (1 << t.key.level))) * 0.72 : 0;
}

/**
 * PQ7: how rough each kind of edge is drawn, in blended-share units: how far the edge noise may move it between two
 * samples (under half, so every sample's centre keeps its own fact). One number per use, keyed on place and never on
 * time: a coast and an ice edge stay gentle; a change of bare ground (a lava plain's edge on old regolith, a frost or
 * debris edge) is drawn rougher, as such edges look in photographs (Alex, 30 Nov: "splotches are far too uniform").
 */
export const ROUGHNESS: Readonly<{ coast: number; ice: number; ground: number }> = { coast: 0.3, ice: 0.3, ground: 0.45 };

/** How far the edge noise moves an edge in natural outlines, in blended-share units (under half: centres keep their fact). */
export const NATURAL_EDGE = ROUGHNESS.coast;

type Kind = 0 | 1 | 2;
/** A sample's kind for outlines: 0 bare ground, 1 ice, 2 liquid (water, magma, hydrocarbon). */
const kindOf = (t: SurfaceTile, k: number): Kind => {
  const c = COVERS[t.cover[k]!] ?? "none";
  return c === "none" ? 0 : c === "ice" ? 1 : 2;
};

/**
 * sampleAt with natural outlines: the sample whose colour a direction shows, with coasts and ice edges drawn as smooth
 * contours between cells instead of steps. The four samples round the point are blended (bilinear); each kind (bare
 * ground, ice, liquid) gets its blended share plus the edge noise (NATURAL_EDGE, keyed on the direction and `seed`),
 * and the largest wins; the answer is the nearest of the four of that kind. At a sample's centre its own share is 1
 * and every other 0, so its own kind always wins: no fact moves. Clamped at a face's edge (no blend across faces).
 */
export function sampleNatural(globe: Globe, d: V3, seed = 0): { tile: SurfaceTile; i: number } | null {
  const { face, u, v } = faceOf(d);
  const t = globe[face];
  if (!t) return null;
  const s = t.samples;
  const x = Math.min(s - 1, Math.max(0, ((u + 1) / 2) * s - 0.5));
  const y = Math.min(s - 1, Math.max(0, ((v + 1) / 2) * s - 0.5));
  const i0 = Math.max(0, Math.min(s - 2, Math.floor(x)));
  const j0 = Math.max(0, Math.min(s - 2, Math.floor(y)));
  const fx = Math.min(1, Math.max(0, x - i0));
  const fy = Math.min(1, Math.max(0, y - j0));
  const i1 = Math.min(s - 1, i0 + 1);
  const j1 = Math.min(s - 1, j0 + 1);
  const ks = [j0 * s + i0, j0 * s + i1, j1 * s + i0, j1 * s + i1];
  const ws = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy];
  const share: number[] = [0, 0, 0];
  const kinds = ks.map((k) => kindOf(t, k));
  for (let q = 0; q < 4; q++) share[kinds[q]!] = share[kinds[q]!]! + ws[q]!;
  let best: Kind = kinds[ws.indexOf(Math.max(...ws))]!;
  if (share[best]! < 1) {
    const cell = globeCellAngle(globe);
    let top = -Infinity;
    for (const kd of [0, 1, 2] as Kind[]) {
      if (share[kd]! <= 0) continue;
      const v = share[kd]! + NATURAL_EDGE * edgeNoise(d, cell, seed + 101 * (kd + 1));
      if (v > top) ((top = v), (best = kd));
    }
  }
  let pick = -1;
  for (let q = 0; q < 4; q++) if (kinds[q] === best && (pick < 0 || ws[q]! > ws[pick]!)) pick = q;
  return { tile: t, i: ks[pick]! };
}

/** Cells each way the bare ground's colour is softened over (two box passes, about a Gaussian of this width). */
export const SOFT_GROUND_CELLS = 2;

/**
 * Bare ground's colour softened over its neighbours (natural outlines' second half): square patches of ground colour
 * become gradients, as they look from a distance. Only ground samples (bare, or under snow that hides part of it) are
 * averaged, and only with each other, so a coast or an ice edge stays where it is. Laid on as `ground_rgb` (presentation only); covers and every kernel value
 * are untouched. Fudge register: "Natural outlines".
 */
export function softenGround(t: SurfaceTile, cells = SOFT_GROUND_CELLS): SurfaceTile {
  return drain(softenGroundSteps(t, cells));
}

/** `softenGround` a row a step. */
export function* softenGroundSteps(t: SurfaceTile, cells = SOFT_GROUND_CELLS): Generator<void, SurfaceTile, void> {
  const s = t.samples;
  const n = s * s;
  const bare = new Uint8Array(n);
  const rgb = new Float32Array(n * 3);
  let any = false;
  for (let k = 0; k < n; k++) {
    if (k % s === 0) yield;
    // Ground: bare, or showing through snow or frost that hides only part of it (PQ15c). Its own colour, before the
    // snow is laid over it (sampleColour lays the snow on by its share, once).
    const cover = COVERS[t.cover[k]!] ?? "none";
    const snow = t.snow?.[k] ?? 0;
    if (cover !== "none" && !(cover === "ice" && snow > 0 && snow < 255)) continue;
    bare[k] = 1;
    any = true;
    const c = bareColour(t, k);
    rgb[k * 3] = c[0];
    rgb[k * 3 + 1] = c[1];
    rgb[k * 3 + 2] = c[2];
  }
  if (!any || cells < 1) return t;
  const pass = function* (src: Float32Array, horizontal: boolean): Generator<void, Float32Array, void> {
    const out = new Float32Array(n * 3);
    for (let a = 0; a < s; a++) {
      yield;
      for (let b = 0; b < s; b++) {
        const k = horizontal ? a * s + b : b * s + a;
        if (!bare[k]) continue;
        let r = 0;
        let g = 0;
        let bl = 0;
        let w = 0;
        for (let o = -cells; o <= cells; o++) {
          const c = b + o;
          if (c < 0 || c >= s) continue;
          const q = horizontal ? a * s + c : c * s + a;
          if (!bare[q]) continue;
          r += src[q * 3]!;
          g += src[q * 3 + 1]!;
          bl += src[q * 3 + 2]!;
          w++;
        }
        out[k * 3] = r / w;
        out[k * 3 + 1] = g / w;
        out[k * 3 + 2] = bl / w;
      }
    }
    return out;
  };
  let soft: Float32Array = rgb;
  for (let p = 0; p < 2; p++) soft = yield* pass(yield* pass(soft, true), false);
  const ground = new Float32Array(n * 3).fill(NaN);
  for (let k = 0; k < n; k++) if (bare[k]) for (let c = k * 3; c < k * 3 + 3; c++) ground[c] = soft[c]!;
  return { ...t, ground_rgb: ground };
}

const MATERIAL_RGB: Record<string, V3> = {
  basalt: [92, 88, 84],
  granite: [150, 132, 112],
  regolith: [158, 148, 132],
  ice: [228, 236, 240],
  sediment: [176, 152, 108],
  lava: [70, 44, 36],
  cloud: [236, 236, 228],
  "organic sediment": [104, 120, 72],
  carbon: [52, 50, 48],
};

const ICE_RGB: V3 = [232, 240, 246];
const toLin = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : Math.pow((c / 255 + 0.055) / 1.055, 2.4));
const toSrgb = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.min(1, Math.max(0, v)), 1 / 2.4) - 0.055);

/**
 * Lying snow or frost at reflectance `albedo` (550 nm, the green channel), in the clean ice hue, sRGB 0..255: what the
 * renderer lays on as a tile's `frost_rgb` from the kernel's own albedo for the snow.
 */
export function frostAt(albedo: number): V3 {
  const k = Math.min(1, Math.max(0, albedo)) / toLin(ICE_RGB[1]);
  return [toSrgb(toLin(ICE_RGB[0]) * k), toSrgb(toLin(ICE_RGB[1]) * k), toSrgb(toLin(ICE_RGB[2]) * k)];
}

/**
 * IC4: frost that falls through a dusty air carries that dust down with it, which is why it is darker than clean ice
 * (Mars's caps reflect 0.4 to 0.5; clean ice about 0.87). So frost of albedo `albedo` is clean ice and the world's own
 * dust (`dust`, linear reflectance at the three bands) mixed by area until the green band is that albedo, and takes the
 * dust's warmth with it. Clean ice's hue where the dust is no darker than the frost.
 */
export function dustyFrostAt(albedo: number, dust: readonly number[]): V3 {
  const ice = ICE_RGB.map(toLin);
  const a = Math.min(1, Math.max(0, albedo));
  if (!(dust[1]! < a) || a >= ice[1]!) return frostAt(a);
  const s = (ice[1]! - a) / (ice[1]! - dust[1]!);
  return [0, 1, 2].map((k) => toSrgb(ice[k]! * (1 - s) + dust[k]! * s)) as unknown as V3;
}

/** A sample's bare ground colour: its measured one where the renderer laid one on (`ground_rgb`), else its material's. */
export function bareColour(t: SurfaceTile, i: number): V3 {
  if (t.ground_rgb && t.ground_rgb[i * 3]! >= 0) return [t.ground_rgb[i * 3]!, t.ground_rgb[i * 3 + 1]!, t.ground_rgb[i * 3 + 2]!];
  const elev = t.elevation_dm[i]! / 10;
  const m = MATERIAL_RGB[MATERIALS[t.material[i]!] ?? "regolith"] ?? MATERIAL_RGB.regolith!;
  const h = Math.min(1, Math.max(0, elev / 8000));
  const a = Math.min(1, Math.max(0, t.albedo[i]! / 1000));
  const k = 0.75 + 0.35 * h + 0.3 * (a - 0.3);
  return [Math.min(255, m[0] * k), Math.min(255, m[1] * k), Math.min(255, m[2] * k)];
}

/** How deep the water over a sample stands, m: a lake's own depth, else the sea's, whose surface is the datum. */
export function waterDepth(t: SurfaceTile, i: number): number {
  const lake = t.lake_dm?.[i] ?? 0;
  return (lake > 0 ? lake : -t.elevation_dm[i]!) / 10;
}

/** The height of the surface seen from above, m: the ground, a lake's own water over it (`lake_dm`), or the sea at the datum. */
export function topHeight(t: SurfaceTile, i: number): number {
  const lake = t.lake_dm?.[i] ?? 0;
  if (lake > 0) return (t.elevation_dm[i]! + lake) / 10;
  const c = COVERS[t.cover[i]!] ?? "none";
  return c !== "none" && c !== "ice" ? 0 : t.elevation_dm[i]! / 10;
}

/** The share of a sample's ground its plants leave in sight, 0 to 1 (1 on a tile without any). */
export function plantsLeave(t: SurfaceTile | null | undefined, i: number): number {
  return 1 - (t?.plants_rgba?.[i * 4 + 3] ?? 0) / 255;
}

/** Bare ground with the plants standing on it, mixed by area in linear light. */
function grownColour(t: SurfaceTile, i: number): V3 {
  const g = bareColour(t, i);
  const left = plantsLeave(t, i);
  if (left >= 1) return g;
  const p = t.plants_rgba!;
  const mix = (k: number) => toSrgb(toLin(g[k]!) * left + toLin(p[i * 4 + k]!) * (1 - left));
  return [mix(0), mix(1), mix(2)];
}

/**
 * A sample's colour, presentation only: a sea from its own liquid's optics (`liquid`), magma glowing; bare ground by its measured colour where the renderer laid
 * one on (`ground_rgb`), else by its material, lightened with height and by its albedo. Shading (`light`, 0 to 1) comes from the view.
 */
export function sampleColour(t: SurfaceTile, i: number, light = 1): V3 {
  const cover = COVERS[t.cover[i]!] ?? "none";
  // PQ15c: lying snow or frost hides the ground by the share the kernel works out from its depth (`snow`, Niu and Yang
  // 2007), so a snowfield or a frost cap thins into the ground at its edge instead of ending at a line.
  const snow = (t.snow?.[i] ?? 0) / 255;
  let c: V3;
  if (cover === "water" || cover === "hydrocarbon") {
    // A sea by what it is (Alex 6 Dec, "Liquid may not be blue!"): its floor seen through it, faded into the deep
    // liquid's own colour by its absorption, with its surface's reflection on top; no colour of its own where the sheet
    // has no optics for it.
    const f = bareColour(t, i);
    const body = liquidBody(t.liquid, waterDepth(t, i), [toLin(f[0]), toLin(f[1]), toLin(f[2])]);
    const r = liquidSurface(t.liquid);
    c = [toSrgb(r + (1 - r) * body[0]), toSrgb(r + (1 - r) * body[1]), toSrgb(r + (1 - r) * body[2])];
  } else if (cover === "magma") c = [235, 110, 40];
  else if (snow > 0 && (cover === "ice" || cover === "none")) {
    // Mixed by area in linear light, as the kernel mixes the place's albedo (PQ15d), with the snow at the world's own
    // albedo for it where the renderer laid one on (`frost_rgb`).
    const g = grownColour(t, i);
    const f = t.frost_rgb ?? ICE_RGB;
    const mix = (k: number) => toSrgb(toLin(g[k]!) + (toLin(f[k]!) - toLin(g[k]!)) * snow);
    c = [mix(0), mix(1), mix(2)];
  } else if (cover === "ice") {
    // IC4: whole ice (a sea's, or a cap that lasts the year) at the kernel's own albedo for the place, as the snow
    // beside it is, where the renderer draws by albedo.
    const f = t.frost_rgb;
    const k = f ? Math.min(1, t.albedo[i]! / 1000) / Math.max(1e-6, toLin(f[1]!)) : 1;
    c = f ? [toSrgb(toLin(f[0]!) * k), toSrgb(toLin(f[1]!) * k), toSrgb(toLin(f[2]!) * k)] : [ICE_RGB[0], ICE_RGB[1], ICE_RGB[2]];
  } else c = grownColour(t, i);
  const g = cover === "magma" ? 1 : light;
  return [Math.round(c[0] * g), Math.round(c[1] * g), Math.round(c[2] * g)];
}

/** What the view says in words: how much is under each cover, the highest and lowest ground, materials. */
export function globeStats(globe: Globe): { covered: Record<string, number>; highest_m: number; lowest_m: number; materials: [string, number][]; samples: number } {
  const covered: Record<string, number> = {};
  const mats = new Map<string, number>();
  let hi = -Infinity;
  let lo = Infinity;
  let n = 0;
  for (const t of globe) {
    if (!t) continue;
    for (let i = 0; i < t.elevation_dm.length; i++) {
      n++;
      const c = COVERS[t.cover[i]!] ?? "none";
      covered[c] = (covered[c] ?? 0) + 1;
      const e = t.elevation_dm[i]! / 10;
      if (e > hi) hi = e;
      if (e < lo) lo = e;
      if (c === "none") {
        const m = MATERIALS[t.material[i]!] ?? "unknown";
        mats.set(m, (mats.get(m) ?? 0) + 1);
      }
    }
  }
  for (const k of Object.keys(covered)) covered[k] = covered[k]! / Math.max(1, n);
  const bare = [...mats.values()].reduce((a, b) => a + b, 0);
  return { covered, highest_m: hi, lowest_m: lo, materials: [...mats].map(([k, v]) => [k, v / Math.max(1, bare)] as [string, number]).sort((a, b) => b[1] - a[1]), samples: n };
}

/** View-space point on the unit disk to a world direction, for a globe turned by `lon_deg` about the pole and tipped by `lat_deg`. */
export function viewToWorld(x: number, y: number, lon_deg: number, lat_deg: number): [number, number, number] | null {
  const r2 = x * x + y * y;
  if (r2 > 1) return null;
  const z = Math.sqrt(1 - r2);
  // View space: x right, y up, z towards the viewer. World: z is the pole.
  const la = (lat_deg * Math.PI) / 180;
  const lo = (lon_deg * Math.PI) / 180;
  // Undo the tip about the view's x axis.
  const vy = y * Math.cos(la) + z * Math.sin(la);
  const vz = -y * Math.sin(la) + z * Math.cos(la);
  // Facing direction (vz) is the world's horizontal toward lon; vy is the pole.
  const wx = vz * Math.cos(lo) - x * Math.sin(lo);
  const wy = vz * Math.sin(lo) + x * Math.cos(lo);
  return [wx, wy, vy];
}
