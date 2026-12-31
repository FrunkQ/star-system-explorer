// Cloud cover as a share of the ground (PQ-CL1, Alex 1 Dec: Earth "a bit hazy - no clear view to earth surface - just
// the way they smear"). The weather contract gives each cell's cloud cover as the FRACTION OF THE CELL COVERED BY
// CLOUD (sse-weather contract.rs `Layer::cloud_cover`), with the cloud's own optical depth. Drawn as before, a cell with
// 60% cover was a 60%-strength veil over the whole cell: no clear sky anywhere, the coarse cells blurred together, and
// at a disc's size the ground seen through milk. Drawn as what the number means: cloud over 60% of the cell, at its
// own optical depth, and clear sky over the rest.
//
// FE2 (two critics, 26 Dec 2026: Ixora's clouds "hard white specks"): the kernel's numbers are held over a patch of a
// few cells, not cell by cell. The pattern's largest features are COVER_GROUPS octaves larger than a cell, so an even
// cover gathers into fields and gaps as real cloud does, the share under cloud being the kernel's on average over the
// patch; and a cloud's depth runs from thin at its edge to thick in its core about the kernel's mean (`cloudBody`).
//
// Where in the cell the cloud lies is below the kernel's resolution, so a deterministic pattern chooses it (the
// shared roughening's rule, PQ7: sub-cell detail only, never a fact): a sum of simplex octaves (ladder-noise.ts, the
// same maths on the processor and as a GPU node), thresholded so the share above the threshold is the cover. The
// threshold is read off the pattern's own measured distribution (`coverThreshold`), so the share of cloud drawn
// equals the kernel's cover; the test holds it to that. Each height layer has its own pattern, so layers overlap at
// random (the usual overlap rule for layers with no shared cause). Presentation only: no fact is changed, the picture is the same for the same world and day.
// Fudge register: "Where in a cell its cloud lies".
import { octaveKeep, simplex, NUM, type Ops, type V3 } from "./ladder-noise.ts";
import { RUNG_FADE } from "./ladder.ts";
import { constant } from "../../ui-contract/src/index.ts";
import type { FlowTable } from "./stirred-carry.ts";

/** Octaves of one weather cell and smaller: each half the size of the last, the smallest a sixteenth of a cell. */
export const COVER_OCTAVES = 5;
/**
 * FE2: octaves larger than a weather cell, each twice the size of the last: 2 and 4 cells (a cell is about 200 km on
 * an Earth). Without them nothing said which neighbouring cells' clouds belong together, so an even part-cover came out
 * as one speck a cell, evenly spaced ("popcorn", two critics, 26 Dec 2026). Real cloud has no size of its own: its
 * sizes follow one power law from 0.1 km to 1500 km, half the cover in clouds of 200 km or more (Wood and Field 2011).
 */
export const COVER_GROUPS = 2;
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

/**
 * FE3e: an octave is a heap with a lit side and a dark side of its own only from eight pixels a wave, fading out by four
 * (TOP_MIN_PX times RUNG_FADE). Under that each side is a pixel or two wide, and the flow draws the heaps out, so the
 * light came out as fine dark and bright strokes, as if engraved (Ixora close up near its night side, 29 Dec 2026).
 * What fades goes to `steepLost`: tops too fine to draw, lit as their spread. The cover itself is as fine as before.
 */
export const TOP_MIN_PX = 4;

/** Every octave's frequency, in waves per weather cell: the largest group first. */
const FREQS = Array.from({ length: COVER_GROUPS + COVER_OCTAVES }, (_, k) => Math.pow(2, k - COVER_GROUPS));
/** Each octave's weight in the sum: one cell 1, each smaller half the last, each larger GROUP_GAIN times the last. */
const GROUP_GAIN = 1.15;
const WEIGHTS = FREQS.map((f, k) => (f < 1 ? Math.pow(GROUP_GAIN, COVER_GROUPS - k) : 1 / f));
/**
 * How far the groups' own slope carries the octaves inside them, in weather cells: a field of cloud is drawn out
 * and hooked by the flow that gathers it, where plain summed noise is round (the domain warp of texture-synthesis).
 */
const GROUP_WARP = 0.15;
const WEIGHT_SUM = WEIGHTS.reduce((a, b) => a + b, 0);
const WEIGHT_SQ = Math.sqrt(WEIGHTS.reduce((a, b) => a + b * b, 0));

/** What `coverDetail` sums with. Beyond the plain operations, what the GPU has and the processor does without. */
export interface CoverOps<S> extends Ops<S> {
  hold?(a: S): S;
  pixels?(at: V3<S>): S;
  across?(at: V3<S>): readonly [V3<S>, V3<S>];
  /** The noise by another road to the same numbers (the GPU's table, ladder-node.ts `simplexRead`). */
  noise?(p: V3<S>): { value: S; grad: V3<S> };
  /**
   * The octaves of a cell and smaller, taken one after another over the running sums. The GPU gives a loop, so its
   * program holds one octave for all of them; `body` therefore takes no screen derivative (Direct3D writes a loop with one
   * out in full), and gets its octave as numbers of the loop: which it is, waves a cell, and weight.
   */
  octaves?(from: number, to: number, sums: S[], body: (k: S, f: S, a: S, sums: S[]) => S[]): S[];
}

/**
 * The cover pattern drawn no finer than a pixel (render-mining item 2; ladder rung 7, "Earth's cloud a fine speckle").
 * `px_per_cell` is how many screen pixels one lattice cell of the first octave spans (null: every octave, as the
 * processor measures the pattern). An octave whose features are under about two pixels fades out (ladder-noise.ts
 * `octaveKeep`): `value` is the pattern with what the pixel can hold, and `spread` the standard deviation of what was
 * left out. A pixel then covers the share of its area where value plus the lost part passes the threshold, which is
 * the threshold's step widened by `spread` (`coverShare`): the lost puffs are drawn as what they are at that size, a
 * part-clear veil of the cell's own cover, never as salt and pepper.
 *
 * `o.pixels`, given a moved place, measures the pixels across a cell there (the GPU's own derivatives): the groups' warp
 * squeezes the octaves inside them in places, and an octave squeezed under two pixels has to fade like any other.
 *
 * OB1: `o.across`, given a place, says how it moves over one pixel each way (the GPU's own derivatives of the place, which
 * is smooth). `slope` is then how the drawn pattern changes over that pixel, from each octave's own analytic gradient. The
 * GPU's derivative of the pattern itself is one number for each block of 2 by 2 pixels, a difference between
 * neighbours: cloud tops lit by it were stepped, and blocky once the picture was enlarged.
 */
export function coverDetail<S>(o: CoverOps<S>, q: V3<S>, px_per_cell: S | null): { value: S; spread: S; steepLost: S; slope: [S, S] } {
  const zero = o.k(0);
  const hold = (x: S) => (o.hold ? o.hold(x) : x);
  // Where the smaller octaves are read: moved by the groups' slope as each group is laid.
  let at = q;
  let px = px_per_cell;
  let over = o.across?.(at);
  const noise = (p: V3<S>) => (o.noise ? o.noise(p) : simplex(o, p, zero));
  let grad: V3<S> = [zero, zero, zero];
  // The sum, the spread and steepness lost to the pixel, and the slope each way across it.
  const lay = (k: S, f: S, a: S, [sum, lost, lostSteep, sx, sy]: S[]): S[] => {
    // Each octave moved along a diagonal so the octaves' lattices do not line up at the origin.
    const n = noise([o.add(o.mul(at[0], f), o.mul(k, o.k(17.3))), o.add(o.mul(at[1], f), o.mul(k, o.k(31.7))), o.add(o.mul(at[2], f), o.mul(k, o.k(47.1)))]);
    grad = n.grad;
    // Pixels across one feature of this octave.
    const keep = px === null ? o.k(1) : hold(octaveKeep(o, o.div(px, f), CELL_MIN_PX, RUNG_FADE));
    // What of it is drawn as a height of its own in the light on the tops (TOP_MIN_PX).
    const heap = px === null ? o.k(1) : hold(octaveKeep(o, o.div(px, f), TOP_MIN_PX, RUNG_FADE));
    const along = (d: V3<S>) => o.mul(o.add(o.add(o.mul(n.grad[0], d[0]), o.mul(n.grad[1], d[1])), o.mul(n.grad[2], d[2])), o.mul(heap, o.mul(o.mul(a, f), o.k(0.5 / WEIGHT_SUM))));
    // The faded octave keeps keep² of its variance; the rest, 1 − keep², is what the pixel lost.
    const gone = (kept: S) => o.mul(o.sub(o.k(1), o.mul(kept, kept)), o.mul(a, a));
    return [
      o.add(sum!, o.mul(n.value, o.mul(keep, a))),
      o.add(lost!, gone(keep)),
      // Its steepness goes as weight times frequency (a·f, the same for every octave of a cell and smaller).
      o.add(lostSteep!, o.mul(gone(heap), o.mul(f, f))),
      over ? o.add(sx!, along(over[0])) : sx!,
      over ? o.add(sy!, along(over[1])) : sy!,
    ];
  };
  let sums: S[] = [zero, zero, zero, zero, zero];
  for (let k = 0; k < COVER_GROUPS; k++) {
    sums = lay(o.k(k), o.k(FREQS[k]!), o.k(WEIGHTS[k]!), sums).map(hold);
    // Sideways to the slope (its components taken in turn), so the warp swirls rather than only squeezes.
    const w = o.k(GROUP_WARP);
    at = ([o.add(at[0], o.mul(w, o.sub(grad[1], grad[2]))), o.add(at[1], o.mul(w, o.sub(grad[2], grad[0]))), o.add(at[2], o.mul(w, o.sub(grad[0], grad[1])))] as V3<S>).map(hold) as V3<S>;
    if (px !== null && o.pixels) px = hold(o.pixels(at));
    over = o.across?.(at);
  }
  if (o.octaves) sums = o.octaves(COVER_GROUPS, WEIGHTS.length, sums, lay);
  else for (let k = COVER_GROUPS; k < WEIGHTS.length; k++) sums = lay(o.k(k), o.k(FREQS[k]!), o.k(WEIGHTS[k]!), sums);
  const [sum, lost, lostSteep] = sums as [S, S, S];
  const slope: [S, S] = [sums[3]!, sums[4]!];
  // Simplex sums stay within about ±1 (SIMPLEX_SCALE), so this stays within 0..1.
  const value = o.add(o.mul(sum, o.k(0.5 / WEIGHT_SUM)), o.k(0.5));
  // The octaves are near independent, so their spreads add in squares: the lost share of the whole pattern's spread.
  // (The processor's own measure of the pattern draws every octave and loses nothing.)
  const spread = px_per_cell === null ? o.k(0) : o.mul(o.sqrt(lost), o.k(coverSpread() / WEIGHT_SQ));
  return { value, spread, steepLost: o.sqrt(o.mul(lostSteep, o.k(1 / STEEP_SQ))), slope };
}

/** The octaves' steepness in squares, summed (each octave's slope goes as its weight times its frequency). */
const STEEP_SQ = WEIGHTS.reduce((s, a, k) => s + (a * FREQS[k]!) ** 2, 0);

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
    const p: V3<number> = [MIDDLE + DRAWN * r * Math.cos(t), MIDDLE + DRAWN * r * Math.sin(t), MIDDLE + DRAWN * z];
    const e = 1e-3;
    // Along one direction a point, each axis in turn: the pattern has no way it prefers, and three times the work for
    // the same mean held the page for most of a second as the first world's clouds came in.
    const [a, b] = [[...p] as V3<number>, [...p] as V3<number>];
    a[i % 3]! -= e;
    b[i % 3]! += e;
    const g = (coverPattern(NUM, b) - coverPattern(NUM, a)) / (2 * e);
    q += g * g;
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

/** How even a cloud is in depth, 0 (thin edges, thick cores) to 1 (a level slab): the least, in broken cloud, and in overcast. */
const EVEN_BROKEN = 0.2;
const EVEN_OVERCAST = 0.75;

/**
 * FE2: how bright a cloud is at this place, over its cell's own in-cloud reflectance `r` (0..1, the brightest colour's).
 * The kernel's optical depth is the mean over a cell's cloud. Drawn the same all over, every cloud was a flat white
 * cut-out with a hard edge. Broken cloud's depth runs from nothing at its edge to several times the mean in its core,
 * close to an exponential spread about the mean, and overcast is far more level (Barker, Wielicki and Parker 1996: a
 * gamma distribution fits marine cloud's depths; the exponential is its shape 1). The pattern says where: `u`, the place's rank within the cell's
 * cloud (1 at its edge, 0 in its core), is the share of the pattern above it over the cell's cover, so the depth is
 * -m ln(u). `m` is set so the cloud's mean reflectance stays the kernel's: with x = (1 - g) depth / 2 and R = x / (1 + x)
 * (weather.ts `slabReflectance`), the mean of R over an exponential of mean m is 1 - exp(1/m) E1(1/m) / m, inverted by
 * the fit below (within 0.003 of r for r up to 0.9; the test holds it). `value`, `spread` and `t` as `coverShare`
 * has them: where the pixel has lost the pattern it holds edge and core alike, and the mean is drawn. The cloud drawn
 * keeps the kernel's brightness within 6% at every size on screen (the test holds it).
 */
export function cloudBody<S>(o: Ops<S>, r: S, value: S, spread: S, t: S, above: (x: S) => S): S {
  const one = o.k(1);
  const cover = o.max(above(t), o.k(1 / 255));
  // The pattern's mean over the pixel's cloudy part: `value` itself where the pattern is drawn whole; else the threshold
  // and the mean excess of a spread over it (0.8 standard deviations where value is the threshold, a normal's own).
  const d = o.sub(value, t);
  const cloudy = o.add(t, o.mul(o.k(0.5), o.add(d, o.sqrt(o.add(o.mul(d, d), o.mul(o.k(2.56), o.mul(spread, spread)))))));
  const u = o.min(o.max(o.div(above(cloudy), cover), o.k(1 / 255)), one);
  const x = o.mul(meanDepth(o, r), o.sub(o.k(0), o.log(u)));
  const local = o.div(o.div(x, o.add(one, x)), o.max(r, o.k(1e-4)));
  const lost = o.min(o.mul(spread, o.k(1 / coverSpread())), one);
  const even = o.add(o.k(EVEN_BROKEN), o.mul(cover, o.k(EVEN_OVERCAST - EVEN_BROKEN)));
  // How much of the shaping is drawn: none where the pattern is lost, less the more overcast the cell.
  const k = o.mul(o.sub(one, o.mul(lost, lost)), o.sub(one, even));
  return o.add(one, o.mul(k, o.sub(local, one)));
}

/** The mean of an exponential spread of x whose x / (1 + x) averages `r` (a fit to the exact integral; `cloudBody`). */
function meanDepth<S>(o: Ops<S>, r: S): S {
  const c = o.min(o.max(r, o.k(0)), o.k(0.95));
  return o.mul(o.div(c, o.sub(o.k(1), c)), o.add(o.k(1), o.div(c, o.sub(o.k(1), o.mul(o.k(0.76), o.mul(c, c))))));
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
 * FE3i: how far the pattern moves on through its own space in a day, weather cells: a bank is under another part of the
 * sky the next day, and a minute later it has hardly moved. By 1.5 cells the share of sky under cloud at a place says
 * next to nothing of the day before's (the test holds it), so over the days a place has the share its weather gives it.
 * A drawing's rate, not a fact: fudge register, "Where in a cell its cloud lies".
 */
export const BANK_CELLS_DAY = 1.5;
/** The part of the pattern the offsets keep to, lattice cells: its middle and how far each side. */
const OFFSET_MID = 130;
const OFFSET_REACH = 90;
/** The axes' periods, one to the other, so a layer never comes back along the way it went. */
const OFFSET_RATES = [0.83, 1, 1.15] as const;

/**
 * Each layer's offset into the pattern, so the layers (and different worlds and days) lie on different parts of it.
 * A smooth function of the date (`at_s`, absolute seconds, and `since_s` on from it, kept apart because a date since the
 * Big Bang holds no single seconds): the same world and moment always give the same banks, and they move on without a
 * jump as the clock runs. Each axis swings to and fro, so the offsets stay within the hash's period and no large
 * number ever reaches the GPU.
 */
export function coverOffsets(seed: string, at_s = 0, since_s = 0): V3<number>[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0;
  const next = () => ((h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0), (h % 100000) / 100000);
  // The three swings' mean speed (root mean square) is BANK_CELLS_DAY.
  const spin = (BANK_CELLS_DAY * Math.SQRT2) / (OFFSET_REACH * Math.hypot(...OFFSET_RATES)) / (2 * Math.PI) / constant("day");
  const swing = (rate: number) => {
    const turns = next() + ((at_s * spin * rate) % 1) + since_s * spin * rate;
    return OFFSET_MID + OFFSET_REACH * Math.sin(2 * Math.PI * turns);
  };
  return Array.from({ length: COVER_LAYERS }, () => OFFSET_RATES.map(swing) as V3<number>);
}

// The pattern's distribution, measured once on the processor at a fixed spread of points (deterministic): sorted values.
let sorted: Float64Array | null = null;
const SAMPLES = 24000;
/** The sphere the pattern is measured over, lattice cells: its radius and its middle (kept inside the hash's period). */
const DRAWN = 80;
const MIDDLE = 200;
function distribution(): Float64Array {
  if (sorted) return sorted;
  const v = new Float64Array(SAMPLES);
  const golden = Math.PI * (3 - Math.sqrt(5));
  // A Fibonacci spread over a sphere DRAWN lattice cells in radius: thousands of independent features, the groups' too.
  for (let i = 0; i < SAMPLES; i++) {
    const z = 1 - (2 * (i + 0.5)) / SAMPLES;
    const r = Math.sqrt(1 - z * z);
    const t = i * golden;
    v[i] = coverPattern(NUM, [MIDDLE + DRAWN * r * Math.cos(t), MIDDLE + DRAWN * r * Math.sin(t), MIDDLE + DRAWN * z]);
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
  /** Each layer's offset into the pattern at the picture's own date. */
  offsets: V3<number>[];
  /** FE3i: what the offsets came from (`coverOffsets`), so the banks can be moved on from that date as the clock runs. Absent: they stay. */
  banks?: { seed: string; at_s: number };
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

/** FE3i: how far from their own date a world's decks still stand for the date shown, seconds: a face's date is taken to the whole hour. */
const SAME_DATE_S = 3600;

/** FE3i: whether decks are the weather's picture for the date `at_s` (absolute seconds); undated ones always are. */
export const decksAreFor = (d: CloudDecks, at_s: number): boolean => !d.banks || Math.abs(d.banks.at_s - at_s) <= SAME_DATE_S;
