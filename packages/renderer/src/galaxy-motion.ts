// Dwarf galaxies orbiting and coming apart as time plays (GE3b; Alex, 23 Dec 2026: "we see then orbit and break up
// slowly"). One read of the kernel (`galaxy_motion`) gives every satellite's path and, for every strand of stars it
// lost, the orbit those stars keep, so any moment is placed here with no further ask: forwards, backwards or held.
//
// A star is one strand and one offset along it for as long as the strand can be told apart, so it is followed, never
// dealt again: the picture moves as the stars do. This only reads the kernel's tables; no law is worked out here. Where
// a star lies across its strand is keyed, as in the still picture (strewn.ts; fudge GE3b-strewn-stars).
import { constant, PRESENT_S, type GalaxyLightPart, type GalaxyMotion, type GalaxyTails, type MotionStrand, type TailDisc, type TidalDwarf } from "../../ui-contract/src/index.ts";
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
  /** What a galaxy pulled apart still holds together: as bright as the host, so it is shown as the host is. */
  pulled: MovingLights;
  /** The share of the host's own light that is still its own at the moment last gone to: the rest is on its tails. */
  host: number;
  /** Put every light where it is at `t` (whole seconds from the origin). */
  to(t: number): void;
}

/** The tails and bridges to draw with them (GH6), and the host's stars, M☉: at the date its light (`parts`) was read, and at
 * any moment, whose light its own tails take a share of. */
export interface MovingTails {
  read: GalaxyTails;
  lit_msun: number;
  /** The host's new stars, M☉ a year, at that date: how bright the young stars of a tail's dwarf are is read from its own. */
  lit_sfr?: number;
  host_msun(t: number): number;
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
function sheetOf(d: TailDisc, from: string, brought: number, l: { per: number; rgb: [number, number, number] }) {
  const seed = seedOf(`${from}/${d.of}/${d.from_s}`);
  const rings = d.each_msun.length;
  const cells: { thrown: boolean; cell: number; ring: number; spoke: number; stars: number; n: number; first: number }[] = [];
  let n = 0;
  let msun = 0;
  for (let ring = 0; ring < rings; ring++)
    for (let k = 0; k < d.spokes; k++) {
      const thrown = !!d.thrown[ring * d.spokes + k];
      if (d.of === "host" && !thrown) continue;
      const many = thrown ? TAILS.thrown : TAILS.kept;
      cells.push({ thrown, cell: ring * d.spokes + k, ring, spoke: k, stars: d.each_msun[ring]![0], n: many, first: n });
      n += many;
      msun += d.each_msun[ring]![0];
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
  // Where each light lies in its cell never changes.
  const inCell = cells.map((cell) => {
    const washes = cell.n - Math.round(cell.n * TAILS.grains);
    return Array.from({ length: cell.n }, (_, i) => {
      const id = cell.first + i;
      const wash = i < washes;
      // Evenly through the cell, each light in its own strip.
      const u = ((wash ? i : i - washes) + keyed01(seed, id, 0)) / (wash ? washes : cell.n - washes);
      const share = wash ? (1 - TAILS.in_grains) / washes : TAILS.in_grains / (cell.n - washes);
      return { wash, u: along(u), v: along(keyed01(seed, id, 1)), off: [g(id, 2), g(id, 4), g(id, 6)] as const, share: cell.n > washes ? share : 1 / washes };
    });
  });
  return {
    d,
    from,
    brought,
    msun,
    n,
    rgb: l.rgb,
    draw(t: number, shown: number, put: (thrown: boolean, x: number, y: number, z: number, size: number, out: number) => void) {
      for (const [k, at] of all.entries()) cornerAt(d, k, t, at);
      // What its dwarfs hold is drawn with them.
      const held = new Map<number, number>();
      for (const w of d.dwarfs ?? []) {
        const there = tidalShown(w, t);
        if (there > 0) for (const [cell, stars] of w.takes) held.set(cell, (held.get(cell) ?? 0) + there * stars);
      }
      const p = [0, 0, 0];
      const near = new Float64Array(48);
      for (const [n, cell] of cells.entries()) {
        for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) for (let j = 0; j < 3; j++) near[3 * (4 * r + k) + j] = corner(cell.ring + r - 1, cell.spoke + k - 1, j);
        // Its room: half the size of its diagonals' cross product.
        const [a, b] = [0, 1].map((x) => [0, 1, 2].map((j) => near[3 * (10 - x) + j]! - near[3 * (5 + x) + j]!)) as [number[], number[]];
        const room = Math.hypot(a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!) / 2;
        const wide = Math.min(TAILS.widest, Math.max(d.depth_kpc, TAILS.wide * Math.sqrt(room / Math.max(1, cell.n * (1 - TAILS.grains)))));
        for (const x of inCell[n]!) {
          for (let j = 0; j < 3; j++) {
            let sum = 0;
            for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) sum += x.v[r]! * x.u[k]! * near[3 * (4 * r + k) + j]!;
            p[j] = sum + d.depth_kpc * x.off[j]!;
          }
          put(cell.thrown, p[0]!, p[1]!, p[2]!, x.wash ? wide : STREWN.grain_most, shown * l.per * cell.stars * Math.max(0, 1 - (held.get(cell.cell) ?? 0)) * x.share);
        }
      }
    },
  };
}

/** A galaxy's dwarfs and torn stars as lights that move. `parts` is its light at any date (their colours; `telescope`, through its filters). */
export function movingGalaxy(m: GalaxyMotion, parts: readonly GalaxyLightPart[], band: GalaxyBand = "visible", telescope = false, most: number = MOTION.most, tails: MovingTails | null = null): MovingGalaxy {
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
  const sheets = tails ? tails.read.meetings.flatMap((g) => g.discs.map((d) => sheetOf(d, g.with, g.stars_msun, d.of === "host" ? hostLight(parts, tails.lit_msun, band, telescope) : light(g.with)))) : [];
  const own = m.satellites.map((s) => dwarfLights(seedOf(s.address)));
  const young = tails ? youngLight(parts, tails.lit_sfr ?? 0, band, telescope) : null;
  // Each with its old stars and its young ones apart: two colours.
  const tidal = tails
    ? tails.read.meetings.flatMap((g) =>
        g.discs.flatMap((d) => {
          const old = d.of === "host" ? hostLight(parts, tails.lit_msun, band, telescope) : light(g.with);
          return (d.dwarfs ?? []).map((w, k) => ({ d, w, old, lights: [0, 1].map((y) => dwarfLights(seedOf(`${g.with}/${d.of}/${d.from_s}/dwarf/${k}/${y}`))) }));
        }),
      )
    : [];
  const dwarfs = cloud(DWARF_LIGHTS * (m.satellites.length + 2 * tidal.length));
  const streams = cloud(stars.reduce((a, x) => a + x.n, 0) + sheets.reduce((a, x) => a + x.n, 0));
  const pulled = cloud(sheets.reduce((a, x) => a + x.n, 0));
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
    pulled,
    host: 1,
    to(t) {
      // The sheets that show now, and what each leaves to draw of the galaxy it is made of.
      const now = sheets.flatMap((x) => {
        const shown = tailShown(x.d, t);
        if (!(shown > 0)) return [];
        const left = tailShares(x.d, t);
        return [{ x, shown, left, strands: new Set(x.d.strands ?? []) }];
      });
      let off = 0;
      for (const { x, shown, left } of now) off += shown * (left ? left[2] * x.brought : x.msun);
      // A dwarf keeps its old stars when the rest of its tail has gone back to the host.
      for (const { d, w } of tidal) off += tidalShown(w, t) * w.stars_msun * (1 - tailShown(d, t));
      this.host = tails && off > 0 ? Math.max(0, 1 - off / tails.host_msun(t)) : 1;
      dwarfs.count = 0;
      for (const [k, s] of m.satellites.entries()) {
        const here = satelliteAt(s, t);
        if (!here) continue;
        const { per, rgb } = light(s.address);
        let kept = here.kept;
        for (const { x, shown, left } of now) if (left && x.from === s.address) kept += shown * (left[0] - kept);
        const out = per * s.stars_msun * kept;
        if (!(out > 0)) continue;
        const h = Math.max(0.02, s.half_kpc);
        const [x, y, z] = here.at;
        // Round here: a moving light has no shape of its own, so it takes the still one's middle width.
        for (const l of own[k]!) put(dwarfs, x + l.at[0] * h, y + l.at[1] * h, z + l.at[2] * h, l.size * h * (l.grain ? 1 : Math.cbrt(FLAT)), l.share * out, rgb);
      }
      for (const { w, old, lights } of tidal) {
        const there = tidalShown(w, t);
        if (!(there > 0)) continue;
        tidalAt(w, t, p);
        const made = tidalStars(w, t);
        const h = Math.max(0.02, TIDAL.half * w.reach_kpc);
        for (const [y, l] of [old, young!].entries()) {
          const out = there * l.per * (y ? made.young_a_yr : w.stars_msun + made.grown);
          if (out > 0) for (const x of lights[y]!) put(dwarfs, p[0]! + x.at[0] * h, p[1]! + x.at[1] * h, p[2]! + x.at[2] * h, x.size * h * (x.grain ? 1 : Math.cbrt(FLAT)), x.share * out, l.rgb);
        }
      }
      dwarfs.stamp++;
      streams.count = 0;
      pulled.count = 0;
      for (const { s, n, washes, lam, share, turn, off, deep, per, rgb } of stars) {
        const [all, wide, thick] = strandThen(s, t);
        let on = all;
        for (const { x, shown, left, strands } of now) if (left && x.from === s.from && strands.has(s.strand)) on *= 1 + shown * (left[1] - 1);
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
      for (const { x, shown } of now) x.draw(t, shown, (thrown, px, py, pz, size, out) => put(thrown ? streams : pulled, px, py, pz, size, out, x.rgb));
      pulled.stamp++;
      streams.stamp++;
    },
  };
}
