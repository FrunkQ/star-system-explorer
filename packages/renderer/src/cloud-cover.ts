// Cloud cover as a share of the ground (PQ-CL1, Alex 1 Dec: Earth "a bit hazy - no clear view to earth surface - just
// the way they smear"). The weather contract gives each cell's cloud cover as the FRACTION OF THE CELL COVERED BY
// CLOUD (sse-weather contract.rs `Layer::cloud_cover`), with the cloud's own optical depth. Drawn as before, a cell with
// 60% cover was a 60%-strength veil over the whole cell: no clear sky anywhere, the coarse cells blurred together, and
// at a disc's size the ground seen through milk. Drawn as what the number means: cloud over 60% of the cell, at its
// own optical depth, and clear sky over the rest.
//
// Where in the cell the cloud lies is below the kernel's resolution, so a deterministic pattern chooses it (the
// shared roughening's rule, PQ7: sub-cell detail only, never a fact): a sum of simplex octaves (ladder-noise.ts, the
// same maths on the processor and as a GPU node), its largest features the size of one weather cell, thresholded so
// the share above the threshold is the cell's cover. The threshold is read off the pattern's own measured
// distribution (`coverThreshold`), so the share of cloud drawn equals the kernel's cover, cell by cell; the test holds
// it to that. Each height layer has its own pattern, so layers overlap at random (the usual overlap rule for layers
// with no shared cause). Presentation only: no fact is changed, the picture is the same for the same world and day.
// Fudge register: "Where in a cell its cloud lies".
import { simplex, NUM, type Ops, type V3 } from "./ladder-noise.ts";
import type { FlowTable } from "./stirred-carry.ts";

/** Octaves summed: each half the size of the last, so the smallest is a sixteenth of a weather cell. */
export const COVER_OCTAVES = 5;
/** The height layers the weather contract carries (low, middle, high). */
export const COVER_LAYERS = 3;

/** The cover pattern at q (lattice units), 0 to 1: octaves of simplex, each half the size and half the weight of the last. */
export function coverPattern<S>(o: Ops<S>, q: V3<S>): S {
  let sum = o.k(0);
  let f = 1;
  let a = 1;
  let norm = 0;
  const zero = o.k(0);
  for (let k = 0; k < COVER_OCTAVES; k++) {
    // Each octave moved along a diagonal so the octaves' lattices do not line up at the origin.
    const p: V3<S> = [o.add(o.mul(q[0], o.k(f)), o.k(17.3 * k)), o.add(o.mul(q[1], o.k(f)), o.k(31.7 * k)), o.add(o.mul(q[2], o.k(f)), o.k(47.1 * k))];
    sum = o.add(sum, o.mul(simplex(o, p, zero).value, o.k(a)));
    norm += a;
    f *= 2;
    a *= 0.5;
  }
  // Simplex sums stay within about ±1 (SIMPLEX_SCALE), so this stays within 0..1.
  return o.add(o.mul(sum, o.k(0.5 / norm)), o.k(0.5));
}

/** Lattice units per radian on the unit sphere for weather cells `spacing_rad` apart: one cell is one lattice cell. */
export const coverFrequency = (spacing_rad: number) => 1 / Math.max(1e-6, spacing_rad);

/**
 * Each layer's offset into the pattern, so the layers (and different worlds and days) lie on different parts of it.
 * Kept within the hash's period, so no large number ever reaches the GPU.
 */
export function coverOffsets(seed: string): V3<number>[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0;
  const next = () => ((h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0), (h % 100000) / 100000);
  return Array.from({ length: COVER_LAYERS }, () => [40 + 180 * next(), 40 + 180 * next(), 40 + 180 * next()] as V3<number>);
}

// The pattern's distribution, measured once on the processor at a fixed spread of points (deterministic): sorted values.
let sorted: Float64Array | null = null;
const SAMPLES = 24000;
function distribution(): Float64Array {
  if (sorted) return sorted;
  const v = new Float64Array(SAMPLES);
  const golden = Math.PI * (3 - Math.sqrt(5));
  // A Fibonacci spread over a sphere 20 lattice cells in radius: thousands of independent features.
  for (let i = 0; i < SAMPLES; i++) {
    const z = 1 - (2 * (i + 0.5)) / SAMPLES;
    const r = Math.sqrt(1 - z * z);
    const t = i * golden;
    v[i] = coverPattern(NUM, [100 + 20 * r * Math.cos(t), 100 + 20 * r * Math.sin(t), 100 + 20 * z]);
  }
  sorted = v.sort();
  return sorted;
}

/** The pattern value above which a share `cover` of the ground lies (cloud is drawn where the pattern exceeds it). */
export function coverThreshold(cover: number): number {
  const s = distribution();
  if (!(cover > 0)) return 1;
  if (cover >= 1) return 0;
  // The (1 - cover) quantile, interpolated.
  const x = (1 - cover) * (s.length - 1);
  const i = Math.floor(x);
  const f = x - i;
  return s[i]! * (1 - f) + s[Math.min(s.length - 1, i + 1)]! * f;
}

/**
 * The cloud decks of a world as the GPU draws them: per height layer, one RGBA picture in the face's layout (row 0
 * at the south, as `TrueTexture`): RGB the layer's in-cloud reflectance per colour (linear, 0..255: the slab's
 * reflectance at the cloud's own optical depth times its condensate's colour), A the pattern threshold for the cell's
 * cover (0..255 for 0..1; 255 is no cloud). With `freq` (lattice units per radian) and each layer's offset.
 */
export interface CloudDecks {
  width: number;
  height: number;
  layers: Uint8Array[];
  freq: number;
  offsets: V3<number>[];
  /**
   * PQ-CL2: each deck's eastward wind along each row, m/s, RGBA rows (R the low deck, G the middle, B the high), row 0
   * at the south: the zonal jets the GPU carries the decks along between kernel pictures. RC3: the kernel's flow's own
   * wind by latitude (`flow`), rising with height; zero (no carrying) for a picture read without its flow.
   */
  zonal: Float32Array;
  /** RC3: what carries this picture's cloud from its date (the weather op's `want: "carry"`): its rows and its storms. */
  flow?: FlowTable;
  /** The picture's clock time this picture is the kernel's for, seconds since the campaign's epoch (absent: the open's). */
  at_s?: number;
}
