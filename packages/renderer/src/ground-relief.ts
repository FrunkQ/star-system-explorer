// The ground's look finer than its mesh (NG1): what fills the picture between the last bump the baked levels carry and
// the pixel, at every distance.
//
// The baked ground (ground-clipmap.ts) carries bumps down to its node spacing, which a level apart is 10 to 20 pixels
// on screen at any distance. The structure kit (ground-materials.ts) carries a structure's own shapes, a few metres
// across at most, and is gone within tens of metres of the eye. Between them the ground had nothing to show, or a kit
// picture stretched 7 and 53 times its size: a blur that never sharpened (the blind critics of 26 Dec 2026).
//
// This is one small tiling picture of rough ground, read so that one of its texels is about one pixel wherever the
// ground is, near or far: two neighbouring doublings of its width, each fixed to the place, one fading into the other as
// the eye moves. How steep it stands is no choice: natural ground is self-affine (Shepard et al. 2001), so the same two
// numbers the levels are baked from, the kernel's roughness at its fact floor and the Hurst exponent, give its slope at
// every width. A missing roughness draws nothing.
//
// The same picture says where the mantle lies (dust, snow) finer than the kernel's sample: hollows first, over the
// kernel's own share of the ground, so where 40 % is mantled 40 % is drawn so, and bare rock shows between in its own
// colour. The two average to the colour the ground has from orbit (`coverContrast`).
import { mix32, unit24 } from "./place-noise.ts";

/** Texels a side of the picture. */
export const RELIEF_SIZE = 256;
/** Its widest bumps across the picture (32 texels each); each octave is half the one before, down to 2 texels. */
const FIRST_CELLS = 8;
const OCTAVES = 5;
/** The Hurst exponent its own octaves fall by (the change between widths comes from the place's own exponent). */
const OWN_HURST = 0.8;
/** The slope channels hold this many times the picture's root mean square slope either way. */
export const SLOPE_RANGE = 4;
/** The width its slope stands for, as a share of the picture's: the middle octave's node spacing (half its wavelength). */
export const RELIEF_NODE = 1 / (2 * FIRST_CELLS * 2 ** ((OCTAVES - 1) / 2));
/** "No roughness worked out", as a log2 slope (so small it draws nothing). */
export const NO_SLOPE = -24;

const hash = (seed: number, i: number, j: number): number => unit24(mix32((mix32((seed ^ Math.imul(i, 0x27d4eb2d)) >>> 0) ^ Math.imul(j, 0x165667b1)) >>> 0));

/**
 * The picture: RELIEF_SIZE² texels of RGBA bytes, periodic. R is the height's rank (spread evenly over 0 to 1, so a
 * share of its area is a share of its ranks), G and B the slope along x and y over its root mean square (±SLOPE_RANGE as
 * 0 to 255), A how open the point is to the sky (hollows darker).
 */
export function reliefPicture(size = RELIEF_SIZE): Uint8Array {
  const n = size * size;
  const h = new Float64Array(n);
  let amp = 1;
  for (let o = 0; o < OCTAVES; o++) {
    const p = FIRST_CELLS << o;
    const seed = 0x4e473100 + o * 7919;
    const grid = new Float64Array(p * p);
    for (let j = 0; j < p; j++) for (let i = 0; i < p; i++) grid[j * p + i] = hash(seed, i, j) - 0.5;
    for (let y = 0; y < size; y++) {
      const fy = ((y + 0.5) / size) * p;
      const j0 = Math.floor(fy);
      const b = fy - j0;
      const sb = b * b * (3 - 2 * b);
      const r0 = (j0 % p) * p;
      const r1 = ((j0 + 1) % p) * p;
      for (let x = 0; x < size; x++) {
        const fx = ((x + 0.5) / size) * p;
        const i0 = Math.floor(fx);
        const a = fx - i0;
        const sa = a * a * (3 - 2 * a);
        const i1 = (i0 + 1) % p;
        const v = (grid[r0 + i0]! * (1 - sa) + grid[r0 + i1]! * sa) * (1 - sb) + (grid[r1 + i0]! * (1 - sa) + grid[r1 + i1]! * sa) * sb;
        h[y * size + x] = h[y * size + x]! + amp * v;
      }
    }
    amp *= 2 ** -OWN_HURST;
  }
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)]!;
  const sx = new Float64Array(n);
  const sy = new Float64Array(n);
  let sq = 0;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const q = y * size + x;
      sx[q] = at(x + 1, y) - at(x - 1, y);
      sy[q] = at(x, y + 1) - at(x, y - 1);
      sq += sx[q]! ** 2 + sy[q]! ** 2;
    }
  // Root mean square of each of the two slopes.
  const rms = Math.sqrt(sq / (2 * n));
  const order = Uint32Array.from({ length: n }, (_, q) => q).sort((a, b) => h[a]! - h[b]!);
  const rank = new Float64Array(n);
  order.forEach((q, l) => (rank[q] = (l + 0.5) / n));
  const out = new Uint8Array(n * 4);
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const q = y * size + x;
      let mean = 0;
      for (let dj = -4; dj <= 4; dj += 4) for (let di = -4; di <= 4; di += 4) mean += rank[((y + dj + size) % size) * size + ((x + di + size) % size)]! / 9;
      out[q * 4] = byte(rank[q]! * 255);
      out[q * 4 + 1] = byte(127.5 + (127.5 * sx[q]!) / (rms * SLOPE_RANGE));
      out[q * 4 + 2] = byte(127.5 + (127.5 * sy[q]!) / (rms * SLOPE_RANGE));
      out[q * 4 + 3] = byte(255 * Math.min(1, Math.max(0.3, 0.85 + 0.8 * (rank[q]! - mean))));
    }
  return out;
}

let kept: Uint8Array | undefined;
/** The picture, made once for the page (about 40 ms) and shared by everything that draws ground. */
export const relief = (): Uint8Array => (kept ??= reliefPicture());

/**
 * How steep bumps a metre apart stand, as log2 of their root mean square slope, by the law the levels are baked with:
 * bumps of node spacing λ are `first_m` (λ / spacing)^H high, so their slope is that over λ. NO_SLOPE without roughness.
 */
export function slopeAtMetre(first_m: number, spacing_m: number, hurst: number): number {
  if (!(first_m > 0) || !(spacing_m > 0)) return NO_SLOPE;
  return Math.max(NO_SLOPE, Math.log2(first_m / spacing_m) + (hurst - 1) * Math.log2(1 / spacing_m));
}
/** The root mean square slope of bumps `node_m` apart, from `slopeAtMetre` and the Hurst exponent, held to STEEPEST. */
export const slopeAt = (log2_slope: number, hurst: number, node_m: number): number => Math.min(STEEPEST, 2 ** (log2_slope + (hurst - 1) * Math.log2(node_m)));
/** Stones and clods: how wide the ones that carry most of a ground's roughness are, m, and how slowly their slope falls with width (fudge row ng1-grit). */
export const GRIT_M = 0.01;
export const GRIT_HURST = 0.65;
/**
 * The slope stones, clods and ripples add to ground `node_m` wide. The kernel's roughness is that of its hills carried
 * down, and hills are smoother for their size than what lies on them (natural surfaces break to a lower Hurst exponent
 * near a metre, Shepard et al. 2001). A structure's roughness angle (ground-materials.ts `rough_deg`, Hapke's mean slope
 * of everything finer than a picture shows, `tan_rough` its tangent) is what they come to at their own width.
 */
export const gritSlope = (tan_rough: number, node_m: number): number => tan_rough * Math.min(1, (node_m / GRIT_M) ** (GRIT_HURST - 1));
/** No bump finer than the mesh is drawn steeper than this on average (24 degrees: loose stones rest a little over it). */
export const STEEPEST = 0.45;

/**
 * How bare rock differs from the ground as a whole where a mantle covers the share `over` of it: C, so that rock drawn
 * at mean + C over (1 − over) of the ground and mantle at mean − C (1 − over) / over over the rest average to the mean
 * exactly. C is the rock's own colour less the mean, held back (all three bands by one factor, so its hue stands) where
 * the mantle would otherwise have to be darker than MANTLE_LEAST of the mean or brighter than 1.
 */
export function coverContrast(mean: readonly number[], rock: readonly number[], over: number): [number, number, number] {
  const C: [number, number, number] = [rock[0]! - mean[0]!, rock[1]! - mean[1]!, rock[2]! - mean[2]!];
  if (!(over > 0.02) || over >= 1) return over >= 1 ? C : [0, 0, 0];
  const r = (1 - over) / over;
  let k = 1;
  for (let i = 0; i < 3; i++) {
    const down = C[i]! * r;
    if (down > 0) k = Math.min(k, (mean[i]! * (1 - MANTLE_LEAST)) / down);
    else if (down < 0) k = Math.min(k, (1 - mean[i]!) / -down);
  }
  return [C[0] * k, C[1] * k, C[2] * k];
}
const MANTLE_LEAST = 0.4;
