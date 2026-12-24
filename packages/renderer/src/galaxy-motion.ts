// Dwarf galaxies orbiting and coming apart as time plays (GE3b; Alex, 23 Dec 2026: "we see then orbit and break up
// slowly"). One read of the kernel (`galaxy_motion`) gives every satellite's path and, for every strand of stars it
// lost, the orbit those stars keep, so any moment is placed here with no further ask: forwards, backwards or held.
//
// A star is one strand and one offset along it for as long as the strand can be told apart, so it is followed, never
// dealt again: the picture moves as the stars do. This only reads the kernel's tables; no law is worked out here. Where
// a star lies across its strand is keyed, as in the still picture (strewn.ts; fudge GE3b-strewn-stars).
import { constant, type GalaxyLightPart, type GalaxyMotion, type MotionStrand } from "../../ui-contract/src/index.ts";
import { partIn, seedOf, telescopeColour, type GalaxyBand } from "./galaxy-light.ts";
import { DWARF_LIGHTS, dwarfLights, FLAT, keyed01, STREWN } from "./strewn.ts";

export const MOTION = {
  /** Lights for all strands at the moment that has the most, and the fewest for one strand. */
  most: 14000,
  fewest: 24,
  /** Moments tried to find the fullest one. */
  tried: 48,
  /** A satellite's stars or a strand's under this, M☉, are not asked for: fewer than a faint star cluster holds. */
  over_msun: 1e4,
} as const;

const KPC_M = () => 1e3 * constant("pc");

/** Place and speed rows, read between (a cubic through both ends' places and speeds). */
function between(a: readonly number[], b: readonly number[], h: number, u: number, out: Float64Array): void {
  const u2 = u * u;
  const u3 = u2 * u;
  const [p, m, q, n] = [2 * u3 - 3 * u2 + 1, (u3 - 2 * u2 + u) * h, 3 * u2 - 2 * u3, (u3 - u2) * h];
  for (let j = 0; j < 3; j++) out[j] = p * a[j]! + m * a[j + 3]! + q * b[j]! + n * b[j + 3]!;
}

/** The first row whose date is after `t`, at least 1 and at most the last. */
function after(n: number, date: (i: number) => number, t: number): number {
  let lo = 1;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (date(mid) > t) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** Where a satellite is and the share of its stars it holds; null before it fell in and once it is gone. */
export function satelliteAt(s: GalaxyMotion["satellites"][number], t: number): { at: [number, number, number]; kept: number } | null {
  const p = s.path;
  if (p.length < 2 || t < p[0]![0]) return null;
  const end = p.at(-1)!;
  // The kernel's last step is a few million years before the present: one still there drifts on from it.
  if (t > end[0]) return s.fate === "survives" ? { at: [0, 1, 2].map((j) => end[1][j]! + end[1][j + 3]! * (t - end[0])) as [number, number, number], kept: end[2] } : null;
  const i = after(p.length, (k) => p[k]![0], t);
  const [a, b] = [p[i - 1]!, p[i]!];
  const h = b[0] - a[0];
  const u = h > 0 ? (t - a[0]) / h : 0;
  const x = new Float64Array(3);
  between(a[1], b[1], h, u, x);
  return { at: [x[0]!, x[1]!, x[2]!], kept: a[2] + (b[2] - a[2]) * u };
}

/** Stars on a strand, its spread across over its distance out, and its depth over that spread, at a moment. */
export function strandThen(s: MotionStrand, t: number): [number, number, number] {
  const r = s.then;
  if (r.length < 2 || t <= r[0]![0]) return [0, 0, 1];
  const i = after(r.length, (k) => r[k]![0], t);
  const [a, b] = [r[i - 1]!, r[i]!];
  const u = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0] || 1)));
  return [0, 1, 2].map((k) => a[1][k]! + (b[1][k]! - a[1][k]!) * u) as [number, number, number];
}

/** Where the star `lam` times as far out as its batch is at `t` (its middle: no straying). */
export function starAt(s: MotionStrand, lam: number, t: number, out: Float64Array): void {
  const since = t - s.leaves_s;
  if (since < 0) {
    // Not yet let go: still beside the satellite.
    const b = s.before;
    if (!b.length) return void out.fill(0);
    const i = b.length > 1 ? after(b.length, (k) => b[k]![0], t) : 0;
    const [p, q] = [b[Math.max(0, i - 1)]!, b[i]!];
    const u = q[0] > p[0] ? Math.min(1, Math.max(0, (t - p[0]) / (q[0] - p[0]))) : 0;
    for (let j = 0; j < 3; j++) out[j] = lam * (p[1][j]! + (q[1][j]! - p[1][j]!) * u);
    return;
  }
  const own = since / lam;
  const laps = Math.floor(own / s.period_s);
  const step = s.period_s / (s.lap.length - 1);
  const into = (own - laps * s.period_s) / step;
  const i = Math.min(s.lap.length - 2, Math.floor(into));
  between(s.lap[i]!, s.lap[i + 1]!, step, into - i, out);
  const [x, y, z] = [out[0]!, out[1]!, out[2]!];
  const [a, b, c] = s.axis;
  const co = lam * Math.cos(laps * s.turn);
  const si = lam * Math.sin(laps * s.turn);
  out[0] = co * x + si * (b * z - c * y);
  out[1] = co * y + si * (c * x - a * z);
  out[2] = co * z + si * (a * y - b * x);
}

/** A row of `stars_by` read at a share of the strand's stars: the offset's scale, straight in its logarithm. */
function scaleAt(s: MotionStrand, share: number): number {
  const r = s.stars_by;
  const i = after(r.length, (k) => r[k]![2], share);
  const [a, b] = [r[i - 1]!, r[i]!];
  const u = b[2] > a[2] ? Math.min(1, Math.max(0, (share - a[2]) / (b[2] - a[2]))) : 0;
  return a[1] * (b[1] / a[1]) ** u;
}

/** A cloud whose lights move: rewritten in place by `to`, drawn as a live light cloud (gpu-light-cloud.ts). */
export interface MovingLights {
  at: Float32Array;
  sigma: Float32Array;
  rgb: Float32Array;
  lum: Float64Array;
  /** How many of them show at the moment last gone to. */
  count: number;
  stamp: number;
}

const cloud = (n: number): MovingLights => ({ at: new Float32Array(3 * n), sigma: new Float32Array(n), rgb: new Float32Array(3 * n), lum: new Float64Array(n), count: 0, stamp: 0 });

export interface MovingGalaxy {
  dwarfs: MovingLights;
  streams: MovingLights;
  /** Put every light where it is at `t` (whole seconds from the origin). */
  to(t: number): void;
}

/** Light per solar mass of stars, and its colour, for each satellite: its own where the galaxy's light tells it, the
 * middle one's for a satellite long gone. */
function lightOf(m: GalaxyMotion, parts: readonly GalaxyLightPart[], band: GalaxyBand, telescope: boolean) {
  const tint = telescope && band === "visible" ? telescopeColour : (c: [number, number, number]) => c;
  const own = new Map<string, { per: number; rgb: [number, number, number] }>();
  const brought = new Map(m.satellites.map((s) => [s.address, s.stars_msun]));
  for (const p of parts) {
    if (p.part === "remains") {
      const { out, rgb } = partIn(p.per_msun, band);
      own.set(p.from, { per: out, rgb: tint(rgb) });
    } else if (p.part === "satellite" && !own.has(p.address)) {
      const { out, rgb } = partIn(p.light, band);
      const stars = (brought.get(p.address) ?? 0) * p.stars_kept;
      if (stars > 0) own.set(p.address, { per: out / stars, rgb: tint(rgb) });
    }
  }
  const all = [...own.values()].sort((a, b) => a.per - b.per);
  const mid = all[all.length >> 1] ?? { per: 0, rgb: [1, 1, 1] as [number, number, number] };
  return (from: string) => own.get(from) ?? mid;
}

/** A galaxy's dwarfs and torn stars as lights that move. `parts` is its light at any date (their colours; `telescope`, through its filters). */
export function movingGalaxy(m: GalaxyMotion, parts: readonly GalaxyLightPart[], band: GalaxyBand = "visible", telescope = false, most: number = MOTION.most): MovingGalaxy {
  const light = lightOf(m, parts, band, telescope);
  const strands = m.strands.map((s) => {
    const l = light(s.from);
    return { s, ...l, root: Math.sqrt(Math.max(0, l.per * Math.max(...s.then.map((r) => r[1][0])))), seed: seedOf(`${s.from}/${s.strand}`) };
  });
  // The fullest moment has `most`: each strand's own number is fixed for all time, so none is ever dealt again.
  const dates = strands.flatMap(({ s }) => [s.then[0]![0], s.then.at(-1)![0]]);
  const [first, last] = [Math.min(...dates), Math.max(...dates)];
  let fullest = 0;
  for (let k = 0; k <= MOTION.tried; k++) {
    const t = first + ((last - first) * k) / MOTION.tried;
    fullest = Math.max(fullest, strands.reduce((a, x) => a + (strandThen(x.s, t)[0] > 0 ? x.root : 0), 0));
  }
  const stars = strands.map(({ s, root, seed, per, rgb }) => {
    const n = root > 0 && fullest > 0 ? Math.max(MOTION.fewest, Math.round((most * root) / fullest)) : 0;
    const lam = new Float64Array(n);
    const share = new Float64Array(n);
    /** Which way across, how far across and how deep, in the strand's own spreads. */
    const turn = new Float64Array(n);
    const off = new Float64Array(n);
    const deep = new Float64Array(n);
    const washes = Math.max(1, Math.round(n / STREWN.wash_every));
    let sum = 0;
    for (let q = 0; q < n; q++) {
      const wash = q < washes;
      const of = wash ? washes : n - washes;
      const g = (a: number) => Math.sqrt(-2 * Math.log(1 - 0.999 * keyed01(seed, q, a)));
      lam[q] = scaleAt(s, ((wash ? q : q - washes) + keyed01(seed, q, 6)) / of);
      turn[q] = 2 * Math.PI * keyed01(seed, q, 1);
      off[q] = g(0);
      deep[q] = g(2) * Math.cos(2 * Math.PI * keyed01(seed, q, 3));
      const w = wash ? 0 : 1 / (1 - (1 - 1 / STREWN.range) * keyed01(seed, q, 4));
      share[q] = wash ? (n > washes ? 1 - STREWN.grains : 1) / washes : w;
      sum += w;
    }
    for (let q = washes; q < n; q++) share[q]! *= STREWN.grains / sum;
    return { s, n, washes, lam, share, turn, off, deep, per, rgb };
  });
  const own = m.satellites.map((s) => dwarfLights(seedOf(s.address)));
  const dwarfs = cloud(DWARF_LIGHTS * m.satellites.length);
  const streams = cloud(stars.reduce((a, x) => a + x.n, 0));
  const kpc = KPC_M();
  /** One light: its whole light over a round Gaussian of its width (galaxy-light.ts). */
  const put = (c: MovingLights, x: number, y: number, z: number, size: number, out: number, rgb: readonly number[]) => {
    const i = c.count++;
    c.at[3 * i] = x;
    c.at[3 * i + 1] = y;
    c.at[3 * i + 2] = z;
    c.sigma[i] = size;
    c.lum[i] = out;
    const b = out / (8 * Math.PI * Math.PI * (size * kpc) ** 2);
    c.rgb[3 * i] = rgb[0]! * b;
    c.rgb[3 * i + 1] = rgb[1]! * b;
    c.rgb[3 * i + 2] = rgb[2]! * b;
  };
  const p = new Float64Array(3);
  return {
    dwarfs,
    streams,
    to(t) {
      dwarfs.count = 0;
      for (const [k, s] of m.satellites.entries()) {
        const here = satelliteAt(s, t);
        if (!here) continue;
        const { per, rgb } = light(s.address);
        const out = per * s.stars_msun * here.kept;
        if (!(out > 0)) continue;
        const h = Math.max(0.02, s.half_kpc);
        const [x, y, z] = here.at;
        // Round here: a moving light has no shape of its own, so it takes the still one's middle width.
        for (const l of own[k]!) put(dwarfs, x + l.at[0] * h, y + l.at[1] * h, z + l.at[2] * h, l.size * h * (l.grain ? 1 : Math.cbrt(FLAT)), l.share * out, rgb);
      }
      dwarfs.stamp++;
      streams.count = 0;
      for (const { s, n, washes, lam, share, turn, off, deep, per, rgb } of stars) {
        const [on, wide, thick] = strandThen(s, t);
        if (!(on > 0)) continue;
        for (let q = 0; q < n; q++) {
          starAt(s, lam[q]!, t, p);
          const r = Math.hypot(p[0]!, p[1]!, p[2]!) || 1e-9;
          const side = Math.max(m.least_kpc, wide * r);
          const down = Math.max(m.least_kpc, side * thick);
          const least = Math.min(side, down);
          const size = q < washes ? STREWN.wash * least : Math.min(STREWN.grain_most, STREWN.grain * least);
          // What a light's own size already spreads is taken off its straying (strewn.ts).
          const v = Math.sqrt(Math.max(0, side * side - size * size)) * off[q]!;
          const w = Math.sqrt(Math.max(0, down * down - size * size)) * deep[q]!;
          const [ux, uy, uz] = [p[0]! / r, p[1]! / r, p[2]! / r];
          // Two ways across: the orbit's axis, which never comes level with the star, and the way square to both.
          const [ax, ay, az] = s.axis;
          const along = ax * ux + ay * uy + az * uz;
          let [e, f, g] = [ax - along * ux, ay - along * uy, az - along * uz];
          const l = Math.hypot(e, f, g) || 1;
          (e /= l), (f /= l), (g /= l);
          const [h, i, j] = [uy * g - uz * f, uz * e - ux * g, ux * f - uy * e];
          const [ct, st] = [Math.cos(turn[q]!), Math.sin(turn[q]!)];
          // Round the host by the angle that way covers, so a turning edge is a curved shell.
          const far = Math.max(0, r + w);
          const [ca, sa] = [far * Math.cos(v / r), far * Math.sin(v / r)];
          put(streams, ca * ux + sa * (ct * e + st * h), ca * uy + sa * (ct * f + st * i), ca * uz + sa * (ct * g + st * j), size, per * on * share[q]!, rgb);
        }
      }
      streams.stamp++;
    },
  };
}
