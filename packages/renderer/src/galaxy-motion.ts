// Dwarf galaxies orbiting and coming apart as time plays (GE3b; Alex, 23 Dec 2026: "we see then orbit and break up
// slowly"). One read of the kernel (`galaxy_motion`) gives every satellite's path and, for every strand of stars it
// lost, the orbit those stars keep, so any moment is placed here with no further ask: forwards, backwards or held.
//
// A star is one strand and one offset along it for as long as the strand can be told apart, so it is followed, never
// dealt again: the picture moves as the stars do. This only reads the kernel's tables; no law is worked out here. Where
// a star lies across its strand is keyed, as in the still picture (strewn.ts; fudge GE3b-strewn-stars).
import { constant, PRESENT_S, type GalaxyLightPart, type GalaxyMotion, type GalaxyTails, type MotionStrand, type TailDisc, type TidalDwarf } from "../../ui-contract/src/index.ts";
import { partIn, seedOf, telescopeColour, type GalaxyBand } from "./galaxy-light.ts";
import { middleLight } from "./multi-exposure.ts";
import { DISC, discAxes, discLights, DWARF_LIGHTS, dwarfLights, FLAT, keyed01, keyedSpin, STREWN } from "./strewn.ts";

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
  lum: Float64Array;
  /** How many of them show at the moment last gone to. */
  count: number;
  stamp: number;
}

const cloud = (n: number): MovingLights => ({ at: new Float32Array(3 * n), sigma: new Float32Array(n), rgb: new Float32Array(3 * n), lum: new Float64Array(n), count: 0, stamp: 0 });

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
}

export const TAILS = {
  /** Tails with fewer stars than this, M☉, are not asked for: too faint to see beside a galaxy's own light. */
  over_msun: 1e7,
  /** Lights for each cell of a pulled disc that was thrown out, and for each that was not. */
  thrown: 36,
  kept: 8,
  /** The share of them that are single grains, and of the light in those: less than a stream's, since these are a whole
   * galaxy's stars and stand thicker. */
  grains: 0.5,
  in_grains: 0.15,
  /** The grain comes as a cell is pulled out to this many times as long as it was: a disc not yet pulled is as smooth as
   * the picture it is taken from. */
  grain_at: 2,
  /** How far its stars stray from its sheet by their own random speeds, at most, in the disc's depths. */
  strays: 2,
  /** A sheet comes in and gives way to the rest over this share of its time: the kernel starts and ends it at once. */
  fade: 0.08,
  /** A wash light's width over the room it has, and the most and least of it, kpc and the disc's own depth. */
  wide: 0.75,
  widest: 2.5,
} as const;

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
/** `n` points in a square, the i-th at (i, i·step) / n round its edges: the step that keeps the nearest two furthest
 * apart. Squares side by side then hold one lattice with no seams. */
function step(n: number): number {
  const apart = (g: number) => {
    let least = n * n;
    for (let i = 1; i < n; i++) {
      const [a, b] = [Math.min(i, n - i), Math.min((i * g) % n, n - ((i * g) % n))];
      least = Math.min(least, a * a + b * b);
    }
    return least;
  };
  let best = 1;
  for (let g = 2; g < n; g++) if (apart(g) > apart(best)) best = g;
  return best;
}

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

/**
 * GH6: a disc a heavy companion pulled apart, as lights between the corners of the kernel's sheet. The stars between four
 * corners stay between them, so each light keeps its own place in its cell for as long as the sheet lasts. The arriving
 * galaxy is all drawn from its sheet; of the host, whose disc has its own picture, only what was thrown out. Where in a cell
 * a light lies and how many show as grains is keyed, as on a strand (fudge GE3b-strewn-stars).
 */
function sheetOf(d: TailDisc, from: string, brought: number) {
  const seed = seedOf(`${from}/${d.of}/${d.from_s}`);
  const rings = d.each_msun.length;
  /** The share of a cell that left the host, the rest being its picture's still: past the last ring as in it, inside the
   * first none. */
  const leaves = d.of === "host" ? leaving(d) : [];
  const left = (ring: number, k: number): number => (ring < 0 ? 0 : leaves[Math.min(ring, rings - 1) * d.spokes + ((k + d.spokes) % d.spokes)]!);
  const beside = [-1, 0, 1];
  const cells: { thrown: boolean; cell: number; ring: number; spoke: number; stars: number; n: number; first: number }[] = [];
  let n = 0;
  let msun = 0;
  for (let ring = 0; ring < rings; ring++)
    for (let k = 0; k < d.spokes; k++) {
      const thrown = !!d.thrown[ring * d.spokes + k];
      // What leaves the host's disc leaves with a soft edge: the picture gives up as much there
      // (`takenFrom`), and no steps show.
      if (d.of === "host" && !beside.some((a) => beside.some((b) => left(ring + a, k + b) > 0))) continue;
      const many = thrown || d.of === "host" ? TAILS.thrown : TAILS.kept;
      cells.push({ thrown, cell: ring * d.spokes + k, ring, spoke: k, stars: d.each_msun[ring]![0], n: many, first: n });
      n += many;
      if (thrown || d.of !== "host") msun += d.each_msun[ring]![0];
    }
  const all = Array.from({ length: d.paths.length }, () => new Float64Array(3));
  const g = (q: number, a: number) => Math.sqrt(-2 * Math.log(1 - 0.999 * keyed01(seed, q, a))) * Math.cos(2 * Math.PI * keyed01(seed, q, a + 1));
  // Smooth through the corners, both ways (Catmull and Rom's cubic), so a sheet has no creases along its cells' edges.
  const along = (u: number) => [((2 - u) * u - 1) * u, (3 * u - 5) * u * u + 2, ((4 - 3 * u) * u + 1) * u, (u - 1) * u * u].map((w) => w / 2) as [number, number, number, number];
  /** A corner's place, straight on past the first ring and the last. */
  const corner = (ring: number, k: number, j: number): number => {
    const at = (r: number) => all[r * d.spokes + ((k + d.spokes) % d.spokes)]![j]!;
    return ring < 0 ? 2 * at(0) - at(1) : ring > rings ? 2 * at(rings) - at(rings - 1) : at(ring);
  };
  const steps = new Map([TAILS.thrown, TAILS.kept].map((q) => q - Math.round(q * TAILS.grains)).map((q) => [q, step(q)]));
  /** The share that leaves at a place in a cell: smooth from the middle of one cell to the next. */
  const edge = (ring: number, k: number, u: number, v: number): number => {
    const [i, x] = v < 0.5 ? [ring - 1, v + 0.5] : [ring, v - 0.5];
    const [q, y] = u < 0.5 ? [k - 1, u + 0.5] : [k, u - 0.5];
    return (1 - x) * ((1 - y) * left(i, q) + y * left(i, q + 1)) + x * ((1 - y) * left(i + 1, q) + y * left(i + 1, q + 1));
  };
  // Where each light lies in its cell never changes.
  const inCell = cells.map((cell) => {
    const washes = cell.n - Math.round(cell.n * TAILS.grains);
    return Array.from({ length: cell.n }, (_, i) => {
      const id = cell.first + i;
      const wash = i < washes;
      // Evenly through the cell, each light in its own strip; the smooth ones in a lattice that goes on from cell to cell,
      // or they would mottle the disc.
      const u = ((wash ? i : i - washes) + (wash ? 0.5 : keyed01(seed, id, 0))) / (wash ? washes : cell.n - washes);
      const share = wash ? (1 - TAILS.in_grains) / washes : TAILS.in_grains / (cell.n - washes);
      const v = wash ? (((i * steps.get(washes)!) % washes) + 0.5) / washes : keyed01(seed, id, 1);
      // Drawn out long, the lattice would show as beads on a string: each strays to a place of its own as the grain comes.
      const [su, sv] = wash ? [along((i + keyed01(seed, id, 0)) / washes), along(keyed01(seed, id, 1))] : [along(u), along(v)];
      const part = d.of === "host" ? edge(cell.ring, cell.spoke, u, v) : 1;
      return { wash, u: along(u), v: along(v), su, sv, off: [g(id, 2), g(id, 4), g(id, 6)] as const, share: part * (cell.n > washes ? share : 1 / washes), alone: part / washes };
    });
  });
  const whole = inCell.map((of) => of.reduce((a, x) => a + x.share, 0));
  /** Each cell's room as the sheet begins, half the size of its diagonals' cross product, and the longer of them. */
  const roomOf = (at: (r: number, k: number, j: number) => number): [number, number] => {
    const [a, b] = [0, 1].map((x) => [0, 1, 2].map((j) => at(1, x, j) - at(0, 1 - x, j))) as [number[], number[]];
    return [Math.hypot(a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!) / 2, Math.max(Math.hypot(...a), Math.hypot(...b))];
  };
  for (const [k, at] of all.entries()) cornerAt(d, k, d.from_s, at);
  const had = cells.map((cell) => roomOf((r, k, j) => corner(cell.ring + r, cell.spoke + k, j))[1]);
  return {
    d,
    /** The share of each ring's light it draws. */
    draws: d.each_msun.map((_, ring) => cells.reduce((a, c, n) => a + (c.ring === ring ? whole[n]! : 0), 0) / d.spokes),
    from,
    brought,
    msun,
    n,
    /** `lit`: a cell's light in each ring, and its colour. `turned`: how far its disc would have gone round since it was
     * pulled, radians. Its stars stray by that many of the disc's depths, which is what their own random speeds come to,
     * until their orbits turn them back (`TAILS.strays`): a loop's rim is then soft and not a clean fold. */
    draw(turned: number, t: number, shown: number, lit: readonly Light[], put: (thrown: boolean, x: number, y: number, z: number, size: number, out: number, rgb: readonly number[]) => void) {
      for (const [k, at] of all.entries()) cornerAt(d, k, t, at);
      // What its dwarfs hold is drawn with them.
      const held = new Map<number, number>();
      for (const w of d.dwarfs ?? []) {
        const there = tidalShown(w, t);
        if (there > 0) for (const [cell, stars] of w.takes) held.set(cell, (held.get(cell) ?? 0) + there * stars);
      }
      const strays = TAILS.strays * (1 - Math.exp(-turned / TAILS.strays)) * d.depth_kpc;
      const p = [0, 0, 0];
      const near = new Float64Array(48);
      for (const [n, cell] of cells.entries()) {
        for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) for (let j = 0; j < 3; j++) near[3 * (4 * r + k) + j] = corner(cell.ring + r - 1, cell.spoke + k - 1, j);
        const [room, long] = roomOf((r, k, j) => near[3 * (4 * (r + 1) + k + 1) + j]!);
        const grain = Math.min(1, Math.max(0, (long / (had[n]! || 1) - 1) / (TAILS.grain_at - 1)));
        const even = Math.hypot(Math.max(d.depth_kpc, TAILS.wide * Math.sqrt(room / Math.max(1, cell.n * (1 - TAILS.grains)))), strays);
        const wide = Math.min(TAILS.widest, even);
        // A smooth light's own width does its straying, as far as it goes.
        const [apart, about] = [Math.min(strays, Math.sqrt(even * even - wide * wide)), Math.hypot(d.depth_kpc, strays)];
        // A dwarf's stars come off what the cell has.
        const rest = Math.max(0, 1 - (held.get(cell.cell) ?? 0) / (whole[n]! || 1));
        for (const x of inCell[n]!) {
          for (let j = 0; j < 3; j++) {
            let sum = 0;
            for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) {
              const here = grain < 1 ? x.v[r]! * x.u[k]! : 0;
              sum += (here + grain * (x.sv[r]! * x.su[k]! - here)) * near[3 * (4 * r + k) + j]!;
            }
            p[j] = sum + (x.wash ? apart : about) * x.off[j]!;
          }
          put(cell.thrown || d.of === "host", p[0]!, p[1]!, p[2]!, x.wash ? wide : STREWN.grain_most, shown * lit[cell.ring]!.per * rest * (grain * x.share + (1 - grain) * (x.wash ? x.alone : 0)), lit[cell.ring]!.rgb);
        }
      }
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
  const sheets = tails ? tails.read.meetings.flatMap((g) => g.discs.map((d) => sheetOf(d, g.with, g.stars_msun))) : [];
  // A heavy one is a disc: turned as the kernel's sheet of it is, where it has one, so one goes over into the other.
  const own = m.satellites.map((s) => {
    const seed = seedOf(s.address);
    const spin = tails?.read.meetings.find((g) => g.with === s.address)?.discs.find((d) => d.of === "arriving")?.spin;
    return spin || s.stars_msun >= DISC.over_msun ? { lights: discLights(seed, Math.max(0.02, s.half_kpc)), axes: discAxes(spin ?? keyedSpin(seed)) } : { lights: dwarfLights(seed), axes: null };
  });
  // Each with its old stars and its young ones apart: two colours.
  const tidal = tails
    ? tails.read.meetings.flatMap((g) =>
        g.discs.flatMap((d) => {
          return (d.dwarfs ?? []).map((w, k) => ({ d, w, from: d.of === "host" ? null : g.with, lights: [0, 1].map((y) => dwarfLights(seedOf(`${g.with}/${d.of}/${d.from_s}/dwarf/${k}/${y}`))) }));
        }),
      )
    : [];
  const dwarfs = cloud(DWARF_LIGHTS * (own.filter((x) => !x.axes).length + 2 * tidal.length));
  const streams = cloud(stars.reduce((a, x) => a + x.n, 0) + sheets.reduce((a, x) => a + x.n, 0));
  const pulled = cloud(sheets.reduce((a, x) => a + x.n, 0) + own.reduce((a, x) => a + (x.axes ? x.lights.length : 0), 0));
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
      return [[x, { rings_kpc: d.rings_kpc, share, cells, spokes: d.spokes, holds: share.map(() => 1), first, way, from_s: d.from_s, to_s: d.to_s, now: 0 } as HostTakes] as const];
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
    pulled,
    host: 1,
    thinned: 0,
    takes: [...takes.values()],
    heavy_cd: 0,
    relight: (l) => lights.read(l),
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
      this.heavy_cd = 0;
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
        const { lights: its, axes } = own[k]!;
        if (axes) {
          this.heavy_cd = Math.max(this.heavy_cd, middleLight(per * s.stars_msun * lights.shines() * here.kept * (settles?.left ?? 1), h, kpc));
          const turn = 2 * Math.PI * ((t / (DISC.turn_yr * YEAR())) % 1);
          const [c, sn] = [Math.cos(turn), Math.sin(turn)];
          const [e, f, n] = axes;
          // While a sheet of it is drawn, what is still its body is what lies inside the sheet.
          const sheet = now.find((q) => q.left && q.x.from === s.address);
          const inside = sheet ? sheet.x.d.rings_kpc[0]! / h : Infinity;
          const held = (l: (typeof its)[number]) => (Math.hypot(l.at[0], l.at[1]) > inside ? 1 - sheet!.shown : 1);
          const all = its.reduce((q, l) => q + l.share * held(l), 0);
          for (const l of its) {
            const [a, b, d] = [h * (c * l.at[0] - sn * l.at[1]), h * (sn * l.at[0] + c * l.at[1]), h * l.at[2]];
            put(pulled, x + a * e[0] + b * f[0] + d * n[0], y + a * e[1] + b * f[1] + d * n[1], z + a * e[2] + b * f[2] + d * n[2], l.size * h * (l.grain ? 1 : Math.cbrt(FLAT)), (l.share * held(l) * out) / all, rgb);
          }
          continue;
        }
        // Round here: a moving light has no shape of its own, so it takes the still one's middle width.
        for (const l of its) put(dwarfs, x + l.at[0] * h, y + l.at[1] * h, z + l.at[2] * h, l.size * h * (l.grain ? 1 : Math.cbrt(FLAT)), l.share * out, rgb);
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
        const host = x.d.of === "host";
        // The host's stars leave with the light and the colour its own picture has where they were. Its young ones are none
        // of them: they live a tenth of a billion years, so those that shine are born of what stayed.
        const l = host ? null : lights.of(x.from, lit_s);
        const lit = x.d.each_msun.map(([stars], i): Light => {
          if (l) return { per: l.per * stars, rgb: l.rgb };
          const ring = ringOf(x.d, i, lit_s);
          return { per: (holdsOf(x.d, i, ring) * ring.per) / x.d.spokes, rgb: ring.rgb };
        });
        const turned = host ? turnedAt(m, t) - turnedAt(m, x.d.from_s) : (2 * Math.PI * (t - x.d.from_s)) / (DISC.turn_yr * YEAR());
        x.draw(Math.abs(turned), t, shown * shining(host ? null : x.from), lit, (thrown, px, py, pz, size, out, rgb) => put(thrown ? streams : pulled, px, py, pz, size, out, rgb));
      }
      pulled.stamp++;
      streams.stamp++;
    },
  };
}
