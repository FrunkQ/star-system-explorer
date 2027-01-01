// Dwarf galaxies orbiting and coming apart as time plays (GE3b; Alex, 23 Dec 2026: "we see then orbit and break up
// slowly"). One read of the kernel (`galaxy_motion`) gives every satellite's path and, for every strand of stars it
// lost, the orbit those stars keep, so any moment is placed here with no further ask: forwards, backwards or held.
//
// A star is one strand and one offset along it for as long as the strand can be told apart, so it is followed, never
// dealt again: the picture moves as the stars do. This only reads the kernel's tables; no law is worked out here. Where
// a star lies across its strand is keyed, as in the still picture (strewn.ts; fudge GE3b-strewn-stars).
import { constant, PRESENT_S, type GalaxyLight, type GalaxyLightPart, type GalaxyMotion, type GalaxyTails, type MotionStrand, type TailDisc, type TidalDwarf } from "../../ui-contract/src/index.ts";
import { companionDisc, companionMix, type CompanionDisc, partIn, seedOf, telescopeColour, type GalaxyBand, type GalaxyLightCloud } from "./galaxy-light.ts";
import { middleLight } from "./multi-exposure.ts";
import { companionTurn, DISC, discAxes, DWARF_LIGHTS, dwarfAxes, dwarfLights, FLAT, keyed01, keyedSpin, spread, STREWN } from "./strewn.ts";

export const MOTION = {
  /** Lights for all strands at the moment that has the most, and the fewest for one strand. */
  most: 14000,
  fewest: 24,
  /** Moments tried to find the fullest one. */
  tried: 48,
  /** Colours are taken from the read dates this far behind the moment shown, years: as far as the disc may fall behind it
   * as time plays (GalaxyChart `BEHIND`). */
  lit_behind_yr: 2e8,
  /** How long a companion that has merged takes to go over into the galaxy's own picture, years. */
  settles_yr: 6e7,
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
  /** Each one's covariance, kpc² (xx yy zz xy xz yz). */
  shape: Float32Array;
  lum: Float64Array;
  /** Dark clouds among them, and how many show. */
  dust: { at: Float32Array; sigma: Float32Array; shape: Float32Array; depth: Float32Array } | null;
  dark: number;
  /** What their places are told from, kpc. */
  centre: [number, number, number];
  /** How many of them show at the moment last gone to. */
  count: number;
  stamp: number;
}

const cloud = (n: number, dark = 0): MovingLights => ({
  at: new Float32Array(3 * n), sigma: new Float32Array(n), rgb: new Float32Array(3 * n), shape: new Float32Array(6 * n), lum: new Float64Array(n),
  dust: dark ? { at: new Float32Array(3 * dark), sigma: new Float32Array(dark), shape: new Float32Array(6 * dark), depth: new Float32Array(3 * dark) } : null,
  dark: 0, centre: [0, 0, 0], count: 0, stamp: 0,
});

export interface HostTakes {
  rings_kpc: readonly number[];
  /** Each ring's share, and each of its cells' (`leaving`). */
  share: readonly number[];
  cells: readonly number[];
  spokes: number;
  /** How much of each ring's old stars the sheet has a claim on at the moment last gone to: the kernel gives the sheet the
   * stars there were as it left, and a disc goes on making more. */
  holds: number[];
  /** Where each ring's first cell's middle was, radians in the picture's own turning frame, and the way they are counted. */
  first: readonly number[];
  way: 1 | -1;
  from_s: number;
  to_s: number;
  /** Of the young stars there as the sheet left, how many still count as young: they went with it. */
  young: number;
  /** How much is gone from the places its stars left. The gaps are drawn out and filled as the disc goes round, so over
   * one turn this gives way to an even thinning (`thinned`). */
  now: number;
}

/** The share of each cell of a host's disc that leaves it, ring by ring: the kernel's yes or no for each cell, eased into
 * its neighbours, or the disc would part along a flight of steps. */
function leaving(d: TailDisc): number[] {
  const rings = d.each_msun.length;
  const at = (ring: number, k: number) => d.thrown[Math.max(0, Math.min(rings - 1, ring)) * d.spokes + ((k + d.spokes) % d.spokes)]!;
  const ease = [1 / 4, 1 / 2, 1 / 4];
  return d.thrown.map((_, i) => {
    const [ring, k] = [Math.floor(i / d.spokes), i % d.spokes];
    return ease.reduce((sum, a, p) => sum + ease.reduce((s, b, q) => s + a * b * at(ring + p - 1, k + q - 1), 0), 0);
  });
}

/** A value `r` kpc out from each ring's own: smooth from ring to ring's middle, or its edges would show as hoops. Past
 * its last ring as much as there; inside its first none. */
function acrossRings(rings: readonly number[], n: number, r: number, of: (ring: number) => number): number {
  if (!n) return 0;
  const mid = (i: number) => (i < 0 ? 1.5 * rings[0]! - 0.5 * rings[1]! : (rings[i]! + rings[i + 1]!) / 2);
  if (r >= mid(n - 1)) return of(n - 1);
  let i = 0;
  while (mid(i) < r) i++;
  const [ra, a] = [mid(i - 1), i ? of(i - 1) : 0];
  return a + (of(i) - a) * Math.max(0, (r - ra) / (mid(i) - ra));
}

/** The share a sheet takes of the light at a place in the picture's turning frame: all of it where its cells left. */
export function takenFrom(x: HostTakes, at_x: number, at_y: number): number {
  const phi = Math.atan2(at_y, at_x);
  return acrossRings(x.rings_kpc, x.share.length, Math.hypot(at_x, at_y), (ring) => {
    const k = ((((x.way * (phi - x.first[ring]!)) / (2 * Math.PI)) % 1) + 1) * x.spokes;
    const u = k - Math.floor(k);
    const cell = (q: number) => x.cells[ring * x.spokes + (q % x.spokes)]!;
    return x.holds[ring]! * (cell(Math.floor(k)) * (1 - u) + cell(Math.floor(k) + 1) * u);
  });
}

/** How far the disc's pattern has turned at `t` from where it is today, radians: the kernel's rows (`turns`). */
export function turnedAt(m: Pick<GalaxyMotion, "turns">, t: number): number {
  const r = m.turns;
  if (!r?.length) return 0;
  const end = r.at(-1)!;
  if (r.length < 2 || t >= end[0]) return end[1] + end[2] * (t - end[0]);
  if (t <= r[0]![0]) return r[0]![1] + r[0]![2] * (t - r[0]![0]);
  const i = after(r.length, (k) => r[k]![0], t);
  const [a, b] = [r[i - 1]!, r[i]!];
  const x = t - a[0];
  return a[1] + a[2] * x + ((b[2] - a[2]) * x * x) / (2 * (b[0] - a[0]));
}

export interface MovingGalaxy {
  dwarfs: MovingLights;
  streams: MovingLights;
  /** What a galaxy pulled apart still holds together, and companions heavy enough to be discs: as bright as the host, so it is shown as the host is. */
  pulled: MovingLights;
  /** The share of the host's own light that is still its own at the moment last gone to: the rest is in the galaxies it
   * took in. */
  host: number;
  /** The share of its disc's old stars gone from all over it: those in its tails, once the gaps they left (`takes`) have
   * closed. */
  thinned: number;
  /** What each sheet of the host's disc takes off the host's picture: the share of its light between each two rings
   * (kpc, edges) and from which places, when, and how much of that is gone at the moment last gone to. */
  takes: HostTakes[];
  /** Put every light where it is at `t` (whole seconds from the origin). */
  to(t: number): void;
  /** Tails are told apart from the galaxies they come from, among the streams, to be exposed longer; else all are `pulled`,
   * with the dust among them. */
  apart: boolean;
  /** The mean brightness of the brightest heavy companion's inner half, cd/m², its pulled-out stars and all; 0 with none. */
  heavy_cd: number;
  /** Its light read at one more date: from then on every colour and brightness goes from one read date's to the next's. */
  relight(lit: LitAt): void;
}

/** The tails and bridges to draw with them (GH6), and the host's stars, M☉, at any moment, whose light its own tails take a
 * share of. */
export interface MovingTails {
  read: GalaxyTails;
  host_msun(t: number): number;
}

/** A galaxy's light as read at a date (whole seconds from the origin), with the host's own stars then. */
export interface LitAt {
  at_s: number;
  parts: readonly GalaxyLightPart[];
  /** The host's stars, M☉. */
  lit_msun: number;
  /** The host's new stars, M☉ a year, at that date: how bright the young stars of a tail's dwarf are is read from its own. */
  lit_sfr?: number;
  /** The host's gas, M☉, and its dust's depths: a companion's gas is as dusty. */
  lit_gas_msun?: number;
  dust?: GalaxyLight["dust"];
  /** The host's picture at that date, as laid (galaxy-light.ts, in its own turning frame): what its tails are made of. */
  disc?: Pick<GalaxyLightCloud, "at" | "sigma" | "shape" | "lum" | "old" | "kind" | "small" | "rgb"> & { dust?: Laid["dust"] };
}

export const TAILS = {
  /** Tails with fewer stars than this, M☉, are not asked for: too faint to see beside a galaxy's own light. */
  over_msun: 1e7,
  /** Grains for each disc pulled apart, and the most lights and dark clouds of a host's picture that one of its sheets
   * carries. */
  grains: 5000,
  most: 14000,
  dark: 4000,
  /** The share of the light in those: less than a stream's, since these are a whole galaxy's stars and stand thicker. */
  in_grains: 0.15,
  /** The grain comes as a cell is pulled out to this many times as long as it was: a disc not yet pulled is as smooth as
   * the picture it is taken from. */
  grain_at: 2,
  /** How far its stars stray from its sheet by their own random speeds, at most, in the disc's depths. */
  strays: 2,
  /** A sheet comes in and gives way to the rest over this share of its time: the kernel starts and ends it at once. */
  fade: 0.08,
  /** A light is drawn out with its cell, but to no more than this many times as long, this many kpc, or this share of how
   * far it is from its galaxy's middle: it is straight, and its cell bends. */
  longest: 4,
  widest: 2.5,
  bends: 0.35,
} as const;

/** Of the stars that were young as a sheet left, born evenly over their youth, the share still young at `t`. */
const stillYoung = (d: TailDisc, t: number) => Math.max(0, 1 - Math.max(0, t - d.from_s) / (TIDAL.young_yr * YEAR()));

/** Dwarfs that form in the tails (fudge GE3b-tidal-dwarfs). */
export const TIDAL = {
  /** Half its light lies inside this share of how far its gas reaches. */
  half: 0.4,
  /** It gathers out of its tail, and thins out when it is pulled apart, over this long, years. */
  gathers_yr: 5e7,
  /** Stars younger than this are the young light of the host's rings, years (the kernel's `YOUNG_GYR`). */
  young_yr: 1e8,
} as const;

const YEAR = () => constant("yr_julian");
const WHITE = [1, 1, 1];
/** Keyed strayings, one Gaussian each, dealt once. */
const OFFS = 8192;
let dealt: Float32Array | null = null;
const offs = (i: number): number => {
  dealt ??= Float32Array.from({ length: OFFS }, (_, q) => Math.sqrt(-2 * Math.log(1 - 0.999 * keyed01(91, q, 0))) * Math.cos(2 * Math.PI * keyed01(91, q, 1)));
  return dealt[i % OFFS]!;
};
/** How far a tail's dwarf has formed at `t`, 0 to 1: nothing before it forms or once it is pulled apart. */
export function tidalShown(w: TidalDwarf, t: number): number {
  const over = TIDAL.gathers_yr * YEAR();
  const u = Math.max(0, Math.min(1, (t - w.from_s) / over, w.torn ? (w.to_s - t) / over : 1));
  return u * u * (3 - 2 * u);
}

/** Where a tail's dwarf is at `t`: one still whole drifts on from its last row. */
export function tidalAt(w: TidalDwarf, t: number, out: Float64Array): void {
  const p = w.path;
  const end = p.at(-1)!;
  if (p.length < 2 || t >= end[0]) {
    for (let j = 0; j < 3; j++) out[j] = end[j + 1]! + end[j + 4]! * (t - end[0]);
    return;
  }
  const i = after(p.length, (k) => p[k]![0], t);
  const [a, b] = [p[i - 1]!, p[i]!];
  between(a.slice(1), b.slice(1), b[0] - a[0], Math.max(0, (t - a[0]) / (b[0] - a[0] || 1)), out);
}

/** The stars its gas has made by `t`, M☉: those past their youth, and the young, as M☉ a year. */
export function tidalStars(w: TidalDwarf, t: number): { grown: number; young_a_yr: number } {
  const young = TIDAL.young_yr * YEAR();
  const left = (s: number) => w.gas_msun * Math.exp(-Math.max(0, s) / w.uses_gas_s);
  const age = t - w.from_s;
  return { grown: w.gas_msun - left(age - young), young_a_yr: (left(age - young) - left(age)) / TIDAL.young_yr };
}

/** Whether a collision's tails, or a dwarf that formed in one, show at `t`. */
export const tailsShow = (read: GalaxyTails, t: number): boolean => read.meetings.some((g) => g.discs.some((d) => tailShown(d, t) > 0 || !!d.dwarfs?.some((w) => tidalShown(w, t) > 0)));

/** The moment a galaxy at rest at `t` is drawn as: `t` itself where a galaxy it meets is still about then, or a tail shows,
 * so it is the same picture as when time plays; else null, the chart's own light. */
export const restMoment = (read: GalaxyTails | null, t: number): number | null => (read && (read.meetings.some((g) => t < g.ends_s) || tailsShow(read, t)) ? t : null);

/** One that has merged, still going over into the galaxy it is now part of: sinking to its middle, and how much of it is
 * left to draw, 1 to 0. Null at any other time. */
export function settlingAt(s: GalaxyMotion["satellites"][number], t: number): { at: [number, number, number]; left: number } | null {
  const end = s.path.at(-1);
  const u = end ? (t - end[0]) / (MOTION.settles_yr * YEAR()) : -1;
  if (s.fate !== "merged" || !(u > 0 && u < 1)) return null;
  const left = 1 - u * u * (3 - 2 * u);
  return { at: [0, 1, 2].map((j) => end![1][j]! * left) as [number, number, number], left };
}

/** How far a sheet is drawn at `t`, 0 to 1: nothing outside its dates. One the kernel followed up to the present (to
 * within a tick of it) has not ended, so it does not go over. */
export function tailShown(d: TailDisc, t: number): number {
  const left = d.to_s + d.tick_s >= Number(PRESENT_S) ? Infinity : d.to_s - t;
  if (t <= d.from_s || left <= 0) return 0;
  const u = Math.min(1, Math.min(t - d.from_s, left) / (TAILS.fade * (d.to_s - d.from_s)));
  return u * u * (3 - 2 * u);
}

/** Where a corner of a sheet is at `t`. */
function cornerAt(d: TailDisc, corner: number, t: number, out: Float64Array): void {
  const p = d.paths[corner]!;
  const tick = (t - d.from_s) / d.tick_s;
  if (p.length < 2) return void out.set(p[0]!.slice(1, 4));
  const i = after(p.length, (k) => p[k]![0], tick);
  const [a, b] = [p[i - 1]!, p[i]!];
  const u = Math.min(1, Math.max(0, (tick - a[0]) / (b[0] - a[0] || 1)));
  between(a.slice(1), b.slice(1), (b[0] - a[0]) * d.tick_s, u, out);
}

/** An arriving galaxy's stars at `t`: in its body, the part of each strand still to draw, and what comes off the host. */
export function tailShares(d: TailDisc, t: number): [number, number, number] | null {
  const r = d.shares;
  if (!r?.length) return null;
  if (r.length < 2) return [r[0]![1], r[0]![2], r[0]![3]];
  const i = after(r.length, (k) => r[k]![0], t);
  const [a, b] = [r[i - 1]!, r[i]!];
  const u = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0] || 1)));
  return [1, 2, 3].map((k) => a[k]! + (b[k]! - a[k]!) * u) as [number, number, number];
}

/** Of the stars a satellite made, the share still shining (the rest has gone back to gas): what a chart's light shows
 * where it tells both one's body and its torn stars, else about this. */
const SHINES = 0.6;

/** The light of each satellite, for each solar mass of the stars still shining (as its torn ones are counted),
 * and its colour: its own where the galaxy's light tells it, the middle one's for a satellite long gone. And
 * `shines`: the share still shining of all it made, which its body and its sheets are counted in. */
function lightOf(m: GalaxyMotion, parts: readonly GalaxyLightPart[], band: GalaxyBand, telescope: boolean) {
  const tint = telescope && band === "visible" ? telescopeColour : (c: [number, number, number]) => c;
  const own = new Map<string, { per: number; rgb: [number, number, number] }>();
  const brought = new Map(m.satellites.map((s) => [s.address, s.stars_msun]));
  const body = (p: Extract<GalaxyLightPart, { part: "satellite" }>) => (brought.get(p.address) ?? 0) * p.stars_kept;
  const torn = new Map(parts.flatMap((p) => (p.part === "remains" ? [[p.from, p.per_msun.seen_w] as const] : [])));
  const both = parts.flatMap((p) => (p.part === "satellite" && body(p) > 0 && torn.get(p.address)! > 0 ? [p.light.seen_w / body(p) / torn.get(p.address)!] : [])).sort((a, b) => a - b);
  const shines = both[both.length >> 1] ?? SHINES;
  for (const p of parts) {
    if (p.part === "remains") {
      const { out, rgb } = partIn(p.per_msun, band);
      own.set(p.from, { per: out, rgb: tint(rgb) });
    } else if (p.part === "satellite" && !own.has(p.address)) {
      const { out, rgb } = partIn(p.light, band);
      const stars = body(p) * shines;
      if (stars > 0) own.set(p.address, { per: out / stars, rgb: tint(rgb) });
    }
  }
  const all = [...own.values()].sort((a, b) => a.per - b.per);
  return { own, shines, mid: all[all.length >> 1] ?? { per: 0, rgb: [1, 1, 1] as [number, number, number] } };
}

/** Of a companion's light: its young stars' share, the glow over it, and their colours and its old stars'. */
interface Mix {
  young: number;
  glow: number;
  rgb: [number[], number[], number[]];
}

type Light = { per: number; rgb: [number, number, number]; msun?: number };

/** A colour and brightness between two read dates: the brightness in stops, the colour by its light. */
function lightBetween(rows: readonly (readonly [number, Light])[], t: number): Light {
  if (t <= rows[0]![0] || rows.length === 1) return rows[0]![1];
  if (t >= rows.at(-1)![0]) return rows.at(-1)![1];
  const i = after(rows.length, (k) => rows[k]![0], t);
  const [[ta, a], [tb, b]] = [rows[i - 1]!, rows[i]!];
  const u = (t - ta) / (tb - ta || 1);
  return { per: a.per > 0 && b.per > 0 ? a.per * (b.per / a.per) ** u : a.per + (b.per - a.per) * u, msun: (a.msun ?? 0) + ((b.msun ?? 0) - (a.msun ?? 0)) * u, rgb: [0, 1, 2].map((j) => a.rgb[j]! + (b.rgb[j]! - a.rgb[j]!) * u) as [number, number, number] };
}

/** The light of a galaxy and of each it took in, at any moment, from the dates it was read at. */
function litGalaxy(m: GalaxyMotion, band: GalaxyBand, telescope: boolean) {
  const tint = telescope && band === "visible" ? telescopeColour : (c: [number, number, number]) => c;
  const mixes = new Map<string, (readonly [number, Mix])[]>();
  const reads: { t: number; parts: readonly GalaxyLightPart[]; shines: number; own: Map<string, Light>; mid: Light; host: Light; young: Light }[] = [];
  let kept = new Map<string, (readonly [number, Light])[]>();
  const rowsOf = (key: string, of: (r: (typeof reads)[number]) => Light | undefined) => {
    let rows = kept.get(key);
    if (!rows) kept.set(key, (rows = reads.flatMap((r) => ((x) => (x ? [[r.t, x] as const] : []))(of(r)))));
    return rows;
  };
  return {
    read(l: LitAt) {
      const row = { t: l.at_s, parts: l.parts, ...lightOf(m, l.parts, band, telescope), host: hostLight(l.parts, l.lit_msun, band, telescope), young: youngLight(l.parts, l.lit_sfr ?? 0, band, telescope) };
      const i = reads.findIndex((r) => r.t >= l.at_s);
      reads.splice(i < 0 ? reads.length : i, reads[i]?.t === l.at_s ? 1 : 0, row);
      kept = new Map();
      mixes.clear();
    },
    /** What a companion's light is made of, from the dates it was told whole. */
    mix(from: string, t: number): Mix {
      let rows = mixes.get(from);
      if (!rows)
        mixes.set(from, (rows = reads.flatMap((r) => {
          const p = r.parts.find((p) => p.part === "satellite" && p.address === from);
          if (p?.part !== "satellite") return [];
          const m = companionMix(p.light, r.parts, band);
          return [[r.t, { young: m.young, glow: m.glow, rgb: [tint(m.old_rgb(partIn(p.light, band).rgb)), tint(m.young_rgb), m.glow_rgb] }] as const];
        })));
      if (!rows.length) return { young: 0, glow: 0, rgb: [this.of(from, t).rgb, [1, 1, 1], [1, 1, 1]] };
      if (rows.length === 1 || t <= rows[0]![0]) return rows[0]![1];
      if (t >= rows.at(-1)![0]) return rows.at(-1)![1];
      const i = after(rows.length, (k) => rows![k]![0], t);
      const [[ta, a], [tb, b]] = [rows[i - 1]!, rows[i]!];
      const u = (t - ta) / (tb - ta || 1);
      const go = (x: number, y: number) => x + (y - x) * u;
      return { young: go(a.young, b.young), glow: go(a.glow, b.glow), rgb: a.rgb.map((c, k) => c.map((v, j) => go(v, b.rgb[k]![j]!))) as Mix["rgb"] };
    },
    /** One it took in: from the dates its own light was told, else the middle one's. */
    of(from: string, t: number): Light {
      const own = rowsOf(from, (r) => r.own.get(from));
      return lightBetween(own.length ? own : rowsOf("mid", (r) => r.mid), t);
    },
    /** The share still shining of the stars a satellite made (the same for all, and at every date). */
    shines: () => reads[0]!.shines,
    /** The light of the host's old stars between two distances. */
    ring: (a: number, b: number, t: number): Light => lightBetween(rowsOf(`${a}/${b}`, (r) => lightWithin(r.parts, a, b, band, telescope)), t),
    host: (t: number): Light => lightBetween(rowsOf("host", (r) => r.host), t),
    young: (t: number): Light => lightBetween(rowsOf("young", (r) => r.young), t),
  };
}

/** The host's own light per solar mass of its stars, and its colour, from its rings. */
function hostLight(parts: readonly GalaxyLightPart[], msun: number, band: GalaxyBand, telescope: boolean): { per: number; rgb: [number, number, number] } {
  let sum = 0;
  const rgb: [number, number, number] = [0, 0, 0];
  for (const p of parts) {
    if (p.part !== "ring") continue;
    for (const l of [p.old, p.young]) {
      const { out, rgb: c } = partIn(l, band);
      sum += out;
      for (let j = 0; j < 3; j++) rgb[j]! += out * c[j]!;
    }
  }
  if (!(sum > 0 && msun > 0)) return { per: 0, rgb: [1, 1, 1] };
  const mean = rgb.map((c) => c / sum) as [number, number, number];
  return { per: sum / msun, rgb: telescope && band === "visible" ? telescopeColour(mean) : mean };
}

/** The light of the host's old stars between two distances, kpc, and its colour. */
function lightWithin(parts: readonly GalaxyLightPart[], from: number, to: number, band: GalaxyBand, telescope: boolean): Light {
  const inside = parts.flatMap((p) => {
    if (p.part !== "ring") return [];
    const [a, b] = [Math.max(from, p.inner_kpc), Math.min(to, p.outer_kpc)];
    const share = b > a ? (b * b - a * a) / (p.outer_kpc ** 2 - p.inner_kpc ** 2) : 0;
    const of = (l: typeof p.old) => ({ ...l, seen_w: l.seen_w * share, bands: { ...l.bands, [band]: (l.bands[band] ?? 0) * share } });
    return share > 0 ? [{ ...p, share, old: of(p.old), young: { ...p.young, seen_w: 0, bands: { ...p.young.bands, [band]: 0 } } }] : [];
  });
  return { ...hostLight(inside, 1, band, telescope), msun: inside.reduce((a, p) => a + (p.old.stars_msun ?? 0) * p.share, 0) };
}

/** The host's young stars' light for each M☉ a year they are made at, and its colour. */
function youngLight(parts: readonly GalaxyLightPart[], sfr: number, band: GalaxyBand, telescope: boolean): { per: number; rgb: [number, number, number] } {
  return hostLight(parts.map((p) => (p.part === "ring" ? { ...p, old: { ...p.old, seen_w: 0, bands: { ...p.old.bands, [band]: 0 } } } : p)), sfr, band, telescope);
}

/** A disc's own lights and dark clouds as laid, in its own axes, about to be moved. */
interface Laid {
  at: Float32Array;
  sigma: Float32Array;
  shape: Float32Array;
  lum: Float64Array;
  hue: Float32Array | null;
  /** 0 old stars, 1 young ones, 2 lit gas. */
  kind: Uint8Array | null;
  small: Uint8Array | null;
  dust: { at: Float32Array; sigma: Float32Array; shape: Float32Array; depth: Float32Array } | null;
}

/** The laid lights with grains strewn among the old stars, each where the smooth light lies; which are grains, from where. */
function withGrains(x: Laid, seed: number, share: (i: number) => number): Laid & { smooth: number } {
  const n = x.lum.length;
  const sums = new Float64Array(n);
  let all = 0;
  for (let i = 0; i < n; i++) sums[i] = all += x.kind?.[i] ? 0 : x.lum[i]! * share(i);
  const g = all > 0 ? TAILS.grains : 0;
  const longer = <T extends Float32Array | Float64Array | Uint8Array>(a: T, each: number): T => {
    const b = new (a.constructor as new (n: number) => T)((n + g) * each);
    b.set(a);
    return b;
  };
  const out = { at: longer(x.at, 3), sigma: longer(x.sigma, 1), shape: longer(x.shape, 6), lum: longer(x.lum, 1), hue: x.hue && longer(x.hue, 3), kind: x.kind && longer(x.kind, 1), small: longer(x.small ?? new Uint8Array(n), 1), dust: x.dust, smooth: n };
  const w = Array.from({ length: g }, (_, q) => 1 / (1 - (1 - 1 / STREWN.range) * keyed01(seed, q, 41)));
  const sum = w.reduce((a, v) => a + v, 0);
  let i = 0;
  for (let q = 0; q < g; q++) {
    const want = (all * (q + keyed01(seed, q, 42))) / g;
    while (i < n - 1 && sums[i]! < want) i++;
    const c = x.shape.subarray(6 * i, 6 * i + 6);
    const a = Math.sqrt(-2 * Math.log(1 - 0.999 * keyed01(seed, q, 43)));
    const turn = 2 * Math.PI * keyed01(seed, q, 44);
    const [sx, k] = [Math.sqrt(c[0]!), c[3]! / Math.sqrt(c[0]!)];
    const j = n + q;
    out.at[3 * j] = x.at[3 * i]! + a * Math.cos(turn) * sx;
    out.at[3 * j + 1] = x.at[3 * i + 1]! + a * (Math.cos(turn) * k + Math.sin(turn) * Math.sqrt(Math.max(0, c[1]! - k * k)));
    out.at[3 * j + 2] = x.at[3 * i + 2]!;
    out.sigma[j] = STREWN.grain_most;
    out.shape.fill(STREWN.grain_most ** 2, 6 * j, 6 * j + 3);
    out.small[j] = 1;
    // Of the old stars' light as it goes with the sheet: the grain's own share of it.
    out.lum[j] = (all * w[q]!) / sum;
    out.hue?.fill(1, 3 * j, 3 * j + 3);
  }
  return out;
}

/** Where one light goes: its place, and the ways its two lengths across the disc and its height now run. */
interface Place {
  p: Float64Array;
  a: Float64Array;
  b: Float64Array;
  n: Float64Array;
}

/**
 * GH6: a disc a heavy companion pulled apart: the disc's own picture carried by the kernel's sheet. The stars between four
 * corners stay between them, so each light and dark cloud of the picture keeps its own place in its cell for as long as the
 * sheet lasts and is drawn out as its cell is: the arms go out into the tails, and nothing is changed for anything else as
 * it leaves. The arriving galaxy is all drawn from its sheet, from the sheet's first ring out; of the host, whose disc has
 * its own picture, only what was thrown out.
 */
function sheetOf(d: TailDisc, from: string, brought: number, axes: readonly (readonly number[])[], turned: number) {
  const seed = seedOf(`${from}/${d.of}/${d.from_s}`);
  const rings = d.each_msun.length;
  const host = d.of === "host";
  /** The share of a cell that left the host, the rest being its picture's still: past the last ring as in it, inside the
   * first none. */
  const leaves = host ? leaving(d) : [];
  const left = (ring: number, k: number): number => (!host ? 1 : ring < 0 ? 0 : leaves[Math.min(ring, rings - 1) * d.spokes + ((k + d.spokes) % d.spokes)]!);
  const all = Array.from({ length: d.paths.length }, () => new Float64Array(3));
  // Smooth through the corners, both ways (Catmull and Rom's cubic), so a sheet has no creases along its cells' edges; and
  // how fast each weight changes.
  const along = (u: number) => [((2 - u) * u - 1) * u, (3 * u - 5) * u * u + 2, ((4 - 3 * u) * u + 1) * u, (u - 1) * u * u].map((w) => w / 2);
  const slope = (u: number) => [(4 - 3 * u) * u - 1, (9 * u - 10) * u, (8 - 9 * u) * u + 1, (3 * u - 2) * u].map((w) => w / 2);
  /** A corner's place, straight on past the first ring and the last. */
  const corner = (ring: number, k: number, j: number): number => {
    const at = (r: number) => all[r * d.spokes + ((k + d.spokes) % d.spokes)]![j]!;
    return ring < 0 ? at(0) + ring * (at(1) - at(0)) : ring > rings ? at(rings) + (ring - rings) * (at(rings) - at(rings - 1)) : at(ring);
  };
  /** The share that leaves at a place in a cell: smooth from the middle of one cell to the next. */
  const edge = (ring: number, k: number, u: number, v: number): number => {
    const [i, x] = v < 0.5 ? [ring - 1, v + 0.5] : [ring, v - 0.5];
    const [q, y] = u < 0.5 ? [k - 1, u + 0.5] : [k, u - 0.5];
    return (1 - x) * ((1 - y) * left(i, q) + y * left(i, q + 1)) + x * ((1 - y) * left(i + 1, q) + y * left(i + 1, q + 1));
  };
  const parts = [0.125, 0.375, 0.625, 0.875];
  /** Of each cell's stars, the share the sheet draws. */
  const whole = Array.from({ length: rings * d.spokes }, (_, i) => (host ? parts.reduce((a, u) => a + parts.reduce((b, v) => b + edge(Math.floor(i / d.spokes), i % d.spokes, u, v), 0), 0) / 16 : 1));
  // Where the corners stood as the sheet begins, by angle in the disc's own axes, as its picture then lies.
  const put = (t: number) => all.forEach((at, k) => cornerAt(d, k, t, at));
  put(d.from_s);
  const middle = [0, 1, 2].map((j) => (host ? 0 : all.slice(0, d.spokes).reduce((a, p) => a + p[j]!, 0) / d.spokes));
  const angle = (ring: number, k: number) => {
    const p = all[ring * d.spokes + k]!;
    const on = (a: readonly number[]) => a.reduce((s, v, j) => s + v * (p[j]! - middle[j]!), 0);
    return Math.atan2(on(axes[1]!), on(axes[0]!));
  };
  const way = Math.sin(angle(0, 1) - angle(0, 0)) < 0 ? -1 : 1;
  const first = Array.from({ length: rings + 1 }, (_, ring) => angle(ring, 0) - turned);
  const longOf = (ring: number, k: number) => Math.max(...[[0, 1], [1, 0]].map(([a, b]) => Math.hypot(...[0, 1, 2].map((j) => corner(ring + 1, k + a!, j) - corner(ring, k + b!, j)))));
  const cellsOf = () => Array.from({ length: (rings + 2) * d.spokes }, (_, i) => longOf(Math.floor(i / d.spokes) - 1, i % d.spokes));
  const had = cellsOf();
  /** Where each of a disc's places lies in the sheet; `ring` -2: not in it. */
  const laidIn = (at: Float32Array, n: number) => {
    const ring = new Int16Array(n).fill(-2);
    const spoke = new Uint8Array(n);
    const share = new Float32Array(n);
    // Each way's four weights and how fast they change, then the turn from the disc's axes to outwards and round.
    const w = new Float64Array(18 * n);
    for (let i = 0; i < n; i++) {
      const [x, y] = [at[3 * i]!, at[3 * i + 1]!];
      const r = Math.hypot(x, y);
      let q = -1;
      while (q < rings && r >= d.rings_kpc[q + 1]!) q++;
      if (!host && q < 0) continue;
      // Past either end each ring is as wide as the one beside it, and no light is carried further off than one.
      const [a, b] = q < 0 ? [2 * d.rings_kpc[0]! - d.rings_kpc[1]!, d.rings_kpc[0]!] : q >= rings ? [d.rings_kpc[rings]!, 2 * d.rings_kpc[rings]! - d.rings_kpc[rings - 1]!] : [d.rings_kpc[q]!, d.rings_kpc[q + 1]!];
      const v = Math.min(1, (r - a) / (b - a));
      if (v < 0) continue;
      const phi = Math.atan2(y, x);
      const k = ((((way * (phi - first[Math.max(0, q)]!)) / (2 * Math.PI)) % 1) + 1) * d.spokes;
      const u = k - Math.floor(k);
      ring[i] = q;
      spoke[i] = Math.floor(k) % d.spokes;
      share[i] = edge(q, spoke[i]!, u, v);
      const dr = 1 / (b - a);
      const dphi = (way * d.spokes) / (2 * Math.PI * Math.max(r, 1e-6));
      w.set([...along(u), ...along(v), ...slope(u).map((x) => x * dphi), ...slope(v).map((x) => x * dr), Math.cos(phi), Math.sin(phi)], 18 * i);
    }
    return { ring, spoke, share, w };
  };
  type In = ReturnType<typeof laidIn>;
  let lights: (ReturnType<typeof withGrains> & { in: In }) | null = null;
  let dark: In | null = null;
  const near = new Float64Array(48 * (rings + 2) * d.spokes);
  let long: number[] = had;
  return {
    d,
    from,
    brought,
    whole,
    /** The share of each ring's light it draws. */
    draws: d.each_msun.map((_, ring) => whole.slice(ring * d.spokes, (ring + 1) * d.spokes).reduce((a, v) => a + v, 0) / d.spokes),
    /** Which of these places it carries anything from. */
    takes(at: Float32Array, n: number): number[] {
      const { ring, share } = laidIn(at, n);
      return Array.from(share.keys()).filter((i) => ring[i]! > -2 && share[i]! > 0);
    },
    /** The picture it carries. */
    lay(x: Laid) {
      const its = laidIn(x.at, x.lum.length);
      const grained = withGrains(x, seed, (i) => its.share[i]!);
      const n = grained.lum.length;
      const with_ = laidIn(grained.at, n);
      // The grains' light is already what the sheet takes.
      for (let i = grained.smooth; i < n; i++) with_.share[i] = 1;
      lights = { ...grained, in: with_ };
      dark = x.dust ? laidIn(x.dust.at, x.dust.sigma.length) : null;
    },
    get lights() {
      return lights;
    },
    get dark() {
      return dark;
    },
    /** The corners at `t`, and how much of each cell its dwarfs do not hold. */
    go(t: number): (ring: number, spoke: number) => number {
      put(t);
      for (let ring = -1; ring <= rings; ring++)
        for (let s = 0; s < d.spokes; s++)
          for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) for (let j = 0; j < 3; j++) near[48 * ((ring + 1) * d.spokes + s) + 3 * (4 * r + k) + j] = corner(ring + r - 1, s + k - 1, j);
      long = cellsOf();
      const held = new Map<number, number>();
      for (const w of d.dwarfs ?? []) {
        const there = tidalShown(w, t);
        if (there > 0) for (const [cell, stars] of w.takes) held.set(cell, (held.get(cell) ?? 0) + there * stars);
      }
      if (!held.size) return () => 1;
      return (ring, spoke) => {
        const cell = Math.max(0, Math.min(rings - 1, ring)) * d.spokes + spoke;
        return Math.max(0, 1 - (held.get(cell) ?? 0) / (whole[cell] || 1));
      };
    },
    /** How far a light's cell has been drawn out: 0 as it was, 1 a tail. */
    pulled: (x: In, i: number): number => {
      const cell = (x.ring[i]! + 1) * d.spokes + x.spoke[i]!;
      return Math.min(1, Math.max(0, (long[cell]! / (had[cell]! || 1) - 1) / (TAILS.grain_at - 1)));
    },
    /** Its place, and where its disc's two ways across and its height now run. */
    place(x: In, i: number, z: number, to: Place) {
      const at = 48 * ((x.ring[i]! + 1) * d.spokes + x.spoke[i]!);
      const { w } = x;
      const o = 18 * i;
      const c = w[o + 16]!;
      const s = w[o + 17]!;
      // Every light in every frame comes this way, so the four corners across are written out.
      const w0 = w[o]!;
      const w1 = w[o + 1]!;
      const w2 = w[o + 2]!;
      const w3 = w[o + 3]!;
      const d0 = w[o + 8]!;
      const d1 = w[o + 9]!;
      const d2 = w[o + 10]!;
      const d3 = w[o + 11]!;
      for (let j = 0; j < 3; j++) {
        let p = 0;
        let round = 0;
        let out = 0;
        for (let r = 0; r < 4; r++) {
          const v = at + 12 * r + j;
          const v0 = near[v]!;
          const v1 = near[v + 3]!;
          const v2 = near[v + 6]!;
          const v3 = near[v + 9]!;
          const q = w0 * v0 + w1 * v1 + w2 * v2 + w3 * v3;
          const dq = d0 * v0 + d1 * v1 + d2 * v2 + d3 * v3;
          p += w[o + 4 + r]! * q;
          round += w[o + 4 + r]! * dq;
          out += w[o + 12 + r]! * q;
        }
        to.p[j] = p;
        // The disc's x and y from outwards and round.
        to.a[j] = c * out - s * round;
        to.b[j] = s * out + c * round;
      }
      const { a, b, n } = to;
      n[0] = a[1]! * b[2]! - a[2]! * b[1]!;
      n[1] = a[2]! * b[0]! - a[0]! * b[2]!;
      n[2] = a[0]! * b[1]! - a[1]! * b[0]!;
      const l = Math.sqrt(n[0]! ** 2 + n[1]! ** 2 + n[2]! ** 2) || 1;
      for (let j = 0; j < 3; j++) (n[j]! /= l), (to.p[j]! += z * n[j]!);
    },
  };
}

/** A galaxy's dwarfs and torn stars as lights that move. `lit` is its light at any date (their colours;
 * `telescope`, through its filters); more dates come with `relight`. */
export function movingGalaxy(m: GalaxyMotion, lit: LitAt, band: GalaxyBand = "visible", telescope = false, most: number = MOTION.most, tails: MovingTails | null = null): MovingGalaxy {
  const lights = litGalaxy(m, band, telescope);
  lights.read(lit);
  const strands = m.strands.map((s) => {
    const l = lights.of(s.from, lit.at_s);
    return { s, root: Math.sqrt(Math.max(0, l.per * Math.max(...s.then.map((r) => r[1][0])))), seed: seedOf(`${s.from}/${s.strand}`) };
  });
  // The fullest moment has `most`: each strand's own number is fixed for all time, so none is ever dealt again.
  const dates = strands.flatMap(({ s }) => [s.then[0]![0], s.then.at(-1)![0]]);
  const [first, last] = [Math.min(...dates), Math.max(...dates)];
  let fullest = 0;
  for (let k = 0; k <= MOTION.tried; k++) {
    const t = first + ((last - first) * k) / MOTION.tried;
    fullest = Math.max(fullest, strands.reduce((a, x) => a + (strandThen(x.s, t)[0] > 0 ? x.root : 0), 0));
  }
  const stars = strands.map(({ s, root, seed }) => {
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
    return { s, n, washes, lam, share, turn, off, deep };
  });
  // A heavy one is a disc: turned as the kernel's sheet of it is, where it has one, and that sheet carries its picture. Its
  // gas is as dusty as the host's.
  const dusty = (l: LitAt) => (l.dust && l.lit_gas_msun! > 0 ? l.parts.reduce((a, p) => a + (p.part === "ring" ? p.tau_v * Math.PI * (p.outer_kpc ** 2 - p.inner_kpc ** 2) : 0), 0) / l.lit_gas_msun! : 0);
  const bodies = new Map<string, { disc: CompanionDisc; spin: readonly number[] }>();
  const told = new Map(m.satellites.map((s) => [s.address, s.spin]));
  const bodyOf = (address: string, half_kpc: number, sheet: TailDisc | undefined) => {
    const seed = seedOf(address);
    const area_kpc2 = sheet ? dusty(lit) * sheet.disc_msun[1] : 0;
    bodies.set(address, { disc: companionDisc(seed, Math.max(0.02, half_kpc), band, telescope, area_kpc2 > 0 ? { by: lit.dust!, area_kpc2 } : null), spin: sheet?.spin ?? told.get(address) ?? keyedSpin(seed) });
  };
  const arriving = (address: string) => tails?.read.meetings.find((g) => g.with === address)?.discs.find((d) => d.of === "arriving");
  for (const s of m.satellites) if (arriving(s.address) || s.stars_msun >= DISC.over_msun) bodyOf(s.address, s.half_kpc, arriving(s.address));
  const sheets = (tails?.read.meetings ?? []).flatMap((g) =>
    g.discs.map((d) => {
      if (d.of === "host") return sheetOf(d, g.with, g.stars_msun, [[1, 0, 0], [0, 1, 0]], turnedAt(m, d.from_s));
      if (!bodies.has(g.with)) bodyOf(g.with, 1.5 * d.rings_kpc[0]!, d);
      const x = sheetOf(d, g.with, g.stars_msun, discAxes(d.spin), companionTurn(d.from_s));
      x.lay(bodies.get(g.with)!.disc);
      return x;
    }),
  );
  /** Whose picture each sheet of the host's disc carries: the last one laid before its stars left, else the first after. */
  const from = new Map<(typeof sheets)[number], number>();
  const layHost = (l: LitAt) => {
    if (!l.disc) return;
    for (const x of sheets) {
      if (x.d.of !== "host") continue;
      const had = from.get(x);
      const [before, late] = [l.at_s <= x.d.from_s, had !== undefined && had > x.d.from_s];
      if (had !== undefined && (before ? !late && had >= l.at_s : !late || had <= l.at_s)) continue;
      from.set(x, l.at_s);
      const { old, kind, small, rgb, sigma, lum } = l.disc;
      const kpc = KPC_M();
      // Only what is on its way out of the disc: the rest is the picture's own.
      const going = (at: Float32Array, n: number, most: number, of: (i: number) => boolean) => {
        const all = x.takes(at, n).filter(of);
        return all.length > most ? all.filter((_, q) => q % Math.ceil(all.length / most) === 0) : all;
      };
      const some = going(l.disc.at, old.length, TAILS.most, (i) => (!!old[i] || kind[i] === 1) && l.disc!.lum[i]! > 0);
      const pick = (a: Float32Array, n: number, of = some) => Float32Array.from(of.flatMap((i) => Array.from(a.subarray(n * i, n * (i + 1)))));
      const its = l.disc.dust;
      const dark = its ? going(its.at, its.sigma.length, TAILS.dark, () => true) : [];
      const dust = its && dark.length ? { at: pick(its.at, 3, dark), sigma: pick(its.sigma, 1, dark), shape: pick(its.shape, 6, dark), depth: pick(its.depth, 3, dark) } : null;
      x.lay({ at: pick(l.disc.at, 3), sigma: pick(l.disc.sigma, 1), shape: pick(l.disc.shape, 6), lum: Float64Array.from(some, (i) => l.disc!.lum[i]!), hue: Float32Array.from(some.flatMap((i) => [0, 1, 2].map((j) => (rgb[3 * i + j]! * 8 * Math.PI * Math.PI * (sigma[i]! * kpc) ** 2) / lum[i]!))), kind: Uint8Array.from(some, (i) => kind[i]!), small: Uint8Array.from(some, (i) => small[i]!), dust });
    }
  };
  const own = m.satellites.map((s) => (bodies.has(s.address) ? null : { lights: dwarfLights(seedOf(s.address)), axes: dwarfAxes(seedOf(s.address), s.spin) }));
  // Each with its old stars and its young ones apart: two colours.
  const tidal = tails
    ? tails.read.meetings.flatMap((g) =>
        g.discs.flatMap((d) => {
          return (d.dwarfs ?? []).map((w, k) => ({ d, w, from: d.of === "host" ? null : g.with, lights: [0, 1].map((y) => dwarfLights(seedOf(`${g.with}/${d.of}/${d.from_s}/dwarf/${k}/${y}`))) }));
        }),
      )
    : [];
  const dwarfs = cloud(DWARF_LIGHTS * (own.filter((x) => x).length + 2 * tidal.length));
  const inSheets = sheets.reduce((a, x) => a + TAILS.grains + (x.d.of === "host" ? TAILS.most : bodies.get(x.from)!.disc.lum.length), 0);
  const inBodies = (of: (b: CompanionDisc) => number) => [...bodies.values()].reduce((a, b) => a + of(b.disc), 0);
  const streams = cloud(stars.reduce((a, x) => a + x.n, 0) + inSheets);
  const pulled = cloud(inSheets + inBodies((b) => b.lum.length), inBodies((b) => b.dust?.sigma.length ?? 0) + (lit.dust ? TAILS.dark * sheets.filter((x) => x.d.of === "host").length : 0));
  layHost(lit);
  const kpc = KPC_M();
  const takes = new Map(
    sheets.flatMap((x) => {
      const { d } = x;
      if (d.of !== "host") return [];
      const cells = leaving(d);
      const share = d.each_msun.map((_, ring) => cells.slice(ring * d.spokes, (ring + 1) * d.spokes).reduce((a, v) => a + v, 0) / d.spokes);
      // Where the cells were as they left, turned with the disc's pattern as the picture is.
      const p = new Float64Array(3);
      const angle = (ring: number, k: number) => (cornerAt(d, ring * d.spokes + k, d.from_s, p), Math.atan2(p[1]!, p[0]!));
      const way = Math.sin(angle(0, 1) - angle(0, 0)) < 0 ? -1 : 1;
      const turned = turnedAt(m, d.from_s);
      const first = share.map((_, ring) => angle(ring, 0) - turned + (way * Math.PI) / d.spokes);
      return [[x, { rings_kpc: d.rings_kpc, share, cells, spokes: d.spokes, holds: share.map(() => 1), first, way, from_s: d.from_s, to_s: d.to_s, young: 0, now: 0 } as HostTakes] as const];
    }),
  );
  /** The host's old stars in one ring of a sheet, the last ring's with all beyond it, and the share of them that are the
   * sheet's. */
  const ringOf = (d: TailDisc, i: number, t: number) => lights.ring(d.rings_kpc[i]!, i + 1 < d.each_msun.length ? d.rings_kpc[i + 1]! : Infinity, t);
  const holdsOf = (d: TailDisc, i: number, r: Light) => (r.msun! > 0 ? Math.min(1, (d.each_msun[i]![0] * d.spokes) / r.msun!) : 1);
  /** One light: its whole light over a round Gaussian of its width (galaxy-light.ts). */
  const put = (c: MovingLights, x: number, y: number, z: number, size: number, out: number, rgb: readonly number[]) => {
    const i = c.count++;
    c.at[3 * i] = x;
    c.at[3 * i + 1] = y;
    c.at[3 * i + 2] = z;
    c.sigma[i] = size;
    c.shape[6 * i] = c.shape[6 * i + 1] = c.shape[6 * i + 2] = size * size;
    c.shape[6 * i + 3] = c.shape[6 * i + 4] = c.shape[6 * i + 5] = 0;
    c.lum[i] = out;
    const b = out / (8 * Math.PI * Math.PI * (size * kpc) ** 2);
    c.rgb[3 * i] = rgb[0]! * b;
    c.rgb[3 * i + 1] = rgb[1]! * b;
    c.rgb[3 * i + 2] = rgb[2]! * b;
  };
  const p = new Float64Array(3);
  const place: Place = { p: new Float64Array(3), a: new Float64Array(3), b: new Float64Array(3), n: new Float64Array(3) };
  let weighs = new Float64Array(0);
  /** A shape laid along where its disc's ways now run, `more` wider every way, and no longer than `most`, kpc. */
  const laid = (from: Float32Array, i: number, to: Float32Array, k: number, { a, b, n }: Place, more: number, most: number) => {
    const [o, u] = [6 * i, 6 * k];
    // `spread` (strewn.ts), written out: this is every light in every frame.
    const aa = from[o]!;
    const bb = from[o + 1]!;
    const nn = from[o + 2]!;
    const ab = from[o + 3]!;
    const a0 = a[0]!, a1 = a[1]!, a2 = a[2]!;
    const b0 = b[0]!, b1 = b[1]!, b2 = b[2]!;
    const n0 = n[0]!, n1 = n[1]!, n2 = n[2]!;
    let xx = aa * a0 * a0 + bb * b0 * b0 + 2 * ab * a0 * b0 + nn * n0 * n0;
    let yy = aa * a1 * a1 + bb * b1 * b1 + 2 * ab * a1 * b1 + nn * n1 * n1;
    let zz = aa * a2 * a2 + bb * b2 * b2 + 2 * ab * a2 * b2 + nn * n2 * n2;
    let xy = aa * a0 * a1 + bb * b0 * b1 + ab * (a0 * b1 + b0 * a1) + nn * n0 * n1;
    let xz = aa * a0 * a2 + bb * b0 * b2 + ab * (a0 * b2 + b0 * a2) + nn * n0 * n2;
    let yz = aa * a1 * a2 + bb * b1 * b2 + ab * (a1 * b2 + b1 * a2) + nn * n1 * n2;
    const over = most * most;
    if (xx + yy + zz > over) {
      // Its longest way, by going along it again and again.
      let x = xx >= yy && xx >= zz ? xx : yy >= zz ? xy : xz;
      let y = xx >= yy && xx >= zz ? xy : yy >= zz ? yy : yz;
      let z = xx >= yy && xx >= zz ? xz : yy >= zz ? yz : zz;
      let l = 0;
      for (let q = 0; q < 5; q++) {
        const h = Math.sqrt(x * x + y * y + z * z) || 1;
        const px: number = x / h;
        const py: number = y / h;
        const pz: number = z / h;
        x = xx * px + xy * py + xz * pz;
        y = xy * px + yy * py + yz * pz;
        z = xz * px + yz * py + zz * pz;
        l = Math.sqrt(x * x + y * y + z * z);
      }
      if (l > over) {
        const g = (l - over) / (l * l);
        xx -= g * x * x;
        yy -= g * y * y;
        zz -= g * z * z;
        xy -= g * x * y;
        xz -= g * x * z;
        yz -= g * y * z;
      }
    }
    to[u] = xx + more * more;
    to[u + 1] = yy + more * more;
    to[u + 2] = zz + more * more;
    to[u + 3] = xy;
    to[u + 4] = xz;
    to[u + 5] = yz;
  };
  /** One light of a disc where it now is (`place`), its shape carried with it; a small thing's own is kept. */
  const carry = (c: MovingLights, x: Laid, i: number, more: number, most: number, out: number, rgb: readonly number[], hue: boolean) => {
    const k = c.count++;
    for (let j = 0; j < 3; j++) c.at[3 * k + j] = place.p[j]! - c.centre[j]!;
    if (x.small?.[i]) for (let q = 0; q < 6; q++) c.shape[6 * k + q] = x.shape[6 * i + q]!;
    else laid(x.shape, i, c.shape, k, place, more, most);
    c.sigma[k] = x.sigma[i]!;
    c.lum[k] = out;
    const b = out / (8 * Math.PI * Math.PI * (x.sigma[i]! * kpc) ** 2);
    for (let j = 0; j < 3; j++) c.rgb[3 * k + j] = rgb[j]! * b * (hue ? x.hue![3 * i + j]! : 1);
  };
  /** How far a pulled disc's stars and gas have strayed from its sheet, kpc: one of the disc's depths for each radian it
   * would have gone round since it was pulled, which is what their own random speeds come to, until their orbits turn them
   * back (`TAILS.strays`). A loop's rim is then soft and not a clean fold. */
  const straysOf = (d: TailDisc, t: number, host: boolean) => {
    const turned = Math.abs(host ? turnedAt(m, t) - turnedAt(m, d.from_s) : (2 * Math.PI * (t - d.from_s)) / (DISC.turn_yr * YEAR()));
    return TAILS.strays * (1 - Math.exp(-turned / TAILS.strays)) * d.depth_kpc;
  };
  /** One dark cloud where it now is, drawn out, spread and strayed (`more`) as its stars are. */
  const darken = (dust: NonNullable<Laid["dust"]>, i: number, still: number, more = 0) => {
    const to = pulled.dust;
    if (!to || !(still > 0) || pulled.dark >= to.sigma.length) return;
    const k = pulled.dark++;
    for (let j = 0; j < 3; j++) (to.at[3 * k + j] = place.p[j]! + more * offs(6 * i + 2 * j + 1) - pulled.centre[j]!), (to.depth[3 * k + j] = dust.depth[3 * i + j]! * still);
    laid(dust.shape, i, to.shape, k, place, more, TAILS.widest);
    to.sigma[k] = dust.sigma[i]!;
  };
  /** Where a place in a disc with these axes is, going whole. */
  const rigid = (at: Float32Array, i: number, [e, f, n]: readonly (readonly number[])[], [x, y, z]: readonly number[]) => {
    const [a, b, h] = [at[3 * i]!, at[3 * i + 1]!, at[3 * i + 2]!];
    const mid = [x!, y!, z!];
    for (let j = 0; j < 3; j++) {
      place.p[j] = mid[j]! + a * e![j]! + b * f![j]! + h * n![j]!;
      place.a[j] = e![j]!;
      place.b[j] = f![j]!;
      place.n[j] = n![j]!;
    }
  };
  return {
    dwarfs,
    streams,
    pulled,
    host: 1,
    thinned: 0,
    apart: true,
    takes: [...takes.values()],
    heavy_cd: 0,
    relight(l) {
      lights.read(l);
      layHost(l);
    },
    to(t) {
      // A little behind, so the dates either side have been read as time plays and no colour steps.
      const lit_s = t - MOTION.lit_behind_yr * YEAR();
      // The sheets that show now, and what each leaves to draw of the galaxy it is made of.
      const now = sheets.flatMap((x) => {
        const shown = tailShown(x.d, t);
        if (!(shown > 0)) return [];
        const left = tailShares(x.d, t);
        return [{ x, shown, left, strands: new Set(x.d.strands ?? []) }];
      });
      // The kernel counts an arriving galaxy's stars, and so its sheet's, as made; the host's as still shining.
      const shining = (from: string | null) => (from ? lights.shines() : 1);
      let off = 0;
      for (const { x, shown, left } of now) off += left ? shown * left[2] * x.brought * lights.shines() : 0;
      for (const x of takes.values()) x.now = 0;
      this.thinned = 0;
      for (const { x, shown } of now) {
        const its = takes.get(x);
        if (!its) continue;
        const u = Math.min(1, Math.abs(turnedAt(m, t) - turnedAt(m, x.d.from_s)) / (2 * Math.PI));
        const mixed = u * u * (3 - 2 * u);
        its.now = shown * (1 - mixed);
        its.young = stillYoung(x.d, t);
        const rings = x.d.each_msun.map((_, i) => ringOf(x.d, i, lit_s));
        for (const [i, r] of rings.entries()) its.holds[i] = holdsOf(x.d, i, r);
        if (!(mixed > 0)) continue;
        // Stars go round at their own speeds and in and out as they do: a turn on, the disc has closed up, thinner all over.
        const all = lights.ring(0, Infinity, lit_s).per;
        const gone = x.draws.reduce((a, s, i) => a + s * its.holds[i]! * rings[i]!.per, 0);
        this.thinned += all > 0 ? (shown * mixed * gone) / all : 0;
      }
      // A dwarf keeps its old stars when the rest of its tail has gone back to the host.
      for (const { d, w, from } of tidal) off += tidalShown(w, t) * w.stars_msun * shining(from) * (1 - tailShown(d, t));
      this.host = tails && off > 0 ? Math.max(0, 1 - off / tails.host_msun(t)) : 1;
      dwarfs.count = 0;
      pulled.count = 0;
      pulled.dark = 0;
      this.heavy_cd = 0;
      const discs: { at: readonly number[]; axes: readonly (readonly number[])[]; disc: CompanionDisc; out: number; kept: number; sheet: (typeof now)[number] | undefined; mix: Mix; cd: number }[] = [];
      for (const [k, s] of m.satellites.entries()) {
        const settles = settlingAt(s, t);
        // Settling, it is drawn as it was at its last moment, less and less.
        const when = settles ? s.path.at(-1)![0] : t;
        const here = satelliteAt(s, when);
        if (!here) continue;
        const { per, rgb } = lights.of(s.address, lit_s);
        let kept = here.kept;
        for (const { x, shown, left } of now) if (left && x.from === s.address) kept += shown * ((settles ? tailShares(x.d, when - 1)![0] : left[0]) - kept);
        kept *= settles?.left ?? 1;
        const out = per * s.stars_msun * lights.shines() * kept;
        if (!(out > 0)) continue;
        const h = Math.max(0.02, s.half_kpc);
        const [x, y, z] = settles?.at ?? here.at;
        const body = bodies.get(s.address);
        if (body) {
          const cd = middleLight(per * s.stars_msun * lights.shines() * here.kept * (settles?.left ?? 1), h, kpc);
          this.heavy_cd = Math.max(this.heavy_cd, cd);
          discs.push({ at: [x, y, z], axes: discAxes(body.spin, companionTurn(t)), disc: body.disc, out, kept, sheet: now.find((q) => q.left && q.x.from === s.address), mix: lights.mix(s.address, lit_s), cd });
          continue;
        }
        const { lights: its, axes } = own[k]!;
        const [e, f, n] = axes;
        for (const l of its) {
          const [a, b, d] = [l.at[0] * h, l.at[1] * h, l.at[2] * h];
          const size = l.size * h;
          const i = dwarfs.count;
          put(dwarfs, x + a * e[0] + b * f[0] + d * n[0], y + a * e[1] + b * f[1] + d * n[1], z + a * e[2] + b * f[2] + d * n[2], size * (l.grain ? 1 : Math.cbrt(FLAT)), l.share * out, rgb);
          if (!l.grain) dwarfs.shape.set(spread(size * size, size * size, 0, (FLAT * size) ** 2, e, f, n), 6 * i);
        }
      }
      // Told from the brightest one's middle, so its light and its dust are put in order about that (gpu-light-cloud.ts).
      const main = discs.reduce<(typeof discs)[number] | null>((a, b) => (!a || b.cd > a.cd ? b : a), null);
      pulled.centre = main ? [main.at[0]!, main.at[1]!, main.at[2]!] : [0, 0, 0];
      const rest = new Map(now.map(({ x }) => [x, x.go(t)] as const));
      // What a disc being pulled apart still holds of its outside, until its sheet has it all: where the sheet has taken it,
      // and as the sheet ends back where the disc is.
      const onSheet = (q: (typeof now)[number] | undefined) => !!q && t < (q.x.d.from_s + q.x.d.to_s) / 2;
      for (const { at, axes, disc, out, kept, sheet, mix } of discs) {
        const its = sheet?.x.lights?.in;
        const held = (i: number) => (its && its.ring[i]! > -2 ? 1 - sheet!.shown : 1);
        const share = [1 - mix.young, mix.young, mix.glow];
        let all = 0;
        for (let i = 0; i < disc.lum.length; i++) if (disc.kind[i] !== 2) all += disc.lum[i]! * share[disc.kind[i]!]! * held(i);
        for (let i = 0; i < disc.lum.length && all > 0; i++) {
          const light = (disc.lum[i]! * share[disc.kind[i]!]! * held(i) * out) / all;
          if (!(light > 0)) continue;
          if (onSheet(sheet) && its!.ring[i]! > -2) sheet!.x.place(its!, i, disc.at[3 * i + 2]!, place);
          else rigid(disc.at, i, axes, at);
          carry(pulled, disc, i, 0, Infinity, light, mix.rgb[disc.kind[i]!]!, true);
        }
        const dust = disc.dust;
        const dark = sheet?.x.dark;
        for (let i = 0; dust && i < dust.sigma.length; i++) {
          const gone = dark && dark.ring[i]! > -2;
          const still = gone ? kept * (1 - sheet!.shown) + sheet!.shown : kept;
          if (gone) sheet!.x.place(dark, i, dust.at[3 * i + 2]!, place);
          else rigid(dust.at, i, axes, at);
          darken(dust, i, still, gone ? straysOf(sheet!.x.d, t, false) : 0);
        }
      }
      for (const { w, from, lights: its } of tidal) {
        const there = tidalShown(w, t);
        if (!(there > 0)) continue;
        tidalAt(w, t, p);
        const made = tidalStars(w, t);
        const h = Math.max(0.02, TIDAL.half * w.reach_kpc);
        for (const [y, l] of [from ? lights.of(from, lit_s) : lights.host(lit_s), lights.young(lit_s)].entries()) {
          const out = there * l.per * (y ? made.young_a_yr : w.stars_msun * shining(from) + made.grown);
          if (out > 0) for (const x of its[y]!) put(dwarfs, p[0]! + x.at[0] * h, p[1]! + x.at[1] * h, p[2]! + x.at[2] * h, x.size * h * (x.grain ? 1 : Math.cbrt(FLAT)), x.share * out, l.rgb);
        }
      }
      dwarfs.stamp++;
      streams.count = 0;
      for (const { s, n, washes, lam, share, turn, off, deep } of stars) {
        const [all, wide, thick] = strandThen(s, t);
        let on = all;
        for (const { x, shown, left, strands } of now) if (left && x.from === s.from && strands.has(s.strand)) on *= 1 + shown * (left[1] - 1);
        if (!(on > 0)) continue;
        const { per, rgb } = lights.of(s.from, lit_s);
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
      for (const { x, shown } of now) {
        const its = x.lights;
        if (!its) continue;
        const { d } = x;
        const host = d.of === "host";
        // The host's stars leave with the light and the colour its own picture has where they were. The young among them
        // (its arms' clusters) go too and are young no longer within a tenth of a billion years: from then on those that
        // shine are born of what stayed.
        const l = host ? null : lights.of(x.from, lit_s);
        const lit = d.each_msun.map(([stars], i): Light => {
          if (l) return { per: l.per * stars, rgb: l.rgb };
          const ring = ringOf(d, i, lit_s);
          return { per: (holdsOf(d, i, ring) * ring.per) / d.spokes, rgb: ring.rgb };
        });
        const mix = host ? null : lights.mix(x.from, lit_s);
        const share = mix ? [1 - mix.young, mix.young, mix.glow] : [1, stillYoung(d, t), 0];
        const left = rest.get(x)!;
        const whole = shown * shining(host ? null : x.from) * x.whole.reduce((a, w, i) => a + w * lit[Math.floor(i / d.spokes)]!.per * left(Math.floor(i / d.spokes), i % d.spokes), 0);
        const strays = straysOf(d, t, host);
        const n = its.lum.length;
        const { kind, in: x_in } = its;
        // The grain comes as a cell is pulled out.
        const weigh = (i: number) => {
          if (x_in.ring[i]! < -1) return 0;
          const w = its.lum[i]! * x_in.share[i]! * share[kind?.[i] ?? 0]! * left(x_in.ring[i]!, x_in.spoke[i]!);
          if (!(w > 0) || kind?.[i]) return w;
          const g = TAILS.in_grains * x.pulled(x_in, i);
          return w * (i >= its.smooth ? g : 1 - g);
        };
        let all = 0;
        if (weighs.length < n) weighs = new Float64Array(n);
        for (let i = 0; i < n; i++) {
          weighs[i] = weigh(i);
          if (mix ? kind![i] !== 2 : !kind![i]) all += weighs[i]!;
        }
        if (!(all > 0 && whole > 0)) continue;
        const body = discs.find((q) => q.sheet?.x === x)?.at;
        // The host's dust goes out with its stars.
        const dark = x.dark;
        if (host && its.dust && dark)
          for (let i = 0; i < its.dust.sigma.length; i++) {
            if (!(dark.share[i]! > 0)) continue;
            x.place(dark, i, its.dust.at[3 * i + 2]!, place);
            darken(its.dust, i, shown * dark.share[i]!, strays);
          }
        for (let i = 0; i < n; i++) {
          // The host's young light is its picture's own, as laid.
          const out = weighs[i]! * (!mix && kind![i] ? shown : whole / all);
          if (!(out > 0)) continue;
          x.place(x_in, i, its.at[3 * i + 2]!, place);
          const tiny = !!its.small![i];
          const seed = 6 * i;
          if (tiny) for (let j = 0; j < 3; j++) place.p[j]! += strays * offs(seed + 2 * j);
          const near = body && !host ? Math.hypot(place.p[0]! - body[0]!, place.p[1]! - body[1]!, place.p[2]! - body[2]!) : Infinity;
          const most = Math.min(TAILS.widest, TAILS.bends * near, TAILS.longest * Math.sqrt(Math.max(its.shape[6 * i]!, its.shape[6 * i + 1]!)));
          // As it is drawn out it goes over from its galaxy, shown as the host is, to the tails, which may be exposed longer.
          const tail = this.apart ? x.pulled(x_in, i) : 0;
          const rgb = mix ? mix.rgb[kind![i]!]! : kind![i] ? WHITE : lit[Math.max(0, Math.min(lit.length - 1, x_in.ring[i]!))]!.rgb;
          if (tail < 1) carry(pulled, its, i, strays, Math.max(most, 0.05), out * (1 - tail), rgb, !!mix || !!kind![i]);
          if (tail > 0) carry(streams, its, i, strays, Math.max(most, 0.05), out * tail, rgb, !!mix || !!kind![i]);
        }
      }
      pulled.stamp++;
      streams.stamp++;
    },
  };
}
