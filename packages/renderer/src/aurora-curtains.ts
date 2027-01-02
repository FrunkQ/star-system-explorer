// How an aurora's light lies in space (AU3): the one shape the globe's shells (gpu-aurora.ts), the ground's sky
// (gpu-aurora-sky.ts) and the light meter all follow. The kernel says how much light an oval gives, where the oval is,
// how high each line glows, what share gathers into curtains, how wide and how many (`sse.glow.curtains`); this file
// only lays that light out: folded ribbons along the oval, standing along the field's lines, with rays in them. The
// shapes of the folds are decoration (docs/fudges F-AU6) and never change how much light there is. All lengths are in
// globe radii and all angles in radians, so nothing here knows which world it is.
import type { AuroraDrawLayer } from "./aurora.ts";

/** Ovals and lines of each the GPU draws at once, and curtains side by side in one. */
export const OVALS_MAX = 2;
export const LINES_MAX = 4;
export const CURTAINS_MAX = 4;
/** Steps a look takes through the glowing air, on each side of its lowest point. */
export const MARCH_STEPS = 24;
/** From the ground a look cuts across a curtain's finest rays, so it takes more: at 48 the sum moved by a fifth with where
 * the steps fell, and the picture was hatched. */
export const SKY_STEPS = 96;

/**
 * A line's light by height is Chapman's layer, exp(−y − e^(−y)) with y heights over the layer's depth: sharp below,
 * where the particles stop, and trailing off above. From the kernel's median height and its span from a tenth to nine
 * tenths of the light: the median lies at y = −ln ln 2, and the span is ln(ln 10 / ln(10/9)) deep.
 */
export const CHAPMAN_MEDIAN = -Math.log(Math.log(2));
export const CHAPMAN_SPAN = Math.log(Math.log(10) / Math.log(10 / 9));
/** How far down and up a layer is followed, in its own depths: all but 0.2 % and 0.7 % of its light. */
const DOWN = 1.8;
const UP = 5;

/** One line in an oval: where its layer sits and how deep it is, globe radii, and its light seen straight down. */
export interface AuroraLine {
  base: number;
  depth: number;
  rgb: [number, number, number];
}
/** One oval (or a glow over the whole night side), with the lines its air gives off. */
export interface AuroraOval {
  colatitude: number;
  width: number;
  diffuse: boolean;
  shift: number;
  bias: number;
  /** Share of the light in curtains, one curtain's width, how many, and how bright each is over the oval's mean. */
  share: number;
  curtain: number;
  count: number;
  contrast: number;
  lines: AuroraLine[];
}

const lum = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;

/** The layers gathered into ovals, the brightest few, and the shell that holds them all. */
export function ovalsOf(layers: readonly AuroraDrawLayer[]): Ovals {
  let had = sorted.get(layers);
  if (!had) sorted.set(layers, (had = sortOvals(layers)));
  return had;
}
type Ovals = { ovals: AuroraOval[]; low: number; high: number };
/** Each list of layers sorted once: the meter asks for the same one a few hundred looks a picture. */
const sorted = new WeakMap<readonly AuroraDrawLayer[], Ovals>();
function sortOvals(layers: readonly AuroraDrawLayer[]): Ovals {
  const by = new Map<string, AuroraOval>();
  for (const l of layers) {
    const key = `${l.diffuse}|${l.colatitude_rad}|${l.width_rad}|${l.night_shift_rad ?? 0}`;
    let o = by.get(key);
    if (!o) {
      const c = l.diffuse ? undefined : l.curtains;
      const count = c ? Math.max(1, Math.min(CURTAINS_MAX, Math.round(c.count))) : 0;
      o = { colatitude: l.colatitude_rad, width: l.width_rad, diffuse: l.diffuse, shift: l.night_shift_rad ?? 0, bias: l.midnight_bias ?? 0, share: c?.share ?? 0, curtain: c?.width_rad ?? l.width_rad, count, contrast: c ? (c.share * l.width_rad) / (count * c.width_rad) : 0, lines: [] };
      by.set(key, o);
    }
    const depth = l.thickness / CHAPMAN_SPAN;
    o.lines.push({ base: l.radius - CHAPMAN_MEDIAN * depth, depth, rgb: l.rgb });
  }
  const light = (o: AuroraOval) => o.lines.reduce((a, x) => a + lum(x.rgb), 0);
  const ovals = [...by.values()].sort((a, b) => light(b) - light(a)).slice(0, OVALS_MAX);
  for (const o of ovals) o.lines = o.lines.filter((x) => lum(x.rgb) > 0).sort((a, b) => lum(b.rgb) - lum(a.rgb)).slice(0, LINES_MAX);
  const all = ovals.flatMap((o) => o.lines);
  if (!all.length) return { ovals: [], low: 1, high: 1 };
  return { ovals, low: Math.max(1.0001, Math.min(...all.map((l) => l.base - DOWN * l.depth))), high: Math.max(...all.map((l) => l.base + UP * l.depth)) };
}

/**
 * What an oval throws straight down on level ground under its middle, its lines together: a strip of even glow of
 * radiance L as wide as its full width at half height, a height h up, fills 4 atan(half width / h) of the sky's look down.
 */
export function thrownDown(o: Pick<AuroraOval, "width" | "diffuse" | "lines">): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  for (const l of o.lines) {
    const sky = o.diffuse ? 2 * Math.PI : 4 * Math.atan(o.width / 2 / Math.max(1e-6, l.base - 1));
    for (let c = 0; c < 3; c++) out[c]! += sky * l.rgb[c]!;
  }
  return out;
}

/**
 * The folds: how far a place is carried along and across the oval before its curtain is looked up, as a few waves. Each
 * is [wave number over the oval's width, carry as a share of that width, its direction, the way it carries, its phase].
 * The phases, and `WANDER_AT`, are our choice among many alike: these lay a ribbon across the way in to Samsa VI's colony.
 */
export const FOLDS: readonly { k: number; a: number; dir: readonly [number, number, number]; to: readonly [number, number, number]; p: number }[] = [
  { k: 2.3, a: 0.13, dir: [0.77, -0.52, 0.37], to: [-0.43, 0.68, 0.59], p: 3.3 },
  { k: 5.9, a: 0.1, dir: [-0.31, 0.81, -0.5], to: [0.72, 0.25, -0.65], p: 2.8 },
  { k: 13.7, a: 0.05, dir: [0.64, 0.45, 0.62], to: [-0.58, 0.74, -0.34], p: 2 },
  { k: 31, a: 0.017, dir: [-0.83, -0.29, 0.47], to: [0.36, -0.61, 0.71], p: 4.8 },
];
/** A curtain's bright and dark stretches, and the rays standing in it: [wave number, strength, direction]. */
export const STRETCHES: readonly { k: number; a: number; dir: readonly [number, number, number] }[] = [
  { k: 1.1, a: 0.9, dir: [0.48, 0.79, -0.38] },
  { k: 3.1, a: 0.6, dir: [-0.7, 0.41, 0.58] },
];
/**
 * The rays standing in a curtain: uneven light along it at a few sizes, each `c` of a curtain's width across and `a`
 * strong. Chance heights and no waves: waves run together into an even comb once distance has taken the finer ones (RTX
 * 4070, 2 Jan 2027). Most are narrower than the glow is tall: wider ones are not rays but a row of beads.
 */
export const RAYS: readonly { c: number; a: number }[] = [
  { c: 0.71, a: 0.3 },
  { c: 0.37, a: 0.55 },
  { c: 0.19, a: 0.75 },
  { c: 0.101, a: 0.75 },
];
/** Rays stand in groups: their strength comes and goes over this many curtain widths. */
export const GROUPS = 9.3;
/** A ray's strength over its `a`, where its group is weakest and by how much it grows to where the group is strongest. */
export const GROUPED = { least: 0.45, more: 0.7 };
/** Where each curtain, and each size of ray in it, starts in the run of chance heights: no two share their gaps. */
export const SALT = { curtain: 37, size: 101 };
/** How many pieces of `c` curtain widths go round an oval: a whole number, so the last meets the first. */
export const piecesRound = (o: Pick<AuroraOval, "colatitude" | "curtain">, c: number): number => Math.max(1, Math.round((2 * Math.PI * Math.sin(o.colatitude)) / (o.curtain * c)));
/** Two ways square to the axis, fixed in the globe: places along an oval are counted from the first. */
export function roundFrom(axis: V): [number[], number[]] {
  const by = Math.abs(axis[2]!) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const e1 = unit([axis[1]! * by[2]! - axis[2]! * by[1]!, axis[2]! * by[0]! - axis[0]! * by[2]!, axis[0]! * by[1]! - axis[1]! * by[0]!]);
  return [e1, [axis[1]! * e1[2]! - axis[2]! * e1[1]!, axis[2]! * e1[0]! - axis[0]! * e1[2]!, axis[0]! * e1[1]! - axis[1]! * e1[0]!]];
}
/** A chance height from -1 to 1 for a whole number. */
const chance = (n: number): number => {
  const fr = (x: number) => x - Math.floor(x);
  let p = fr(n * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fr(p) * 2 - 1;
};
/** Chance heights joined smoothly, `round` (0 to 1) of the way round `pieces` of them, from the `salt`-th on. */
export const uneven = (round: number, pieces: number, salt = 0): number => {
  const x = round * pieces;
  const n = Math.floor(x);
  const t = x - n;
  const k = t * t * (3 - 2 * t);
  return chance((n % pieces) + salt) * (1 - k) + chance(((n + 1) % pieces) + salt) * k;
};
/** Curtains' places across the oval: spread over this share of its width, each wandering by this share. */
export const SPREAD = 0.85;
export const WANDER = 0.1;
/** Where that wander starts, a phase. */
export const WANDER_AT = 1.9;
/** The farthest from its oval's middle a curtain's own middle can lie, over the oval's width: its place, its wander and every fold at once. */
export const REACH = SPREAD * (0.5 - 0.5 / CURTAINS_MAX) + WANDER + FOLDS.reduce((a, w) => a + w.a * Math.hypot(...w.to), 0);
/** Full width at half height over a bell curve's own width. */
export const FWHM = 2 * Math.sqrt(2 * Math.log(2));

type V = readonly number[];
const dot = (a: V, b: V) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const unit = (a: V) => {
  const n = Math.hypot(a[0]!, a[1]!, a[2]!) || 1;
  return [a[0]! / n, a[1]! / n, a[2]! / n];
};

/** Midnight: the way from the star across the magnetic axis (none when the star stands over the pole). */
export function midnightOf(axis: V, toSun: V): number[] {
  const sa = dot(toSun, axis);
  const m = [0, 1, 2].map((i) => -(toSun[i]! - sa * axis[i]!));
  return Math.hypot(m[0]!, m[1]!, m[2]!) > 1e-6 ? unit(m) : [0, 0, 0];
}

/**
 * The oval's light at a place over its mean, the processor twin of gpu-aurora-march.ts: `p` in globe radii, `seen` the
 * smallest thing the picture can show there (globe radii), which a curtain is never drawn finer than: it then keeps
 * its light and loses its edge. A dipole's line r = L sin²θ leads the place down to the ground it stands over.
 */
export function ovalLight(o: AuroraOval, axis: V, mid: V, p: V, seen = 0): number {
  if (o.diffuse) return 1;
  const r = Math.hypot(p[0]!, p[1]!, p[2]!);
  const n = unit(p);
  const na = dot(n, axis);
  const s = na < 0 ? -1 : 1;
  const k = 1 / Math.sqrt(r);
  const q = [0, 1, 2].map((i) => (n[i]! - na * axis[i]!) * k);
  const up = s * Math.sqrt(Math.max(0, 1 - dot(q, q)));
  const f = [0, 1, 2].map((i) => q[i]! + up * axis[i]!);
  const centre = [0, 1, 2].map((i) => s * Math.cos(o.shift) * axis[i]! + Math.sin(o.shift) * mid[i]!);
  const from = (v: V) => Math.acos(Math.max(-1, Math.min(1, dot(unit(v), centre))));
  const ql = Math.hypot(q[0]!, q[1]!, q[2]!);
  const night = 1 + o.bias * (ql > 1e-6 ? dot(q, mid) / ql : 0);
  const t = (from(f) - o.colatitude) / (o.width / FWHM);
  let light = (1 - o.share) * Math.exp(-0.5 * t * t);
  if (o.count > 0) {
    const g = [...f];
    for (const w of FOLDS) {
      const x = o.width * w.a * Math.sin((w.k / o.width) * dot(f, w.dir) + w.p);
      for (let i = 0; i < 3; i++) g[i]! += x * w.to[i]!;
    }
    const c = from(g) - o.colatitude;
    const wide = Math.hypot(o.curtain, seen * FWHM * 0.5);
    const [e1, e2] = roundFrom(axis);
    const turn = Math.atan2(dot(q, e2), dot(q, e1)) / (2 * Math.PI);
    const round = turn < 0 ? turn + 1 : turn;
    for (let i = 0; i < o.count; i++) {
      const at = o.width * (SPREAD * ((i + 0.5) / o.count - 0.5) + WANDER * Math.sin((1.7 / o.width) * dot(f, STRETCHES[1]!.dir) + 2.4 * i + WANDER_AT));
      let m = 1;
      for (const w of STRETCHES) m *= 1 + w.a * Math.sin((w.k / o.width) * dot(f, w.dir) + 1.9 * i + w.k);
      const x = (c - at) / (wide / FWHM);
      const salt = SALT.curtain * (i + 1);
      const strong = GROUPED.least + GROUPED.more * (0.5 + 0.5 * uneven(round, piecesRound(o, GROUPS), salt));
      let rays = 1;
      RAYS.forEach((w, j) => (rays *= 1 + w.a * strong * Math.exp(-0.5 * ((Math.PI * seen) / (o.curtain * w.c)) ** 2) * uneven(round, piecesRound(o, w.c), salt + SALT.size * (j + 1))));
      light += o.contrast * (o.curtain / wide) * m * rays * Math.exp(-0.5 * x * x);
    }
  }
  return light * night;
}

/** A look from `p` along `d` through the shell between `low` and `high`, as up to two stretches, each [near its lowest point, far]. */
export function stretches(p: V, d: V, low: number, high: number): [number, number][] {
  const b = dot(p, d);
  const pp = dot(p, p);
  const top = b * b - pp + high * high;
  if (top <= 0) return [];
  const far = -b + Math.sqrt(top);
  const near = Math.max(0, -b - Math.sqrt(top));
  if (far <= near) return [];
  const dip = b * b - pp + low * low;
  const ground = b < 0 && b * b - pp + 1 > 0;
  if (dip <= 0 || -b + Math.sqrt(dip) < near) {
    const m = Math.min(far, Math.max(near, -b));
    return [[m, near], [m, far]];
  }
  const in1 = -b - Math.sqrt(dip);
  const out: [number, number][] = [];
  if (in1 > near) out.push([in1, near]);
  if (!ground) out.push([-b + Math.sqrt(dip), far]);
  return out;
}

/** Daylight drowns it: a place's share of night, by the sine of the star's height there. */
export const nightShare = (sunUp: number): number => {
  const t = Math.max(0, Math.min(1, (sunUp - 0.05) / (-0.12 - 0.05)));
  return t * t * (3 - 2 * t);
};

/** The aurora's light along a look, in the layers' own units (`grain`: where in each step it is read, 0 to 1): `p` the eye, `d` the look, `axis` and `toSun` in one frame (the globe's or a site's). */
export function auroraAlong(layers: readonly AuroraDrawLayer[], axis: V, toSun: V, p: V, d: V, steps = MARCH_STEPS, grain = 0.5): [number, number, number] {
  const { ovals, low, high } = ovalsOf(layers);
  const out: [number, number, number] = [0, 0, 0];
  const mid = midnightOf(axis, toSun);
  for (const [a, z] of ovals.length ? stretches(p, d, low, high) : [])
    for (let i = 0; i < steps; i++) {
      const u = (i + grain) / steps;
      const s = a + (z - a) * u * u;
      const ds = Math.abs(z - a) * 2 * u / steps;
      const q = [0, 1, 2].map((j) => p[j]! + d[j]! * s);
      const r = Math.hypot(q[0]!, q[1]!, q[2]!);
      const night = nightShare(dot(q, toSun) / r);
      if (night <= 0) continue;
      for (const o of ovals) {
        const k = night * ds * ovalLight(o, axis, mid, q, 0.3 * ds);
        for (const l of o.lines) {
          const y = (r - l.base) / l.depth;
          const e = (k * Math.exp(-y - Math.exp(-y))) / l.depth;
          for (let j = 0; j < 3; j++) out[j]! += l.rgb[j]! * e;
        }
      }
    }
  return out;
}
