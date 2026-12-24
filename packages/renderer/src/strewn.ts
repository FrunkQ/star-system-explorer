// The stars a torn satellite lost, strewn along their strands (GE3b; Alex, 23 Dec 2026, with a painting of a disc and
// thin speckled streams passing over it). The kernel gives each strand as beads: soft lumps in order, each stretched
// towards the next (sse-cosmos remains.rs). Drawn as they stand, a wide bead is a flat slab and a run of them has teeth
// along its edge. Here the strand's own curve is followed between the beads, and stars are laid across it: sideways
// round the host at the distance they were, since that is the way a star on such an orbit strays, so a turning edge is
// a curved shell; and a little in and out, as deep as the kernel says. All the light the beads hold is kept.
//
// Where in its bead a star lies, and how many show as single grains, is a stand-in (fudge GE3b-strewn-stars): the kernel
// gives densities, never particles.

/** One soft light of a strand: its place and covariance (xx, yy, zz, xy, xz, yz), kpc and kpc², and its stars, M☉. */
export interface Strewn {
  at: [number, number, number];
  c: [number, number, number, number, number, number];
  stars: number;
}

export const STREWN = {
  /** Lights for all a galaxy's streams and shells together, and the fewest for one satellite's. */
  most: 16000,
  fewest: 60,
  /** The share of the light in grains (clumps and bright giants), and the rest as a smooth wash under them. */
  grains: 0.4,
  /** Widths over the strand's own at that place: a grain's, and the wash's. */
  grain: 0.02,
  /** No grain is wider than this, kpc. */
  grain_most: 0.05,
  wash: 0.6,
  /** One light in this many is wash (wide, so few are needed). */
  wash_every: 4,
  /** Grains run from bright to faint as 1/L^`fall`, over this range of brightness. */
  range: 30,
} as const;

/** 0 to 1, keyed: the same star always lies in the same place. */
export function keyed01(seed: number, i: number, j: number): number {
  let v = Math.imul(seed ^ 0x9e3779b9, 374761393) ^ Math.imul(i + 1, 668265263) ^ Math.imul(j + 1, 2246822519);
  v = Math.imul(v ^ (v >>> 13), 1274126177);
  v = Math.imul(v ^ (v >>> 15), 2654435761);
  return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
}

type V3 = [number, number, number];
interface Bead {
  at: V3;
  /** The way along the strand, over this bead. */
  d: V3;
  side: number;
  deep: number;
  stars: number;
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The strands of one satellite's remains, read back from its rows (`[x, y, z, cxx, cyy, czz, cxy, cxz, cyz, stars,
 * strand, along]`): how wide each bead is across, and how deep towards the host, without its stretch to the next. */
export function strandsOf(rows: readonly (readonly number[])[]): Bead[][] {
  const by = new Map<number, (readonly number[])[]>();
  for (const b of rows) if ((b[9] ?? 0) > 0 && (b[10] ?? -1) >= 0) by.set(b[10]!, [...(by.get(b[10]!) ?? []), b]);
  return [...by.values()].map((list) =>
    list.map((b, i) => {
      const p = list[Math.max(0, i - 1)]!;
      const n = list[Math.min(list.length - 1, i + 1)]!;
      const steps = Math.min(list.length - 1, i + 1) - Math.max(0, i - 1) || 1;
      const d: V3 = [(n[0]! - p[0]!) / steps, (n[1]! - p[1]!) / steps, (n[2]! - p[2]!) / steps];
      const at: V3 = [b[0]!, b[1]!, b[2]!];
      const r = unit(at);
      const all = b[3]! + b[4]! + b[5]!;
      const deep2 = b[3]! * r[0] ** 2 + b[4]! * r[1] ** 2 + b[5]! * r[2] ** 2 + 2 * (b[6]! * r[0] * r[1] + b[7]! * r[0] * r[2] + b[8]! * r[1] * r[2]);
      // The kernel stretches a bead by a quarter of the way to the next, squared (remains.rs STRETCH).
      const along = 0.25 * dot(d, r) ** 2;
      const deep = Math.max(1e-6, deep2 - along);
      const side = Math.max(1e-6, (all - 0.25 * dot(d, d) - deep) / 2);
      return { at, d, side: Math.sqrt(side), deep: Math.sqrt(deep), stars: b[9]! };
    }),
  );
}

/** A place on the strand, `u` (−0.5 to 0.5) of the way through bead `i`: the smooth curve through the beads' middles. */
function onCurve(s: readonly Bead[], i: number, u: number): V3 {
  const at = (k: number): V3 => {
    if (k < 0) return [0, 1, 2].map((a) => 2 * s[0]!.at[a]! - (s[1] ?? s[0]!).at[a]!) as V3;
    if (k >= s.length) return [0, 1, 2].map((a) => 2 * s.at(-1)!.at[a]! - (s.at(-2) ?? s[0]!).at[a]!) as V3;
    return s[k]!.at;
  };
  const k = u < 0 ? i - 1 : i;
  const t = u < 0 ? u + 1 : u;
  const [a, b, c, d] = [at(k - 1), at(k), at(k + 1), at(k + 2)];
  return [0, 1, 2].map((x) => 0.5 * (2 * b[x]! + (c[x]! - a[x]!) * t + (2 * a[x]! - 5 * b[x]! + 4 * c[x]! - d[x]!) * t * t + (3 * b[x]! - a[x]! - 3 * c[x]! + d[x]!) * t * t * t)) as V3;
}

/** `v` across and `w` deeper from a place, round the host: the distance changes by `w` only. */
function strayed(p: V3, way: V3, v: number, w: number): V3 {
  const r = Math.hypot(...p);
  if (!(r > 1e-9)) return [p[0] + v, p[1], p[2] + w];
  const up = unit(p);
  // Turned about the host by the angle the sideways way covers, so a wide one goes round and never off.
  const flat = unit([way[0] - up[0] * dot(way, up), way[1] - up[1] * dot(way, up), way[2] - up[2] * dot(way, up)]);
  const a = v / r;
  const far = Math.max(0, r + w);
  return [0, 1, 2].map((x) => far * (Math.cos(a) * up[x]! + Math.sin(a) * flat[x]!)) as V3;
}

/** `most` lights shared among several satellites by the square root of each one's light, so a faint stream still has
 * enough to read as one; `fewest` for any that shines at all. */
export function shareLights(lights: readonly number[], most: number = STREWN.most, fewest: number = STREWN.fewest): number[] {
  const roots = lights.map((l) => Math.sqrt(Math.max(0, l)));
  const all = roots.reduce((a, r) => a + r, 0);
  return roots.map((r) => (r > 0 ? Math.max(fewest, Math.round((most * r) / all)) : 0));
}

/** One satellite's stream or shells as `n` lights; `grains`, the share of the light in single grains (1: no wash, for a
 * chart that marks stars as dots). */
export function strew(rows: readonly (readonly number[])[], n: number, seed: number, grains: number = STREWN.grains): Strewn[] {
  const strands = strandsOf(rows);
  const beads = strands.flatMap((s, k) => s.map((b, i) => ({ s, k, i, b })));
  const all = beads.reduce((a, x) => a + x.b.stars, 0);
  if (!(all > 0)) return [];
  const out: Strewn[] = [];
  const washes = grains < 1 ? Math.round(n / STREWN.wash_every) : 0;
  const kinds = [
    { n: Math.max(1, washes), share: 1 - grains, size: STREWN.wash, most: Infinity, range: 1, key: 1 },
    { n: Math.max(1, n - washes), share: grains, size: STREWN.grain, most: STREWN.grain_most, range: STREWN.range, key: 2 },
  ];
  for (const kind of kinds) {
    if (!(kind.share > 0)) continue;
    // Evenly through the stars in order, so no stretch of a strand is left out or doubled by chance.
    const weights: number[] = [];
    const first = out.length;
    let j = 0;
    let passed = 0;
    for (let q = 0; q < kind.n; q++) {
      const want = (all * (q + 0.5)) / kind.n;
      while (j < beads.length - 1 && passed + beads[j]!.b.stars < want) passed += beads[j++]!.b.stars;
      const { s, i, b } = beads[j]!;
      const u = Math.min(1, Math.max(0, (want - passed) / b.stars)) - 0.5;
      const g = (a: number) => Math.sqrt(-2 * Math.log(1 - 0.999 * keyed01(seed, q, 10 * kind.key + a)));
      const turn = 2 * Math.PI * keyed01(seed, q, 10 * kind.key + 1);
      const p = onCurve(s, i, u);
      const next = s[Math.min(s.length - 1, Math.max(0, i + (u < 0 ? -1 : 1)))]!;
      const f = Math.abs(u);
      const side = b.side + (next.side - b.side) * f;
      const deep = b.deep + (next.deep - b.deep) * f;
      // What a light's own size already spreads is taken off its straying, so the strand keeps its width.
      const size = Math.min(kind.most, kind.size * Math.min(side, deep));
      const left = (w: number) => Math.sqrt(Math.max(0, w * w - size * size));
      const up = unit(p);
      const a1 = unit(Math.abs(up[2]) < 0.9 ? cross(up, [0, 0, 1]) : cross(up, [1, 0, 0]));
      const a2 = cross(up, a1);
      const at = strayed(p, [0, 1, 2].map((x) => Math.cos(turn) * a1[x]! + Math.sin(turn) * a2[x]!) as V3, left(side) * g(0), left(deep) * g(2) * Math.cos(2 * Math.PI * keyed01(seed, q, 10 * kind.key + 3)));
      out.push({ at, c: [size * size, size * size, size * size, 0, 0, 0], stars: 0 });
      weights.push(kind.range > 1 ? 1 / (1 - (1 - 1 / kind.range) * keyed01(seed, q, 10 * kind.key + 4)) : 1);
    }
    const sum = weights.reduce((a, w) => a + w, 0);
    for (const [k, w] of weights.entries()) out[first + k]!.stars = (all * kind.share * w) / sum;
  }
  return out;
}

/** A dwarf galaxy's smooth light as round Gaussians: each one's width in half-light radii, and its share. Together they
 * follow the exponential profile dwarfs have (exp(-1.678 r), half the light inside 1) to about 8 per cent out to four of
 * them: our own fit. Two were not enough: exposed long, they showed as two rings. */
const DWARF = [[0.15, 0.01], [0.35, 0.13], [0.7, 0.325], [1.2, 0.535]] as const;
/** How many of its stars show as grains, the share of its light in them, and their width in half-light radii: our own
 * choice, fainter against the whole than a stream's, whose stars stand on nothing. */
const DWARF_GRAINS = 240;
const DWARF_IN_GRAINS = 0.15;
const DWARF_GRAIN: number = 0.03;
/** How flat a dwarf is: its height over its width. */
export const FLAT = 0.7;
/** The lights of one dwarf, always as many (multi-exposure.ts `wholeDwarfs` adds them up again). */
export const DWARF_LIGHTS = DWARF.length + DWARF_GRAINS;

/** A whole dwarf's lights: places and widths in half-light radii, shares of its light that come to 1. The smooth ones
 * first, then its grains, keyed, strewn as the smooth light lies and with the streams' own spread of brightness. */
export function dwarfLights(seed: number): { at: [number, number, number]; size: number; share: number; grain: boolean }[] {
  const out = DWARF.map(([size, share]) => ({ at: [0, 0, 0] as [number, number, number], size: size as number, share: (1 - DWARF_IN_GRAINS) * share, grain: false }));
  const w = Array.from({ length: DWARF_GRAINS }, (_, q) => 1 / (1 - (1 - 1 / STREWN.range) * keyed01(seed, q, 4)));
  const sum = w.reduce((a, v) => a + v, 0);
  for (let q = 0; q < DWARF_GRAINS; q++) {
    let u = keyed01(seed, q, 0);
    const wide = (DWARF.find(([, share]) => (u -= share) < 0) ?? DWARF.at(-1)!)[0];
    const r = wide * Math.sqrt(-2 * Math.log(1 - 0.999 * keyed01(seed, q, 1)));
    const a = 2 * Math.PI * keyed01(seed, q, 2);
    const h = Math.sqrt(-2 * Math.log(1 - 0.999 * keyed01(seed, q, 3))) * Math.cos(2 * Math.PI * keyed01(seed, q, 5));
    out.push({ at: [r * Math.cos(a), r * Math.sin(a), FLAT * wide * h], size: DWARF_GRAIN, share: (DWARF_IN_GRAINS * w[q]!) / sum, grain: true });
  }
  return out;
}
