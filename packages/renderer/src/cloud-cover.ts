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
import { octaveKeep, simplex, NUM, type Ops, type V3 } from "./ladder-noise.ts";
import { RUNG_FADE } from "./ladder.ts";
import type { FlowTable } from "./stirred-carry.ts";

/** Octaves summed: each half the size of the last, so the smallest is a sixteenth of a weather cell. */
export const COVER_OCTAVES = 5;
/** The height layers the weather contract carries (low, middle, high). */
export const COVER_LAYERS = 3;

/** The cover pattern at q (lattice units), 0 to 1: octaves of simplex, each half the size and half the weight of the last. */
export function coverPattern<S>(o: Ops<S>, q: V3<S>): S {
  return coverDetail(o, q, null).value;
}

/**
 * A lattice cell of simplex holds about one wave of the pattern, and a wave needs two pixels to be drawn (Nyquist):
 * an octave is drawn whole at two pixels a cell (CELL_MIN_PX times the ladder's fade, RUNG_FADE) and not at all at
 * one. Checked against a drawing eight times finer, averaged down (tests/ui/deck-folds/detail.ts): at two pixels a
 * cell this halves the error against what each pixel truly holds; fading from four pixels down lost visible puffs.
 */
export const CELL_MIN_PX = 1;

/** Each octave's weight in the sum (the first 1, each next half), and their total. */
const WEIGHTS = Array.from({ length: COVER_OCTAVES }, (_, k) => Math.pow(0.5, k));
const WEIGHT_SUM = WEIGHTS.reduce((a, b) => a + b, 0);
const WEIGHT_SQ = Math.sqrt(WEIGHTS.reduce((a, b) => a + b * b, 0));

/**
 * The cover pattern drawn no finer than a pixel (render-mining item 2; ladder rung 7, "Earth's cloud a fine speckle").
 * `px_per_cell` is how many screen pixels one lattice cell of the first octave spans (null: every octave, as the
 * processor measures the pattern). An octave whose features are under about two pixels fades out (ladder-noise.ts
 * `octaveKeep`): `value` is the pattern with what the pixel can hold, and `spread` the standard deviation of what was
 * left out. A pixel then covers the share of its area where value plus the lost part passes the threshold, which is
 * the threshold's step widened by `spread` (`coverShare`): the lost puffs are drawn as what they are at that size, a
 * part-clear veil of the cell's own cover, never as salt and pepper.
 */
export function coverDetail<S>(o: Ops<S>, q: V3<S>, px_per_cell: S | null): { value: S; spread: S; steepLost: S } {
  let sum = o.k(0);
  let lost = o.k(0);
  let lostSteep = o.k(0);
  let f = 1;
  const zero = o.k(0);
  for (let k = 0; k < COVER_OCTAVES; k++) {
    // Each octave moved along a diagonal so the octaves' lattices do not line up at the origin.
    const p: V3<S> = [o.add(o.mul(q[0], o.k(f)), o.k(17.3 * k)), o.add(o.mul(q[1], o.k(f)), o.k(31.7 * k)), o.add(o.mul(q[2], o.k(f)), o.k(47.1 * k))];
    const a = WEIGHTS[k]!;
    // Pixels across one feature of this octave.
    const keep = px_per_cell === null ? o.k(1) : octaveKeep(o, o.mul(px_per_cell, o.k(1 / f)), CELL_MIN_PX, RUNG_FADE);
    sum = o.add(sum, o.mul(simplex(o, p, zero).value, o.mul(keep, o.k(a))));
    // The faded octave keeps keep² of its variance; the rest, 1 − keep², is what the pixel lost.
    lost = o.add(lost, o.mul(o.sub(o.k(1), o.mul(keep, keep)), o.k(a * a)));
    // Its steepness goes as weight times frequency (a·f, the same for every octave here).
    lostSteep = o.add(lostSteep, o.mul(o.sub(o.k(1), o.mul(keep, keep)), o.k(a * a * f * f)));
    f *= 2;
  }
  // Simplex sums stay within about ±1 (SIMPLEX_SCALE), so this stays within 0..1.
  const value = o.add(o.mul(sum, o.k(0.5 / WEIGHT_SUM)), o.k(0.5));
  // The octaves are near independent, so their spreads add in squares: the lost share of the whole pattern's spread.
  // (The processor's own measure of the pattern draws every octave and loses nothing.)
  const spread = px_per_cell === null ? o.k(0) : o.mul(o.sqrt(lost), o.k(coverSpread() / WEIGHT_SQ));
  return { value, spread, steepLost: o.sqrt(o.mul(lostSteep, o.k(1 / STEEP_SQ))) };
}

/** The octaves' steepness in squares, summed (each octave's slope goes as its weight times its frequency). */
const STEEP_SQ = WEIGHTS.reduce((s, a, k) => s + a * a * Math.pow(4, k), 0);

/**
 * The whole pattern's steepness: the root mean square of its change per lattice unit along one direction on the
 * surface, measured once from the simplex gradients at the same spread of points as `coverThreshold`. With the
 * spread, how steeply cloud tops built on the pattern rise (gpu-cloud-decks.ts: the slope of tops too fine to draw).
 */
let steepAll: number | null = null;
export function coverSteepness(): number {
  if (steepAll !== null) return steepAll;
  let q = 0;
  const N = 4000;
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) {
    const z = 1 - (2 * (i + 0.5)) / N;
    const r = Math.sqrt(1 - z * z);
    const t = i * golden;
    const p: V3<number> = [100 + 20 * r * Math.cos(t), 100 + 20 * r * Math.sin(t), 100 + 20 * z];
    const e = 1e-3;
    const g = ([0, 1, 2] as const).map((ax) => {
      const a = [...p] as V3<number>;
      const b = [...p] as V3<number>;
      a[ax] = p[ax] - e;
      b[ax] = p[ax] + e;
      return (coverPattern(NUM, b) - coverPattern(NUM, a)) / (2 * e);
    });
    // Mean square along one direction: a third of the 3D gradient's.
    q += (g[0]! * g[0]! + g[1]! * g[1]! + g[2]! * g[2]!) / 3;
  }
  return (steepAll = Math.sqrt(q / N));
}

/**
 * The share of a pixel under cloud where the pattern, as drawn, is `value` with `spread` left out, against the
 * threshold `t`, with `edge` the drawn pattern's own change across the pixel. The lost part is taken to have the
 * whole pattern's own shape, scaled to its spread, so the share is the pattern's measured tail (`coverAbove`, given as
 * `above` so the GPU reads it from a small table) at the threshold seen through that scaling. With every octave lost
 * (value the mean, spread the whole) this is exactly the cell's cover; with nothing lost, a step one pixel wide.
 * The pixel's own width joins the spread in squares (a smooth step's half-width is 1.88 standard deviations).
 */
export function coverShare<S>(o: Ops<S> & { div(a: S, b: S): S }, value: S, spread: S, t: S, edge: S, above: (x: S) => S): S {
  const e = o.mul(edge, o.k(1 / 1.88));
  const s = o.max(o.sqrt(o.add(o.mul(spread, spread), o.mul(e, e))), o.k(1e-5));
  return above(o.add(o.k(0.5), o.mul(o.sub(t, value), o.div(o.k(coverSpread()), s))));
}

/** The share of the pattern above x (cloud where the pattern passes x): coverThreshold's inverse; 1 below 0, 0 above 1. */
export function coverAbove(x: number): number {
  const s = distribution();
  if (!(x > s[0]!)) return 1;
  if (x >= s[s.length - 1]!) return 0;
  let lo = 0;
  let hi = s.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (s[m]! <= x) lo = m;
    else hi = m;
  }
  const f = (x - s[lo]!) / Math.max(1e-12, s[hi]! - s[lo]!);
  return 1 - (lo + f) / (s.length - 1);
}

/** coverAbove as a table over 0..1, `n` entries, for the GPU (bytes, 0..255). */
export function coverAboveTable(n = 256): Uint8Array {
  const out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const v = Math.round(255 * coverAbove(i / (n - 1)));
    out.set([v, v, v, 255], i * 4);
  }
  return out;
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

/** The whole pattern's standard deviation, from the same measured spread of points. */
let spreadAll: number | null = null;
export function coverSpread(): number {
  if (spreadAll !== null) return spreadAll;
  const s = distribution();
  let m = 0;
  for (const v of s) m += v;
  m /= s.length;
  let q = 0;
  for (const v of s) q += (v - m) * (v - m);
  return (spreadAll = Math.sqrt(q / s.length));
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
  /**
   * Render-mining item 1: each deck's base and top above the ground, metres, cover-weighted over the cells (the
   * weather contract's `base_m`, `top_m`). Absent: no relief, tops at the shell.
   */
  heights?: { base_m: number; top_m: number }[];
  /** The picture's clock time this picture is the kernel's for, seconds since the campaign's epoch (absent: the open's). */
  at_s?: number;
}
