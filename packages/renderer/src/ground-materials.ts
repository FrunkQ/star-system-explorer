// Ground materials (GU4, ground design 3.4): structure from the process, colour from the sheet.
//
// A material's STRUCTURE (its small heights, their slopes, how deep its hollows are) is one of nineteen small tiling
// pictures, the structure kit, made here at start from a recipe (clast size and shape, layering, cracks), never
// downloaded. Its COLOUR is never in the picture: it is the kernel's ground reflectance at that place (the data sheet's
// measured rows, stains, weathering, dust, snow; ground-optics.ts and the tiles' albedo), lit by this star through this
// air and shown through the lens. So the same "angular rubble" serves basalt on Mars, ice on Europa and sulphur on Io.
//
// Each kernel sample gets a GROUND RECIPE: a main structure and a second one with its weight (rock-strewn ground under
// the rocks big enough to be placed, GU5), and what lies over them (dust or snow) with the kernel's own share, each read
// at a scale set by the process (so many clasts of the kernel's grain size, so many cells of its crack spacing, its
// ripple wavelength). Which structure a place takes is a stand-in table of rules on the kernel's numbers (fudge register
// "Ground recipe: structure from the kernel's numbers"), switched on by the state of the place, never by the kind of
// world.
//
// Where within the kernel's cell the overlay lies is drawn from the structure itself, held to the kernel's share: each
// picture's height is ranked (its values are spread evenly over 0 to 1), and the overlay covers the points whose rank
// falls under the share, lowest first. So if the kernel says 40 % of a place is mantled, 40 % of it is, and the dust
// lies in the hollows and the rock shows on the knobs (a test).
//
// How ground reflects is one small model with numbers per structure (stand-ins, fudge register "Ground reflectance
// model numbers"): how much brighter it gets with the sun behind the eye (the opposition surge, Hapke 2012 chapter 9),
// how much of it scatters like an airless dust (Lommel-Seeliger, no dark limb) rather than a matt surface, and how
// glossy it is (ice and crusts glint).
import { mix32, unit24 } from "./place-noise.ts";

/** The structure kit: one entry per picture, in its layer order. */
export interface Structure {
  name: string;
  /**
   * How wide one repeat of the picture is: so many clasts of the grain (when the kernel's grain is at least `from_m`,
   * gravel; finer grains are the matrix, and the clasts take the fallback), cells of the crack spacing, ripple
   * wavelengths, or fixed metres.
   */
  tile: { per: "grain"; count: number; fallback_m: number; from_m: number } | { per: "crack"; count: number; fallback_m: number } | { per: "ripple"; count: number; fallback_m: number } | { per: "fixed"; m: number };
  /** Relief: the picture's height range as a share of one repeat's width. */
  relief: number;
  /** Opposition surge amplitude B0 and half-width h (Hapke 2012 eq. 9.22's form), share scattering like dust (0 matt to 1 Lommel-Seeliger), gloss. */
  surge: number;
  surge_width: number;
  dusty: number;
  gloss: number;
  /**
   * Hapke's mean slope angle of the roughness finer than the picture draws, degrees (Hapke 1984 macroscopic roughness):
   * the facets turned from the sun and in each other's shadow that darken rough ground under a low sun.
   */
  rough_deg: number;
}

/**
 * The structures (design 3.4's sixteen, and three rock faces for steep ground). Surge numbers from fits to the Moon and Mars (Hapke 2012 ch. 9; lunar
 * soils B0 about 1 to 2.5, h about 0.05); the rest stand-ins (fudge register "Ground reflectance model numbers").
 */
export const STRUCTURES: readonly Structure[] = [
  { name: "dust", tile: { per: "fixed", m: 0.6 }, relief: 0.01, surge: 1.5, surge_width: 0.05, dusty: 0.9, gloss: 0, rough_deg: 10 },
  { name: "rippled sand", tile: { per: "ripple", count: 5, fallback_m: 0.5 }, relief: 0.08, surge: 0.8, surge_width: 0.06, dusty: 0.6, gloss: 0, rough_deg: 15 },
  { name: "gravel lag", tile: { per: "grain", count: 14, fallback_m: 0.3, from_m: 2e-3 }, relief: 0.06, surge: 0.6, surge_width: 0.08, dusty: 0.4, gloss: 0.02, rough_deg: 20 },
  { name: "angular rubble", tile: { per: "grain", count: 9, fallback_m: 0.4, from_m: 2e-3 }, relief: 0.12, surge: 0.5, surge_width: 0.08, dusty: 0.3, gloss: 0.02, rough_deg: 25 },
  { name: "blocky lava", tile: { per: "fixed", m: 1.6 }, relief: 0.2, surge: 0.4, surge_width: 0.1, dusty: 0.2, gloss: 0.04, rough_deg: 30 },
  { name: "ropy lava", tile: { per: "fixed", m: 1.2 }, relief: 0.08, surge: 0.4, surge_width: 0.1, dusty: 0.2, gloss: 0.08, rough_deg: 20 },
  { name: "jointed bedrock", tile: { per: "crack", count: 3, fallback_m: 3 }, relief: 0.05, surge: 0.4, surge_width: 0.1, dusty: 0.2, gloss: 0.03, rough_deg: 15 },
  { name: "layered sediment", tile: { per: "fixed", m: 2 }, relief: 0.06, surge: 0.6, surge_width: 0.07, dusty: 0.4, gloss: 0, rough_deg: 15 },
  { name: "cracked mud", tile: { per: "crack", count: 4, fallback_m: 1 }, relief: 0.04, surge: 0.6, surge_width: 0.07, dusty: 0.4, gloss: 0.02, rough_deg: 10 },
  { name: "hard ice", tile: { per: "crack", count: 3, fallback_m: 2 }, relief: 0.02, surge: 0.3, surge_width: 0.05, dusty: 0.1, gloss: 0.5, rough_deg: 5 },
  { name: "firn and snow", tile: { per: "ripple", count: 3, fallback_m: 1.5 }, relief: 0.05, surge: 0.4, surge_width: 0.04, dusty: 0.3, gloss: 0.15, rough_deg: 10 },
  { name: "salt crust", tile: { per: "fixed", m: 0.8 }, relief: 0.04, surge: 0.5, surge_width: 0.06, dusty: 0.3, gloss: 0.1, rough_deg: 15 },
  { name: "pitted regolith", tile: { per: "fixed", m: 0.7 }, relief: 0.035, surge: 1.8, surge_width: 0.05, dusty: 1, gloss: 0, rough_deg: 20 },
  { name: "crust", tile: { per: "fixed", m: 0.5 }, relief: 0.06, surge: 0.6, surge_width: 0.06, dusty: 0.4, gloss: 0.2, rough_deg: 15 },
  { name: "soil and litter", tile: { per: "fixed", m: 0.6 }, relief: 0.05, surge: 0.5, surge_width: 0.08, dusty: 0.3, gloss: 0, rough_deg: 15 },
  { name: "living mat", tile: { per: "fixed", m: 0.5 }, relief: 0.05, surge: 0.3, surge_width: 0.1, dusty: 0.1, gloss: 0.05, rough_deg: 10 },
  // Rock faces, taken on steep ground along the wall and up it (y is up the face): beds with ledges and recesses,
  // columns from a cooling flow with their cross joints, and a face broken along joint sets (Alex 9 Dec: cliffs).
  { name: "bedded cliff", tile: { per: "fixed", m: 6 }, relief: 0.12, surge: 0.4, surge_width: 0.08, dusty: 0.3, gloss: 0, rough_deg: 25 },
  { name: "columnar joints", tile: { per: "fixed", m: 4 }, relief: 0.15, surge: 0.3, surge_width: 0.1, dusty: 0.2, gloss: 0.03, rough_deg: 20 },
  { name: "fractured face", tile: { per: "fixed", m: 5 }, relief: 0.18, surge: 0.3, surge_width: 0.1, dusty: 0.2, gloss: 0.02, rough_deg: 30 },
];

/**
 * The rock face each ground structure shows where its ground stands steep (gpu-ground.ts WALL_NZ): sediments and crusts
 * in beds, young flows in columns, bedrock, rubble and regolith over rock as a fractured face; ice and snow keep their own.
 */
export const CLIFF_OF: Readonly<Record<string, string>> = {
  dust: "fractured face",
  "rippled sand": "bedded cliff",
  "gravel lag": "fractured face",
  "angular rubble": "fractured face",
  "blocky lava": "columnar joints",
  "ropy lava": "columnar joints",
  "jointed bedrock": "fractured face",
  "layered sediment": "bedded cliff",
  "cracked mud": "bedded cliff",
  "hard ice": "hard ice",
  "firn and snow": "firn and snow",
  "salt crust": "bedded cliff",
  "pitted regolith": "fractured face",
  crust: "bedded cliff",
  "soil and litter": "bedded cliff",
  "living mat": "bedded cliff",
  "bedded cliff": "bedded cliff",
  "columnar joints": "columnar joints",
  "fractured face": "fractured face",
};
export const STRUCTURE = Object.fromEntries(STRUCTURES.map((s, i) => [s.name, i])) as Record<string, number>;

/** The rock face structure `i` shows where steep (`CLIFF_OF`), as a structure number. */
export function cliffOf(i: number): number {
  const name = STRUCTURES[i]?.name ?? "";
  return STRUCTURE[CLIFF_OF[name] ?? name] ?? i;
}

/** The structure a talus slope shows below a face (angular rubble, broken from it). */
export const TALUS = "angular rubble";

/** Texels a side of each picture in the kit. */
export const KIT_SIZE = 256;
/** Texels a side the near read's fade is measured in (the kit's first size): reads keep their reach as the kit sharpens. */
export const FADE_TEXELS = 128;

// ---- Periodic noise on the unit square (whole-number lattice, keyed hashes; presentation only). ----

const hash2 = (seed: number, i: number, j: number): number => mix32((mix32((seed ^ Math.imul(i, 0x27d4eb2d)) >>> 0) ^ Math.imul(j, 0x165667b1)) >>> 0);
const wrap = (a: number, p: number) => ((a % p) + p) % p;

/** Value noise of period p (lattice cells across the square), smooth, in [0, 1). */
function vnoise(seed: number, x: number, y: number, p: number): number {
  const fx = x * p;
  const fy = y * p;
  const i = Math.floor(fx);
  const j = Math.floor(fy);
  const a = fx - i;
  const b = fy - j;
  const sa = a * a * (3 - 2 * a);
  const sb = b * b * (3 - 2 * b);
  const v = (di: number, dj: number) => unit24(hash2(seed, wrap(i + di, p), wrap(j + dj, p)));
  return (v(0, 0) * (1 - sa) + v(1, 0) * sa) * (1 - sb) + (v(0, 1) * (1 - sa) + v(1, 1) * sa) * sb;
}

/** Fractal value noise: octaves doubling from period p, amplitudes halving; in [0, 1). */
function fbm(seed: number, x: number, y: number, p: number, octaves: number): number {
  let s = 0;
  let a = 0.5;
  let w = 0;
  for (let o = 0; o < octaves; o++) {
    s += a * vnoise(seed + o * 101, x, y, p << o);
    w += a;
    a *= 0.5;
  }
  return s / w;
}

/** Cellular noise of period p: distance to the nearest and second-nearest jittered point (in cells), and the nearest's hash and offset. */
function cells(seed: number, x: number, y: number, p: number): { f1: number; f2: number; id: number; dx: number; dy: number } {
  const fx = x * p;
  const fy = y * p;
  const i = Math.floor(fx);
  const j = Math.floor(fy);
  let f1 = 9;
  let f2 = 9;
  let id = 0;
  let ox = 0;
  let oy = 0;
  for (let dj = -1; dj <= 1; dj++)
    for (let di = -1; di <= 1; di++) {
      const h = hash2(seed, wrap(i + di, p), wrap(j + dj, p));
      const px = i + di + 0.1 + 0.8 * unit24(h);
      const py = j + dj + 0.1 + 0.8 * unit24(mix32(h ^ 0x5bd1e995));
      const d = Math.hypot(fx - px, fy - py);
      if (d < f1) ((f2 = f1), (f1 = d), (id = h), (ox = fx - px), (oy = fy - py));
      else if (d < f2) f2 = d;
    }
  return { f1, f2, id, dx: ox, dy: oy };
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * Loose stones of many sizes on finer ground: at each size a keyed cell holds a stone or none, each twice as many as the
 * size above it is wide (Golombek and Rapp 1997: few large, many small), so a patch of them has no even spacing. Heights
 * in widths of the square; `flat` 0 for worn round stones, 1 for broken ones with a flat, tilted top and straight sides.
 */
const STONE_SIZES = [
  { cells: 5, held: 0.2 },
  { cells: 9, held: 0.3 },
  { cells: 16, held: 0.42 },
  { cells: 28, held: 0.55 },
] as const;
function stones(seed: number, x: number, y: number, flat: number): number {
  let top = 0;
  for (const [n, { cells: p, held }] of STONE_SIZES.entries()) {
    const i = Math.floor(x * p);
    const j = Math.floor(y * p);
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        const h = hash2(seed + n * 131, wrap(i + di, p), wrap(j + dj, p));
        if (unit24(mix32(h ^ 3)) >= held) continue;
        // Up to half a cell across from its middle, up to 1.5 times longer than wide, turned any way.
        const r = 0.28 + 0.24 * unit24(mix32(h ^ 4));
        const long = 1 + 0.5 * unit24(mix32(h ^ 5));
        const turn = Math.PI * unit24(mix32(h ^ 6));
        const dx = x * p - (i + di + 0.2 + 0.6 * unit24(h));
        const dy = y * p - (j + dj + 0.2 + 0.6 * unit24(mix32(h ^ 0x5bd1e995)));
        const u = (dx * Math.cos(turn) + dy * Math.sin(turn)) / (r * Math.sqrt(long));
        const v = ((dy * Math.cos(turn) - dx * Math.sin(turn)) * Math.sqrt(long)) / r;
        // Round, or a broken block's five sides.
        let far = Math.hypot(u, v);
        if (far > 1.5) continue;
        if (flat > 0) {
          far = 0;
          for (let k = 0; k < 5; k++) {
            const a = (2 * Math.PI * (k + 0.6 * unit24(mix32(h ^ (16 + k))))) / 5;
            far = Math.max(far, (u * Math.cos(a) + v * Math.sin(a)) / (0.7 + 0.3 * unit24(mix32(h ^ (32 + k)))));
          }
        }
        if (far >= 1) continue;
        const round = Math.sqrt(1 - far * far);
        const block = Math.min(1, (1 - far) * 5) * (0.75 + 0.25 * (u * (2 * unit24(mix32(h ^ 7)) - 1) + v * (2 * unit24(mix32(h ^ 8)) - 1)));
        top = Math.max(top, ((round * (1 - flat) + block * flat) * r * 0.8) / p);
      }
  }
  return top;
}

/** A new small crater's depth over its width (Pike 1977, simple craters). */
const PIT_NEW = 0.2;

/** One structure's raw height at (x, y) in the unit square (any range; ranked afterwards). */
export function structureHeight(kind: number, x: number, y: number): number {
  const s = 0x3c6ef372 + kind * 7919;
  switch (STRUCTURES[kind]!.name) {
    case "dust":
      return fbm(s, x, y, 8, 5);
    case "rippled sand": {
      // Crests across x, gentle up the windward side, steep down the lee; wavy along y; fine grain on top.
      const t = (5 * x + 0.35 * fbm(s, x, y, 2, 3)) % 1;
      const ripple = t < 0.72 ? t / 0.72 : (1 - t) / 0.28;
      return ripple + 0.08 * fbm(s + 9, x, y, 32, 2);
    }
    case "gravel lag": {
      return stones(s, x, y, 0) + 0.012 * fbm(s + 3, x, y, 12, 5);
    }
    case "angular rubble": {
      return stones(s, x, y, 1) + 0.016 * fbm(s + 5, x, y, 12, 5);
    }
    case "blocky lava": {
      const c = cells(s, x, y, 5);
      const gx = 2 * unit24(mix32(c.id ^ 1)) - 1;
      const gy = 2 * unit24(mix32(c.id ^ 2)) - 1;
      const plane = 0.5 + 0.3 * unit24(c.id) + 0.35 * (gx * c.dx + gy * c.dy);
      return plane * smooth(0, 0.15, c.f2 - c.f1) + 0.35 * fbm(s + 7, x, y, 16, 4);
    }
    case "ropy lava": {
      const lobe = cells(s, x, y, 3);
      const rope = 0.5 + 0.5 * Math.sin(2 * Math.PI * (8 * lobe.f1 + 0.6 * fbm(s + 2, x, y, 4, 2)));
      return rope * (1 - 0.4 * smooth(0.6, 1, lobe.f1)) + 0.1 * fbm(s + 4, x, y, 32, 2);
    }
    case "jointed bedrock": {
      const c = cells(s, x, y, 3);
      return 0.8 + 0.1 * unit24(c.id) - 0.8 * (1 - smooth(0, 0.04, c.f2 - c.f1)) + 0.15 * fbm(s + 6, x, y, 16, 4);
    }
    case "layered sediment": {
      const q = 6 * fbm(s, x, y, 2, 3) + 0.6 * x;
      const f = q - Math.floor(q);
      return (Math.floor(q) + smooth(0.75, 1, f)) / 6 + 0.04 * fbm(s + 8, x, y, 32, 2);
    }
    case "cracked mud": {
      const c = cells(s, x, y, 4);
      // Plates curl up a little at their edges; cracks between.
      return 0.8 + 0.2 * (1 - smooth(0.03, 0.2, c.f2 - c.f1)) - 0.9 * (1 - smooth(0, 0.035, c.f2 - c.f1)) + 0.04 * fbm(s + 1, x, y, 32, 2);
    }
    case "hard ice": {
      const c = cells(s, x, y, 3);
      return 0.5 * fbm(s, x, y, 2, 4) - 0.3 * (1 - smooth(0, 0.015, c.f2 - c.f1));
    }
    case "firn and snow":
      // Soft drifts drawn out along the wind (x), with a sparkle-fine grain.
      return fbm(s, x * 1, y * 1, 3, 3) * 0.7 + 0.3 * fbm(s + 2, x, y, 12, 2) + 0.1 * fbm(s + 5, x, y, 64, 1);
    case "salt crust": {
      const c = cells(s, x, y, 7);
      return 1 - smooth(0, 0.08, c.f2 - c.f1) + 0.15 * fbm(s + 3, x, y, 16, 3);
    }
    case "pitted regolith": {
      // Small craters of many sizes, more the smaller, over fine clods. Each is as deep for its width as the Moon's small
      // ones are: a fifth when new (Pike 1977), worn down to a few hundredths; its rim stands a fifth of its depth.
      // Heights are shares of the picture's width, so `relief` is their true range. (One size of pit, half as deep as
      // wide or more, stood black at every sun under 40 degrees: a sieve, 27 Dec 2026.)
      let h = 0.03 * fbm(s + 4, x, y, 16, 4);
      for (const [q, n, share] of [[0, 3, 0.5], [1, 7, 0.45], [2, 16, 0.4]] as const) {
        const c = cells(s + 7 * q, x, y, n);
        if (unit24(c.id) > share) continue;
        const r = 0.2 + 0.22 * unit24(mix32(c.id ^ 3));
        const deep = PIT_NEW * (0.15 + 0.85 * unit24(mix32(c.id ^ 5)) ** 2) * ((2 * r) / n);
        const t = c.f1 / r;
        const rim = 0.2 * deep;
        h += (t < 1 ? rim - (deep + rim) * (1 - t * t) : rim * (1 - smooth(1, 1.7, t))) * smooth(0, 0.3, c.f2 - c.f1);
      }
      return h;
    }
    case "crust": {
      const c = cells(s, x, y, 9);
      return 0.6 * Math.sqrt(clamp01(1 - c.f1 * 1.2)) + 0.4 * fbm(s + 2, x, y, 16, 3);
    }
    case "soil and litter": {
      const c = cells(s, x, y, 20);
      return 0.6 * fbm(s, x, y, 6, 4) + 0.4 * (unit24(c.id) < 0.3 ? Math.sqrt(clamp01(1 - c.f1 * 2)) : 0);
    }
    case "bedded cliff": {
      // Beds across the face (y up it), each a different hardness: hard beds stand out as ledges, soft ones weather
      // back into recesses; the bed lines waver a little and are cut by a few vertical joints.
      const q = 7 * y + 0.25 * fbm(s, x, y, 2, 3);
      const bed = Math.floor(q);
      const hard = unit24(mix32((s ^ (bed * 2654435761)) >>> 0));
      const f = q - bed;
      const ledge = hard * (1 - 0.6 * smooth(0.7, 1, f)) - 0.25 * smooth(0, 0.12, 0.12 - f);
      const joint = cells(s + 11, x * 0.5, y * 2, 3);
      return ledge - 0.35 * (1 - smooth(0, 0.03, joint.f2 - joint.f1)) + 0.12 * fbm(s + 3, x, y, 24, 3);
    }
    case "columnar joints": {
      // Columns standing up the face: cells across x stretched along y, each a slightly different face, with cross
      // joints breaking each column at its own spacing.
      const c = cells(s, x, y * 0.2, 4);
      const tilt = 2 * unit24(mix32(c.id ^ 5)) - 1;
      const face = 0.6 + 0.25 * unit24(c.id) + 0.2 * tilt * c.dx;
      const step = 6 + Math.floor(4 * unit24(mix32(c.id ^ 9)));
      const g = (y * step + unit24(mix32(c.id ^ 7))) % 1;
      return face * smooth(0, 0.06, c.f2 - c.f1) - 0.3 * (1 - smooth(0, 0.05, Math.min(g, 1 - g))) + 0.06 * fbm(s + 2, x, y, 32, 2);
    }
    case "fractured face": {
      // Blocks broken along joint sets: big tilted planes with deep cracks between, smaller breaks inside them.
      const big = cells(s, x, y, 3);
      const gx = 2 * unit24(mix32(big.id ^ 1)) - 1;
      const gy = 2 * unit24(mix32(big.id ^ 2)) - 1;
      const plane = 0.55 + 0.3 * unit24(big.id) + 0.4 * (gx * big.dx + gy * big.dy);
      const small = cells(s + 4, x, y, 9);
      return plane * smooth(0, 0.05, big.f2 - big.f1) - 0.15 * (1 - smooth(0, 0.03, small.f2 - small.f1)) + 0.1 * fbm(s + 6, x, y, 32, 3);
    }
    default: {
      // living mat: soft wrinkles
      return Math.abs(Math.sin(2 * Math.PI * 4 * fbm(s, x, y, 3, 3)));
    }
  }
}

/** One structure's raw heights over the kit's texels, rows j0 to j1 (exclusive), into `raw`. */
function rawRows(kind: number, size: number, raw: Float64Array, j0: number, j1: number): void {
  for (let j = j0; j < j1; j++) for (let i = 0; i < size; i++) raw[j * size + i] = structureHeight(kind, (i + 0.5) / size, (j + 0.5) / size);
}

/**
 * One picture from its raw heights: KIT_SIZE² texels of RGBA bytes. R is the height's RANK (spread evenly over 0 to 1,
 * so a share of the picture's area is a share of its ranks: the overlay rule above), G and B the surface's slope along
 * x and y (−1 to 1 as 0 to 255; slope = relief × the raw height's gradient), A how open the point is to the sky (its
 * height against its neighbourhood's: hollows darker).
 */
interface FinishPrep {
  sorted: Float64Array;
  lo: number;
  span: number;
}
/** The raw heights' order and range, once per picture (the ranks and slopes below read them). */
function prepFinish(raw: Float64Array): FinishPrep {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of raw) ((lo = Math.min(lo, v)), (hi = Math.max(hi, v)));
  return { sorted: Float64Array.from(raw).sort(), lo, span: hi - lo || 1 };
}
/** Rows j0 to j1 (exclusive) of a picture from its raw heights into `out` (see finishPicture). */
function finishRows(kind: number, size: number, raw: Float64Array, prep: FinishPrep, out: Uint8Array, j0: number, j1: number): void {
  const n = size * size;
  const { sorted, lo, span } = prep;
  const rel = STRUCTURES[kind]!.relief;
  const at = (i: number, j: number) => (raw[wrap(j, size) * size + wrap(i, size)]! - lo) / span;
  for (let j = j0; j < j1; j++)
    for (let i = 0; i < size; i++) {
      const q = j * size + i;
      // Rank: the value's place in the sorted heights.
      let l = 0;
      let h = n;
      const v = raw[q]!;
      while (l < h) {
        const m = (l + h) >>> 1;
        if (sorted[m]! < v) l = m + 1;
        else h = m;
      }
      out[q * 4] = Math.min(255, Math.floor((l / n) * 256));
      const sx = ((at(i + 1, j) - at(i - 1, j)) / 2) * size * rel;
      const sy = ((at(i, j + 1) - at(i, j - 1)) / 2) * size * rel;
      let mean = 0;
      for (let dj = -3; dj <= 3; dj += 3) for (let di = -3; di <= 3; di += 3) mean += at(i + di, j + dj);
      mean /= 9;
      const open = clamp01(0.75 + 1.5 * (at(i, j) - mean));
      out[q * 4 + 1] = Math.round(127.5 + 127.5 * Math.max(-1, Math.min(1, sx)));
      out[q * 4 + 2] = Math.round(127.5 + 127.5 * Math.max(-1, Math.min(1, sy)));
      out[q * 4 + 3] = Math.round(255 * open);
    }
}
function finishPicture(kind: number, size: number, raw: Float64Array): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  finishRows(kind, size, raw, prepFinish(raw), out, 0, size);
  return out;
}

/** Directions a horizon is kept in (east, then every 45 degrees counter-clockwise), and how far it looks, texels. */
export const HORIZON_DIRS = 8;
/** The distances looked at, texels (closer near, sparser far: a horizon's angle changes slowly with distance). */
const HORIZON_STEPS = [1, 2, 3, 4, 6, 8, 11, 16];
/** Horizon pictures are kept at half the kit's texels a side (shadows are softer than the relief that casts them). */
export const HORIZON_SIZE = KIT_SIZE / 2;

/**
 * Each texel's horizon in eight directions (research item 4: texel-scale shadow at low sun, beside Hapke's average):
 * the steepest rise of the structure's own heights seen from the texel, up to 16 texels away, as an angle over the
 * picture's plane (0 to 90 degrees as 0 to 255). Two RGBA layers: directions 0 to 3, then 4 to 7. Heights in the
 * picture's own width (relief × the raw height), so the angle is the real one at any repeat width.
 */
function horizonRows(kind: number, size: number, raw: Float64Array, out: Uint8Array, j0: number, j1: number): void {
  // Read from the full picture at every other texel (`size` is the horizon picture's side, half the raw's).
  const full = size * 2;
  const n = size * size;
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of raw) ((lo = Math.min(lo, v)), (hi = Math.max(hi, v)));
  const scale = (STRUCTURES[kind]!.relief / (hi - lo || 1)) * size;
  // Each direction's offsets at each distance, whole texels, and the distance itself.
  const offs = Array.from({ length: HORIZON_DIRS }, (_, d) => HORIZON_STEPS.map((r) => [Math.round(Math.cos((d * Math.PI) / 4) * r), Math.round(Math.sin((d * Math.PI) / 4) * r), Math.hypot(Math.round(Math.cos((d * Math.PI) / 4) * r), Math.round(Math.sin((d * Math.PI) / 4) * r))] as const));
  const m = size - 1;
  for (let j = j0; j < j1; j++)
    for (let i = 0; i < size; i++) {
      const h0 = raw[2 * j * full + 2 * i]!;
      for (let d = 0; d < HORIZON_DIRS; d++) {
        let best = 0;
        for (const [dx, dy, r] of offs[d]!) {
          const t = ((raw[2 * ((j + dy) & m) * full + 2 * ((i + dx) & m)]! - h0) * scale) / r;
          if (t > best) best = t;
        }
        out[(d >> 2) * n * 4 + (j * size + i) * 4 + (d & 3)] = Math.round((Math.atan(best) / (Math.PI / 2)) * 255);
      }
    }
}
function horizonOf(kind: number, size: number, raw: Float64Array): Uint8Array {
  const out = new Uint8Array(size * size * 8);
  horizonRows(kind, size, raw, out, 0, size);
  return out;
}

const horizons: (Uint8Array | undefined)[] = [];
/** A structure's horizon picture (two RGBA layers, `horizonOf`), made with its picture; undefined until then. */
export const kitHorizon = (kind: number): Uint8Array | undefined => horizons[kind];

/** One picture of the kit, made in one go (tests and tools; the ground makes them a few rows a frame, `KitMaker`). */
export function structurePicture(kind: number, size = KIT_SIZE): Uint8Array {
  const raw = new Float64Array(size * size);
  rawRows(kind, size, raw, 0, size);
  return finishPicture(kind, size, raw);
}

const kit: (Uint8Array | undefined)[] = [];
/** The kit's picture for a structure, made once and kept for the session (shared by every ground drawn). */
export function kitPicture(kind: number): Uint8Array {
  if (!kit[kind]) {
    const raw = new Float64Array(KIT_SIZE * KIT_SIZE);
    rawRows(kind, KIT_SIZE, raw, 0, KIT_SIZE);
    kit[kind] = finishPicture(kind, KIT_SIZE, raw);
    horizons[kind] = horizonOf(kind, HORIZON_SIZE, raw);
  }
  return kit[kind]!;
}
/** Whether a structure's picture is made yet. */
export const kitHas = (kind: number): boolean => kit[kind] !== undefined;

/**
 * Makes the kit's pictures a few rows at a time, so no frame stalls (a whole picture is about 20 ms on one core): the
 * structures asked for first, then the rest. `step` works until its budget is spent and returns the pictures finished.
 */
export class KitMaker {
  private queue: number[] = [];
  private kind = -1;
  private row = 0;
  private raw = new Float64Array(KIT_SIZE * KIT_SIZE);
  private hz = new Uint8Array(HORIZON_SIZE * HORIZON_SIZE * 8);
  private prep: FinishPrep | undefined;
  private out: Uint8Array | undefined;
  /** Ask for structures (those already made or queued are skipped). */
  want(kinds: Iterable<number>): void {
    for (const k of kinds) if (!kitHas(k) && k !== this.kind && !this.queue.includes(k)) this.queue.push(k);
  }
  get busy(): boolean {
    return this.kind >= 0 || this.queue.length > 0;
  }
  step(budget_ms = 3): number[] {
    const done: number[] = [];
    const t0 = performance.now();
    while (performance.now() - t0 < budget_ms) {
      if (this.kind < 0) {
        const k = this.queue.shift();
        if (k === undefined) break;
        if (kitHas(k)) continue;
        this.kind = k;
        this.row = 0;
      }
      if (this.row < KIT_SIZE) {
        const to = Math.min(KIT_SIZE, this.row + 4);
        rawRows(this.kind, KIT_SIZE, this.raw, this.row, to);
        this.row = to;
      } else if (this.row < KIT_SIZE + HORIZON_SIZE) {
        // Then the horizons, a few rows at a time too.
        const from = this.row - KIT_SIZE;
        const to = Math.min(HORIZON_SIZE, from + 4);
        horizonRows(this.kind, HORIZON_SIZE, this.raw, this.hz, from, to);
        this.row = KIT_SIZE + to;
      } else if (this.row === KIT_SIZE + HORIZON_SIZE) {
        this.prep = prepFinish(this.raw);
        this.out = new Uint8Array(KIT_SIZE * KIT_SIZE * 4);
        this.row++;
      } else if (this.row < 2 * KIT_SIZE + HORIZON_SIZE + 1) {
        // Then the picture itself (ranks, slopes, openness), a few rows at a time.
        const from = this.row - (KIT_SIZE + HORIZON_SIZE + 1);
        const to = Math.min(KIT_SIZE, from + 8);
        finishRows(this.kind, KIT_SIZE, this.raw, this.prep!, this.out!, from, to);
        this.row = KIT_SIZE + HORIZON_SIZE + 1 + to;
      } else {
        kit[this.kind] = this.out!;
        horizons[this.kind] = this.hz.slice();
        done.push(this.kind);
        this.kind = -1;
      }
    }
    return done;
  }
}

// ---- The ground recipe per kernel sample ----

/** What a kernel sample says about its top, for the recipe (the tile's and the ground character's numbers). */
export interface RecipeIn {
  /** MATERIALS index: basalt, granite, regolith, ice, sediment, lava, cloud, organic sediment, carbon. */
  material: number;
  /** Doublings of surface age in Myr (ground-clipmap ageBucket). */
  era: number;
  /** Share under lying snow or frost, and under a dust mantle (0 to 1). */
  snow: number;
  dust: number;
  /** Share of bare ground under loose sand (the kernel's `sand` channel; its darkness is already in the albedo). */
  sand?: number;
  /** Whether the world has air (a dust mantle and wind-laid grains need one). */
  air: boolean;
  /** The ground character's numbers (absent: not read). */
  grain_m?: number;
  crack?: number;
  crack_m?: number;
  bedform?: number;
  bedform_m?: number;
  bedform_dir_rad?: number;
  rock_share?: number;
  roundness?: number;
}

/** A ground recipe: two structures with the second's weight, an overlay and its share, each structure's repeat width (m), and the direction its x runs (radians from east). */
export interface Recipe {
  a: number;
  b: number;
  wb: number;
  over: number;
  share: number;
  width_a: number;
  width_b: number;
  width_over: number;
  dir_rad: number;
}

/** The kernel's crack and bedform kinds (ground.rs CRACKS, BEDFORMS). */
const CRACK = { none: 0, frost: 1, cooling: 2, mud: 3, joints: 4 };
const BED = { none: 0, ripples: 1, dunes: 2, sastrugi: 3 };

/** How wide one repeat of a structure is at a place, m (held to 2 cm to 64 m). */
export function repeatWidth(kind: number, r: RecipeIn): number {
  const t = STRUCTURES[kind]!.tile;
  let w: number;
  if (t.per === "fixed") w = t.m;
  else if (t.per === "grain") w = r.grain_m !== undefined && r.grain_m >= t.from_m ? t.count * r.grain_m : t.fallback_m;
  else if (t.per === "crack") w = r.crack_m !== undefined && r.crack_m > 0 ? t.count * r.crack_m : t.fallback_m;
  else w = r.bedform === BED.ripples || r.bedform === BED.sastrugi ? (r.bedform_m !== undefined && r.bedform_m > 0 ? t.count * r.bedform_m : t.fallback_m) : t.fallback_m;
  return Math.max(0.02, Math.min(64, w));
}

/**
 * The recipe of one kernel sample. The rules (stand-ins, fudge register "Ground recipe: structure from the kernel's
 * numbers"), each switched on by a number of the place:
 * - lava and young basalt: blocky where it cracked as it cooled ('a'a), ropy where not (pahoehoe);
 * - hard rock: jointed where the kernel says joints, rubble where rocks cover much of it, else a gravel lag;
 * - airless regolith: pitted; sediment: rippled where the kernel's bedforms are ripples or dunes, cracked where it says
 *   mud cracks, else by its grain (dust under 63 µm, gravel over 2 mm, layered between);
 * - ice: hard, or firn where the kernel lays sastrugi; organic sediment: soil; carbon and cloud: dust;
 * - the second structure: rubble or gravel (by roundness) for the rock share too small to place;
 * - the overlay: snow where it lies, else dust where an air laid a mantle, at the kernel's share.
 */
export function recipeOf(r: RecipeIn): Recipe {
  const S = STRUCTURE;
  const grain = r.grain_m ?? Number.NaN;
  let a: number;
  switch (r.material) {
    case 5:
      a = r.crack === CRACK.cooling ? S["blocky lava"]! : S["ropy lava"]!;
      break;
    case 0:
    case 1:
      if (r.material === 0 && r.era <= 3) a = r.crack === CRACK.cooling ? S["blocky lava"]! : S["ropy lava"]!;
      else if (r.crack === CRACK.joints) a = S["jointed bedrock"]!;
      else if ((r.rock_share ?? 0) > 0.3) a = S["angular rubble"]!;
      else a = S["gravel lag"]!;
      break;
    case 2:
      a = r.air && r.bedform === BED.ripples ? S["rippled sand"]! : S["pitted regolith"]!;
      break;
    case 4:
      if (r.bedform === BED.ripples || r.bedform === BED.dunes) a = S["rippled sand"]!;
      else if (r.crack === CRACK.mud) a = S["cracked mud"]!;
      else if (grain < 63e-6) a = S["dust"]!;
      else if (grain > 2e-3) a = S["gravel lag"]!;
      else a = S["layered sediment"]!;
      break;
    case 3:
      a = r.bedform === BED.sastrugi ? S["firn and snow"]! : S["hard ice"]!;
      break;
    case 7:
      a = S["soil and litter"]!;
      break;
    default:
      a = S["dust"]!;
  }
  const rs = r.rock_share ?? 0;
  const sand = clamp01(r.sand ?? 0);
  // Sand caught on the ground takes the second place where it lies more than rock does (its share, hollows first).
  const sandy = sand > 0.02 && sand >= rs && a !== S["rippled sand"];
  const b = sandy ? S["rippled sand"]! : (r.roundness ?? 0.5) > 0.5 ? S["gravel lag"]! : S["angular rubble"]!;
  const wb = a === b ? 0 : sandy ? Math.min(0.9, sand) : Math.max(0, Math.min(0.5, rs * 1.2));
  const snow = clamp01(r.snow);
  const dust = r.air ? clamp01(r.dust) : 0;
  const over = snow > 0.02 ? S["firn and snow"]! : S["dust"]!;
  const share = snow > 0.02 ? snow : a === S["dust"] ? 0 : dust;
  const dir = r.bedform_dir_rad !== undefined && Number.isFinite(r.bedform_dir_rad) ? r.bedform_dir_rad : 0;
  return { a, b, wb, over, share, width_a: repeatWidth(a, r), width_b: repeatWidth(b, r), width_over: repeatWidth(over, r), dir_rad: dir };
}

/** A repeat width as a byte: 16 steps a doubling from 1/256 m (2^((byte / 16) − 8) m). */
export const widthByte = (w_m: number): number => Math.max(0, Math.min(255, Math.round((Math.log2(Math.max(w_m, 1e-6)) + 8) * 16)));
export const byteWidth = (b: number): number => 2 ** (b / 16 - 8);

/**
 * The recipe packed for the GPU, two RGBA bytes a sample: [a, b, wb, share] and [over, width_a, width_over, dir]
 * (structure numbers as themselves, weights and shares as 255ths, widths as `widthByte`, direction as 256ths of a turn).
 * The second structure is read at the first's width (rubble under rubble's own scale).
 */
export function packRecipe(rc: Recipe, out0: Uint8Array, out1: Uint8Array, q: number): void {
  out0[q * 4] = rc.a;
  out0[q * 4 + 1] = rc.b;
  out0[q * 4 + 2] = Math.round(255 * rc.wb);
  out0[q * 4 + 3] = Math.round(255 * rc.share);
  out1[q * 4] = rc.over;
  out1[q * 4 + 1] = widthByte(rc.width_a);
  out1[q * 4 + 2] = widthByte(rc.width_over);
  const turn = rc.dir_rad / (2 * Math.PI);
  out1[q * 4 + 3] = Math.round((turn - Math.floor(turn)) * 256) % 256;
}

/**
 * The share of a picture the overlay covers at a share s (the rule the shader follows: covered where the rank falls
 * under s, with a soft edge either side that keeps the mean). For the test that holds it to the kernel's share.
 */
export function overlayCover(kind: number, share: number, edge = 0.04): number {
  const pic = kitPicture(kind);
  let sum = 0;
  const n = pic.length / 4;
  for (let q = 0; q < n; q++) sum += 1 - smooth(share - edge, share + edge, (pic[q * 4]! + 0.5) / 256);
  return sum / n;
}

/**
 * The reflectance numbers of every structure, twelve floats (three texels) each: surge B0, its half-width h, dusty
 * share, gloss; the surge at the reference phase, tan of its roughness angle, its roughness factor at the reference
 * geometry, one spare; the rock face it shows where steep (`CLIFF_OF`) and that face's repeat width, m; two spare.
 */
export function reflectanceTable(): Float32Array {
  const t = new Float32Array(STRUCTURES.length * 12);
  STRUCTURES.forEach((s, i) => {
    const cliff = cliffOf(i);
    const ct = STRUCTURES[cliff]!.tile;
    const width = ct.per === "fixed" ? ct.m : ct.fallback_m;
    t.set([s.surge, s.surge_width, s.dusty, s.gloss, surgeAtReference(i), Math.tan((s.rough_deg * Math.PI) / 180), roughAtReference(i), 0, cliff, width, 0, 0], i * 12);
  });
  return t;
}

/** The least and the most of each number in the table's first two rows. Any mix of structures lies between. */
export function reflectanceSpan(): { least: readonly number[]; most: readonly number[] } {
  const t = reflectanceTable();
  const rows = STRUCTURES.map((_, i) => t.subarray(i * 12, i * 12 + 8));
  const of = (pick: (...v: number[]) => number) => Array.from({ length: 8 }, (_, c) => pick(...rows.map((r) => r[c]!)));
  return { least: of(Math.min), most: of(Math.max) };
}

/** The first two rows of that table for a matt surface: no surge, dust, gloss or roughness. */
export const MATT: readonly number[] = [0, 1, 0, 0, 1, 0, 1, 0];

/**
 * Hapke's macroscopic roughness (Hapke 1984, Icarus 59, 41; Hapke 2012 eqs. 12.46 to 12.55): ground rough at scales
 * finer than drawn, its facets tilted at mean angle θ̄ (`tan_theta` = tan θ̄), seen at incidence cos μ0 and emergence
 * cos μ with the sun's and the eye's planes `cos_psi` apart in azimuth. Returns the effective cosines the facets see
 * (μ0e, μe) and the shadowing factor S: under a low sun the facets turned away and those in each other's shadow make
 * rough ground darker than smooth ground of the same reflectance. θ̄ 0: μ0e = μ0, μe = μ, S = 1. The shader works the
 * same sums (gpu-ground.ts).
 */
export function hapkeRoughness(mu0: number, mu: number, cos_psi: number, tan_theta: number): { mu0e: number; mue: number; s: number } {
  if (!(tan_theta > 1e-6)) return { mu0e: mu0, mue: mu, s: 1 };
  const c0 = Math.min(1, Math.max(1e-4, mu0));
  const c = Math.min(1, Math.max(1e-4, mu));
  const si = Math.sqrt(1 - c0 * c0);
  const se = Math.sqrt(1 - c * c);
  const cot = 1 / tan_theta;
  const chi = 1 / Math.sqrt(1 + Math.PI * tan_theta * tan_theta);
  // cot x for x the incidence or emergence angle (large where the angle is small).
  const cotI = c0 / Math.max(si, 1e-6);
  const cotE = c / Math.max(se, 1e-6);
  const E1 = (cx: number) => Math.exp((-2 / Math.PI) * cot * cx);
  const E2 = (cx: number) => Math.exp((-1 / Math.PI) * cot * cot * cx * cx);
  const eta = (cs: number, sn: number, cx: number) => chi * (cs + sn * tan_theta * (E2(cx) / (2 - E1(cx))));
  const cp = Math.min(1, Math.max(-1, cos_psi));
  const psi = Math.acos(cp);
  const sin2 = (1 - cp) / 2;
  const f = Math.exp(-2 * Math.tan(Math.min(psi, Math.PI - 1e-6) / 2));
  const etaI = eta(c0, si, cotI);
  const etaE = eta(c, se, cotE);
  let mu0e: number;
  let mue: number;
  let s: number;
  if (c0 >= c) {
    // i <= e: the sun higher than the eye's line.
    const d = 2 - E1(cotE) - (psi / Math.PI) * E1(cotI);
    mu0e = chi * (c0 + si * tan_theta * ((cp * E2(cotE) + sin2 * E2(cotI)) / d));
    mue = chi * (c + se * tan_theta * ((E2(cotE) - sin2 * E2(cotI)) / d));
    s = ((mue / etaE) * (c0 / etaI) * chi) / (1 - f + f * chi * (c0 / etaI));
  } else {
    const d = 2 - E1(cotI) - (psi / Math.PI) * E1(cotE);
    mu0e = chi * (c0 + si * tan_theta * ((E2(cotI) - sin2 * E2(cotE)) / d));
    mue = chi * (c + se * tan_theta * ((cp * E2(cotI) + sin2 * E2(cotE)) / d));
    s = ((mue / etaE) * (c0 / etaI) * chi) / (1 - f + f * chi * (c / etaE));
  }
  return { mu0e: Math.max(0, mu0e), mue: Math.max(1e-4, mue), s: Math.max(0, Math.min(1, s)) };
}

/**
 * How much brighter or darker than a matt (Lambert) surface the roughness and the Lommel-Seeliger share together make
 * a structure (Lambert's μ0 already counted): the facets' own cosines in the dusty sum, the shadowing S over all, and
 * the light that reaches the facets (μ0e S) over the smooth ground's μ0.
 */
function roughLight(kind: number, mu0: number, mu: number, cos_psi: number): number {
  const st = STRUCTURES[kind]!;
  const r = hapkeRoughness(mu0, mu, cos_psi, Math.tan((st.rough_deg * Math.PI) / 180));
  const ls = LS_REFERENCE / Math.max(1e-4, r.mu0e + r.mue);
  return ((1 - st.dusty + st.dusty * ls) * r.s * r.mu0e) / Math.max(1e-3, mu0);
}

/** A structure's roughness and dusty sum at the reference geometry (the sun 45 degrees up, seen from straight above): divided out, so the ground there is the kernel's reflectance. */
export const roughAtReference = (kind: number): number => roughLight(kind, Math.SQRT1_2, 1, 1);

/**
 * The sun's light reflected by the ground at incidence cos μ0, emergence cos μ and phase angle g (cos g given), as a
 * multiple of a matt (Lambert) surface's at the same reflectance (Lambert's radiance already carries μ0): the dusty
 * share scatters by Lommel-Seeliger, whose radiance goes as μ0 / (μ0 + μ), so 1 / (μ0 + μ) of Lambert's (no dark limb,
 * and no extra dimming under a low sun), scaled to match Lambert at the reference geometry; the opposition surge adds
 * B0 / (1 + tan(g/2) / h) near zero phase (Hapke 2012 eq. 9.22's form); roughness finer than drawn shadows and tilts
 * the facets (`hapkeRoughness`, the sun's and eye's planes `cos_psi` apart). The shader works the same sum
 * (gpu-ground.ts), for the ground and for the rocks standing on it.
 */
export function sunRatio(kind: number, mu0: number, mu: number, cosg: number, cos_psi = 1): number {
  const s = STRUCTURES[kind]!;
  const base = roughLight(kind, mu0, mu, cos_psi) / roughAtReference(kind);
  const tanHalf = Math.sqrt(Math.max(0, 1 - cosg) / Math.max(1e-6, 1 + cosg));
  return (base * (1 + s.surge / (1 + tanHalf / s.surge_width))) / surgeAtReference(kind);
}

/**
 * μ0 + μ at the reference geometry (the sun 45 degrees from the zenith, seen from straight above): the dusty share
 * matches a matt surface there, as the surge is normalised at the same 45 degrees of phase.
 */
export const LS_REFERENCE = 1 + Math.SQRT1_2;
/** tan of half the reference phase angle (45 degrees): the kernel's albedo is taken as what the ground shows there. */
export const TAN_HALF_REFERENCE = Math.SQRT2 - 1;
/**
 * The surge factor at the reference phase: the model divides by it, so at 45 degrees phase (a sun well to one side, as
 * an albedo is usually measured and as most of a day is seen) the ground is exactly the kernel's reflectance, brighter
 * toward the eye's own shadow and a little darker toward the sun (fudge register "Ground reflectance model numbers").
 */
export const surgeAtReference = (kind: number): number => 1 + STRUCTURES[kind]!.surge / (1 + TAN_HALF_REFERENCE / STRUCTURES[kind]!.surge_width);
