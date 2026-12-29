// RC3 (rocky clouds by stirring, proposal sse4/designs/SSE4-rocky-clouds-by-stirring-proposal.md in the project
// files, accepted by Alex 6 Dec 2026): a rocky world's cloud decks carried between two kernel pictures by the same
// closed-form folds the kernel carries its day's cloud by (crates/sse-weather/src/folds.rs `place_back`), so cloud
// winds round a storm and moves with the wind while the clock runs, where before each deck only slid along its row
// and faded into the next picture.
//
// A place is carried along its row by the low deck's wind, then turned about each storm in turn by the angle that
// storm alone turns cloud at that distance in the time it acted (Aref 1984's blinking vortex), then on along its new
// row. Each step keeps area. The storms are the kernel's (`want: "carry"`, its `FlowTable`); the per-storm numbers that
// no pixel changes are worked out here once a frame (`foldTurners`), and the per-pixel sum (`foldPlace`) is written
// once over `FoldOps`, so the processor and the GPU node run the same maths. Presentation only: the pictures it
// carries are the kernel's, and nothing reads it back.

import { constant } from "../../ui-contract/src/index.ts";
import type { Ops, V3 } from "./ladder-noise.ts";
import type { CarryStorm, FlowTable } from "./stirred-carry.ts";

const DAY_S = constant("day");
const DEG = 180 / Math.PI;
/** A vortex reaches no further than this many of its radii (kernel `folds::REACH_R`). */
export const FOLD_REACH = 3;
/**
 * The most storms the GPU carries a deck round (uniform slots per key). A fast-spinning world can hold a hundred
 * small lows at once; the largest by circulation are kept and the rest only slide with their rows between pictures,
 * as every storm did before. The kernel's own pictures always hold them all.
 */
export const FOLD_TURNERS = 12;

/** The arithmetic the fold needs beyond the noise's: division, the exponential and the arc cosine. */
export interface FoldOps<S> extends Ops<S> {
  div(a: S, b: S): S;
  exp(a: S): S;
  acos(a: S): S;
  /**
   * Keep a value as one (a shader variable on the GPU): each storm reads the place the last left several times, and
   * without this the GPU program's expressions grow with every storm (the trap JB6 met in stirred-folds-gpu.ts).
   */
  hold?(a: S): S;
}

/** A storm as the per-pixel sum takes it. */
export interface TurnerOf<S> {
  c: V3<S>;
  r_m: S;
  k: S;
  s: S;
}
/** The storms taken in turn, each moving the place the last left: a list, or the GPU's loop over its uniforms. */
export type TurnersOf<S> = TurnerOf<S>[] | ((q: V3<S>, body: (q: V3<S>, t: TurnerOf<S>) => V3<S>) => V3<S>);

/** One storm's part in a frame's fold, fixed for every pixel: its centre at its moment, radius, turn factor and moment. */
export interface FoldTurner {
  /** Unit vector to its centre at the middle of its time within the window (the kernel's frame: x to 0°, z north). */
  c: V3<number>;
  r_m: number;
  /** −(direction of time) × seconds acted × peak wind / radius: the angle, radians, times the profile at x. */
  k: number;
  /** Seconds from the key's date to the storm's moment (negative when carrying back from a later key). */
  s: number;
}

/** Seconds a storm acts at full strength within days [t0, t1]: sin² over its life when it rises and falls, else the overlap. */
export function stormActs(st: CarryStorm, t0: number, t1: number): number {
  const a = Math.max(st.born, t0);
  const b = Math.min(st.ends, t1);
  if (!(b > a)) return 0;
  if (!st.rises_and_falls) return (b - a) * DAY_S;
  const L = st.ends - st.born;
  if (!(L > 0)) return 0;
  const F = (t: number) => 0.5 * (t - st.born) - (L / (4 * Math.PI)) * Math.sin((2 * Math.PI * (t - st.born)) / L);
  return (F(b) - F(a)) * DAY_S;
}

const unit = (lat: number, lon: number): V3<number> => [Math.cos(lat / DEG) * Math.cos(lon / DEG), Math.cos(lat / DEG) * Math.sin(lon / DEG), Math.sin(lat / DEG)];

/**
 * The storms' parts in carrying a key picture from its date by `age_s` (positive: the clock is past the key, carried
 * forward; negative: the key is ahead, carried back), in the order the per-pixel sum takes them: the reverse of their
 * order in time (latest born first going forward from the key, as the kernel undoes them; earliest first going back).
 * At most `most` of them, the largest circulation first; slots past the count are empty (k = 0).
 */
export function foldTurners(flow: FlowTable, age_s: number, most = FOLD_TURNERS): FoldTurner[] {
  const key = flow.day;
  const now = key + age_s / DAY_S;
  const [t0, t1] = age_s >= 0 ? [key, now] : [now, key];
  const dirn = age_s >= 0 ? 1 : -1;
  const live = flow.storms
    .map((st, i) => ({ st, i, acted: stormActs(st, t0, t1) }))
    .filter((x) => x.acted > 0 && x.st.size_km > 0 && x.st.strength > 0)
    .sort((a, b) => b.st.strength * b.st.size_km - a.st.strength * a.st.size_km || a.i - b.i)
    .slice(0, most)
    // The table's order is latest born first (kernel `formations::turners`).
    .sort((a, b) => (a.i - b.i) * dirn);
  return live.map(({ st, acted }) => {
    const tm = 0.5 * (Math.max(st.born, t0) + Math.min(st.ends, t1));
    const lat = st.lat_deg + (st.drift_lat_deg_d ?? 0) * (tm - st.day_ref);
    const lon = st.lon_deg + st.drift_deg_d * (tm - st.day_ref);
    const r = 0.5 * st.size_km * 1000;
    const h = st.lat_deg >= 0 ? 1 : -1;
    // The physical turn, anticlockwise from above positive: a cyclone (sense +1) turns with the spin in its hemisphere.
    const v = st.sense * h * flow.turn * st.strength;
    // Carrying forward from the key undoes nothing: the picture at the key was here, and the storm turns it on, so a
    // place now is found by turning back (−); carrying back from a later key, by turning on (+).
    return { c: unit(lat, lon), r_m: r, k: (-dirn * acted * v) / r, s: (tm - key) * DAY_S };
  });
}

/** The low deck's eastward wind at a latitude, m/s, from the table (by degree, as the kernel samples it). */
export function flowWind(flow: FlowTable, lat: number): number {
  const u = flow.u_m_s;
  const x = Math.min(Math.max((lat + 90) / flow.u_step_deg, 0), u.length - 1);
  const k = Math.min(Math.floor(x), u.length - 2);
  return u[k]! + (u[k + 1]! - u[k]!) * (x - k);
}

/**
 * Each deck's eastward wind along each row of a picture `height` rows tall (row 0 at the south), RGBA rows (R the low
 * deck, G the middle, B the high): the flow's low wind, rising by `layer_rise` a deck (the kernel's zonal cell).
 */
export function flowRows(flow: FlowTable, height: number): Float32Array {
  const out = new Float32Array(height * 4);
  for (let j = 0; j < height; j++) {
    const u = flowWind(flow, -90 + (180 * (j + 0.5)) / height);
    for (let k = 0; k < 3; k++) out[j * 4 + k] = u * (1 + flow.layer_rise * k);
  }
  return out;
}

/** `p` turned about the polar axis by `th` radians (east positive). */
function rotZ<S>(o: FoldOps<S>, p: V3<S>, th: S): V3<S> {
  const c = o.cos(th);
  const s = o.sin(th);
  return [o.sub(o.mul(p[0], c), o.mul(p[1], s)), o.add(o.mul(p[0], s), o.mul(p[1], c)), p[2]];
}

/**
 * Where the cloud at direction `p` was on the key's date, `age_s` before (negative: after): back along its row by
 * `rate(z)` (the row's eastward turn, rad/s, at the place's z = sin latitude), then turned about each storm in turn, then
 * on along its new row. `turners` come from `foldTurners` for the same age; an empty slot (k = 0) changes nothing.
 * Written once over `FoldOps`: plain numbers on the processor, TSL nodes on the GPU.
 */
export function foldPlace<S>(o: FoldOps<S>, p: V3<S>, age_s: S, turners: TurnersOf<S>, rate: (z: S) => S, radius_m: S): V3<S> {
  const hold = (v: V3<S>): V3<S> => (o.hold ? [o.hold(v[0]), o.hold(v[1]), o.hold(v[2])] : v);
  const start = hold(rotZ(o, p, o.mul(o.sub(o.k(0), rate(p[2])), age_s)));
  const turn = (q: V3<S>, t: TurnerOf<S>): V3<S> => {
    const pa = hold(rotZ(o, q, o.mul(rate(q[2]), t.s)));
    const dot = o.min(o.max(o.add(o.add(o.mul(pa[0], t.c[0]), o.mul(pa[1], t.c[1])), o.mul(pa[2], t.c[2])), o.k(-1)), o.k(1));
    const x = o.div(o.mul(o.acos(dot), radius_m), t.r_m);
    // The carrying's vortex (kernel `turn_rate`): peak wind at one radius, quintic taper from 2.5 to 3 radii.
    const tt = o.min(o.max(o.mul(o.sub(o.k(FOLD_REACH), x), o.k(2)), o.k(0)), o.k(1));
    const w = o.mul(o.mul(o.mul(tt, tt), tt), o.add(o.k(10), o.mul(tt, o.sub(o.mul(o.k(6), tt), o.k(15)))));
    const dw = o.div(o.mul(o.k(60), o.mul(o.mul(tt, tt), o.mul(o.sub(o.k(1), tt), o.sub(o.k(1), tt)))), o.max(x, o.k(1e-4)));
    const g = o.mul(o.exp(o.mul(o.k(0.5), o.sub(o.k(1), o.mul(x, x)))), o.add(w, dw));
    const ang = o.mul(t.k, g);
    // Rodrigues about the storm's axis: right-handed about the outward axis, anticlockwise from above.
    const co = o.cos(ang);
    const si = o.sin(ang);
    const d = o.add(o.add(o.mul(pa[0], t.c[0]), o.mul(pa[1], t.c[1])), o.mul(pa[2], t.c[2]));
    const cr: V3<S> = [o.sub(o.mul(t.c[1], pa[2]), o.mul(t.c[2], pa[1])), o.sub(o.mul(t.c[2], pa[0]), o.mul(t.c[0], pa[2])), o.sub(o.mul(t.c[0], pa[1]), o.mul(t.c[1], pa[0]))];
    const one = o.sub(o.k(1), co);
    const turned = hold([0, 1, 2].map((i) => o.add(o.add(o.mul(pa[i]!, co), o.mul(cr[i]!, si)), o.mul(o.mul(t.c[i]!, d), one))) as V3<S>);
    return hold(rotZ(o, turned, o.mul(o.sub(o.k(0), rate(turned[2])), t.s)));
  };
  return typeof turners === "function" ? turners(start, turn) : turners.reduce(turn, start);
}

/** Plain numbers for `foldPlace`. */
export const FOLD_NUM: FoldOps<number> = {
  k: (v) => v,
  add: (a, b) => a + b,
  sub: (a, b) => a - b,
  mul: (a, b) => a * b,
  div: (a, b) => a / b,
  floor: Math.floor,
  abs: Math.abs,
  min: Math.min,
  max: Math.max,
  step: (e, x) => (x < e ? 0 : 1),
  sqrt: Math.sqrt,
  sin: Math.sin,
  cos: Math.cos,
  exp: Math.exp,
  log: Math.log,
  acos: Math.acos,
};

/** The row's eastward turn, rad/s, at z = sin latitude, for the low deck of `flow` (the processor's `rate`). */
export const flowRate = (flow: FlowTable) => (z: number) => {
  const lat = Math.asin(Math.min(1, Math.max(-1, z))) * DEG;
  return flowWind(flow, lat) / (flow.radius_m * Math.max(Math.cos(lat / DEG), 0.02));
};

/** On the processor: where the cloud at `lat`, `lon` was on the key's date, `age_s` before. Degrees. */
export function carriedFrom(flow: FlowTable, lat: number, lon: number, age_s: number): [number, number] {
  const t = foldTurners(flow, age_s);
  const p = foldPlace(FOLD_NUM, unit(lat, lon), age_s, t, flowRate(flow), flow.radius_m);
  return [Math.asin(Math.min(1, Math.max(-1, p[2]))) * DEG, Math.atan2(p[1], p[0]) * DEG];
}
