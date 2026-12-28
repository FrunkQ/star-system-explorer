// The surfaces of a megastructure, in metres (MY1; design SSE4-megastructure-shipyard-design.md 5). Every shape SSE4 builds
// at this size is a line or an arc turned about an axis, so there is one kind of surface: a sheet, a band of it. A ball is
// sheets of latitude, so its districts and seams run round it and up it as a builder would lay them, and no cube shows
// through. What is carved into a hull is sheets too, turned about its own axis: a sunk dish, a harbour mouth, a dock trench.
//
// A place on a sheet is worked out from one near it by the angles between them (gpu-hull.ts), never from the middle of the
// structure, so a bolt a hundred thousand kilometres from it is as steady as one beside it. Here all is in whole precision.
import { sharesOf, MAX_CARVED, type HullFeature, type Worn } from "./hull-dress.ts";
import { unit24, placeHash } from "./place-noise.ts";

export type V3 = [number, number, number];
export const dot = (a: Readonly<V3>, b: Readonly<V3>): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Readonly<V3>, b: Readonly<V3>): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const plus = (a: Readonly<V3>, b: Readonly<V3>, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const unit = (a: Readonly<V3>): V3 => {
  const n = Math.hypot(...a) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};

/**
 * A worked-out shape, metres, its axis along z. `bare`: foil, mirror or collector, which carries plates and seams and nothing
 * that stands on it. A band with no `floor` leaves its inner face to be drawn as ground. A swarm is many small things and a tether a line, so neither is a hull.
 */
export type HullShape =
  | { type: "ball"; radius_m: number }
  | { type: "cylinder"; radius_m: number; length_m: number }
  | { type: "band"; radius_m: number; width_m: number; wall_m: number; thick_m: number; floor?: boolean }
  | { type: "torus"; ring_m: number; tube_m: number }
  | { type: "disc"; radius_m: number; hole_m?: number; thick_m: number; bare?: boolean }
  // A ball's skin alone, all of it or a part: between two heights (degrees up from its middle) and so much of the way round.
  | { type: "shell"; radius_m: number; thick_m: number; from_deg?: number; to_deg?: number; round_deg?: number; bare?: boolean };

/** The line or arc a sheet is turned from: how far from the axis, and along it. */
export type Profile = { arc: true; rc: number; zc: number; a: number; f0: number; f1: number } | { arc: false; r0: number; z0: number; r1: number; z1: number };

export interface Sheet {
  /** Its place in the list: part of every key on it. */
  id: number;
  face: string;
  origin: V3;
  x: V3;
  y: V3;
  z: V3;
  /** The turn it covers, radians. */
  from: number;
  to: number;
  profile: Profile;
  /** 1 where the way out is away from the axis (or the arc's middle), -1 where it is towards it. */
  side: 1 | -1;
  /** Squares round it at level 0, and a square's side, metres. */
  round: number;
  root_m: number;
  /** The level whose squares are plots, and a plot's side, metres. */
  plot_level: number;
  plot_m: number;
  upTo: number[];
  /** How the hull falls away under the horizon here, metres: 0 where it does not. */
  horizon_m: number;
  /** The carved place it is part of (an index into `carved`), or -1. */
  part: number;
  /** Smooth: a dish's bowl and the lips of what is carved carry no blocks. */
  smooth: boolean;
}

/** A place cut out of the hull. */
export interface Hole {
  kind: "round" | "slot";
  /** The middle of a round one's rim; the middle of the ring a slot is cut along. */
  c: V3;
  /** The way out of a round one; the axis of a slot's ring. */
  n: V3;
  /** A round one's radius, or half a slot's width, metres. */
  half: number;
  /** A slot's middle along its ring, and the cosine of half its length (-1: all the way round). */
  mid: V3;
  cos: number;
  /** How far from its ring's axis a slot's lip is. */
  lip: number;
}
export interface Hull {
  sheets: Sheet[];
  carved: Hole[];
  /** The ball round it all, metres. */
  radius_m: number;
  /** Features that cannot be cut into this shape, and why. */
  refused: string[];
}

/** A plot is about this wide, metres. */
export const PLOT_M = 3000;
const X: V3 = [1, 0, 0];
const Y: V3 = [0, 1, 0];
const Z: V3 = [0, 0, 1];
const TURN = 2 * Math.PI;
const RAD = Math.PI / 180;

const long = (p: Profile): number => (p.arc ? p.a * Math.abs(p.f1 - p.f0) : Math.hypot(p.r1 - p.r0, p.z1 - p.z0));
/** Along a profile, 0 to 1: how far from the axis, how far along it, and the two parts of its direction. */
export function along(p: Profile, v: number): { r: number; z: number; dr: number; dz: number } {
  if (!p.arc) return { r: p.r0 + (p.r1 - p.r0) * v, z: p.z0 + (p.z1 - p.z0) * v, dr: p.r1 - p.r0, dz: p.z1 - p.z0 };
  const f = p.f0 + (p.f1 - p.f0) * v;
  const [c, s] = [Math.cos(f), Math.sin(f)];
  const w = p.a * (p.f1 - p.f0);
  return { r: p.rc + p.a * c, z: p.zc + p.a * s, dr: -s * w, dz: c * w };
}

/** A place on a sheet and its directions: `u` along the turn and `v` along the profile, each 0 to 1; `t` and `b` in metres a whole sheet. */
export interface Stand {
  p: V3;
  n: V3;
  t: V3;
  b: V3;
  rhat: V3;
  r: number;
}
export function standAt(s: Sheet, u: number, v: number): Stand {
  const a = s.from + (s.to - s.from) * u;
  const [c, d] = [Math.cos(a), Math.sin(a)];
  const rhat = plus([s.x[0] * c, s.x[1] * c, s.x[2] * c], s.y, d);
  const that = cross(s.z, rhat);
  const q = along(s.profile, v);
  const p = plus(plus(s.origin, rhat, q.r), s.z, q.z);
  const b = plus([rhat[0] * q.dr, rhat[1] * q.dr, rhat[2] * q.dr], s.z, q.dz);
  const w = q.r * (s.to - s.from);
  const k = s.side / (Math.hypot(q.dr, q.dz) || 1);
  // Out: the turn's direction crossed with the profile's.
  return { p, n: plus([rhat[0] * q.dz * k, rhat[1] * q.dz * k, rhat[2] * q.dz * k], s.z, -q.dr * k), t: [that[0] * w, that[1] * w, that[2] * w], b, rhat, r: q.r };
}

/** Cuts a run from `a` to `b` where its distance from the axis (`r`) says: no piece longer than `most`, nor than its own distance out. */
function cuts(a: number, b: number, r: (v: number) => number, most: number, least: number): [number, number][] {
  const out: [number, number][] = [];
  const all = b - a;
  let at = a;
  while (at < b - 1e-9 * all) {
    let step = most;
    for (let i = 0; i < 6; i++) step = Math.max(least, Math.min(most, 0.6 * Math.max(r(at), r(Math.min(b, at + step)))));
    // The last piece takes what little is left.
    const to = b - at - step < 0.4 * step ? b : at + step;
    out.push([at, to]);
    at = to;
  }
  return out;
}

type Frame = Pick<Sheet, "origin" | "x" | "y" | "z">;
type Made = Omit<Sheet, "id" | "round" | "root_m" | "plot_level" | "plot_m">;
function sheetOf(m: Made): Omit<Sheet, "id"> {
  const root_m = long(m.profile);
  const middle = along(m.profile, 0.5).r * (m.to - m.from);
  const round = Math.max(m.to - m.from > 6 ? 6 : 1, Math.round(middle / root_m));
  const plot_level = Math.max(0, Math.round(Math.log2(root_m / PLOT_M)));
  return { ...m, round, root_m, plot_level, plot_m: root_m / 2 ** plot_level };
}

/** A frame whose z is `n`. */
function facing(n: V3, origin: V3): Frame {
  const x = unit(cross(Math.abs(n[2]) < 0.9 ? Z : X, n));
  return { origin, x, y: cross(n, x), z: n };
}

/** What a dressed shape is made of. */
export function hullOf(shape: HullShape, w: Worn, features: readonly HullFeature[]): Hull {
  const made: Omit<Sheet, "id">[] = [];
  const refused: string[] = [];
  const main: Frame = { origin: [0, 0, 0], x: X, y: Y, z: Z };
  const add = (face: string, f: Frame, profile: Profile, side: 1 | -1, o: Partial<Made> & { polar?: number } = {}) => {
    const { polar = 0, ...rest } = o;
    made.push(sheetOf({ face, ...f, from: 0, to: TURN, profile, side, upTo: sharesOf(w, polar, (o.part ?? -1) >= 0), horizon_m: 0, part: -1, smooth: false, ...rest }));
  };
  /** A straight run, cut so that no square on it is much longer than wide. */
  const line = (face: string, f: Frame, r0: number, z0: number, r1: number, z1: number, side: 1 | -1, o: Partial<Made> = {}, most = Infinity) => {
    const all = Math.hypot(r1 - r0, z1 - z0);
    if (!(all > 0)) return;
    // From the outside in, so the smallest pieces are by the axis.
    const inward = r1 < r0;
    const at = (d: number): [number, number] => [r0 + ((r1 - r0) * d) / all, z0 + ((z1 - z0) * d) / all];
    const r = (d: number) => at(d)[0];
    const big = Math.max(r0, r1);
    const pieces = inward || r0 === r1 ? cuts(0, all, r, Math.min(most, big * 0.36), big * 0.012) : cuts(0, all, (d) => r(all - d), Math.min(most, big * 0.36), big * 0.012).map(([a, b]): [number, number] => [all - b, all - a]);
    for (const [a, b] of pieces) {
      const [p, q] = [at(a), at(b)];
      add(face, f, { arc: false, r0: p[0], z0: p[1], r1: q[0], z1: q[1] }, side, o);
    }
  };
  /** A ball's skin between two heights, degrees, in bands of it. */
  const skin = (face: string, R: number, side: 1 | -1, low: number, high: number, o: Partial<Made>) => {
    // No seam runs round the middle: the widest band sits astride it.
    const edges = [8, 24, 40, 55, 67.5, 77, 83.5, 87.5, 90];
    const lat = [low, ...[...edges.map((e) => -e).reverse(), ...edges].filter((e) => e > low + 0.5 && e < high - 0.5), high];
    for (let i = 0; i + 1 < lat.length; i++) {
      const [f0, f1] = [lat[i]! * RAD, lat[i + 1]! * RAD];
      add(face, main, { arc: true, rc: 0, zc: 0, a: R, f0, f1 }, side, { polar: Math.abs(Math.sin((f0 + f1) / 2)) ** 3, ...o, smooth: o.smooth || lat[i]! <= -90 || lat[i + 1]! >= 90 });
    }
  };
  let radius_m = 0;
  if (shape.type === "ball") {
    radius_m = shape.radius_m;
    skin("hull", radius_m, 1, -90, 90, { horizon_m: radius_m });
  } else if (shape.type === "shell") {
    const R = (radius_m = shape.radius_m);
    const [low, high, all] = [shape.from_deg ?? -90, shape.to_deg ?? 90, Math.min(360, shape.round_deg ?? 360)];
    const t = Math.min(shape.thick_m, R / 4);
    const o = { smooth: shape.bare === true, to: all * RAD };
    skin("hull", R, 1, low, high, { ...o, horizon_m: R });
    skin("inside", R - t, -1, low, high, o);
    // Where it stops, its thickness shows.
    const at = (deg: number, r: number): [number, number] => [r * Math.cos(deg * RAD), r * Math.sin(deg * RAD)];
    if (high < 90) line("rim", main, ...at(high, R), ...at(high, R - t), 1, o);
    if (low > -90) line("rim", main, ...at(low, R - t), ...at(low, R), 1, o);
    if (all < 360)
      for (const end of [0, 1]) {
        const x: V3 = [Math.cos(end * all * RAD), Math.sin(end * all * RAD), 0];
        const z: V3 = end ? [-x[1], x[0], 0] : [x[1], -x[0], 0];
        line("rim", { origin: [0, 0, 0], x, y: cross(z, x), z }, R, 0, R - t, 0, 1, { smooth: o.smooth, from: (end ? -high : low) * RAD, to: (end ? -low : high) * RAD });
      }
  } else if (shape.type === "cylinder") {
    const [R, h] = [shape.radius_m, shape.length_m / 2];
    radius_m = Math.hypot(R, h);
    line("wall", main, R, -h, R, h, 1, { horizon_m: R });
    line("north", main, R, h, 0, h, 1);
    line("south", main, 0, -h, R, -h, 1);
  } else if (shape.type === "band") {
    const [R, h] = [shape.radius_m, shape.width_m / 2];
    const [out, top] = [R + shape.thick_m, R - shape.wall_m];
    radius_m = Math.hypot(out, h);
    const t = Math.min(shape.thick_m, h / 4);
    line("outside", main, out, -h, out, h, 1, { horizon_m: out });
    line("rim", main, out, h, top, h, 1);
    line("rim", main, top, -h, out, -h, 1);
    if (shape.floor !== false) line("inside", main, R, -h + t, R, h - t, -1);
    line("inside", main, R, h - t, top, h - t, -1);
    line("inside", main, top, -h + t, R, -h + t, -1);
    line("rim", main, top, h, top, h - t, 1);
    line("rim", main, top, -h + t, top, -h, 1);
  } else if (shape.type === "torus") {
    radius_m = shape.ring_m + shape.tube_m;
    const n = 8;
    for (let i = 0; i < n; i++) add("hull", main, { arc: true, rc: shape.ring_m, zc: 0, a: shape.tube_m, f0: ((i - 0.5) / n) * TURN, f1: ((i + 0.5) / n) * TURN }, 1, { horizon_m: shape.tube_m });
  } else {
    const [R, h, t] = [shape.radius_m, shape.hole_m ?? 0, shape.thick_m / 2];
    radius_m = Math.hypot(R, t);
    const o = { smooth: shape.bare === true };
    line("top", main, R, t, h, t, 1, o);
    line("bottom", main, h, -t, R, -t, 1, o);
    line("rim", main, R, -t, R, t, 1, o);
    if (h > 0) line("rim", main, h, t, h, -t, 1, o);
  }

  const carved: Hole[] = [];
  const place = (f: HullFeature): { p: V3; n: V3; t: V3; b: V3; fall: number } | null => {
    const [u, v] = f.at;
    const a = u * TURN;
    const r: V3 = [Math.cos(a), Math.sin(a), 0];
    const t: V3 = [-r[1], r[0], 0];
    if (shape.type === "ball" && f.sheet === "hull") {
      const l = Math.asin(2 * v - 1);
      const n = plus([r[0] * Math.cos(l), r[1] * Math.cos(l), 0], Z, Math.sin(l));
      return { p: plus([0, 0, 0], n, shape.radius_m), n, t, b: cross(n, t), fall: shape.radius_m };
    }
    if (shape.type === "cylinder" && f.sheet === "wall") return { p: plus(plus([0, 0, 0], r, shape.radius_m), Z, (v - 0.5) * shape.length_m), n: r, t, b: Z, fall: shape.radius_m };
    if (shape.type === "torus" && f.sheet === "hull" && Math.abs(v - 0.5) < 1e-9) return { p: plus([0, 0, 0], r, shape.ring_m + shape.tube_m), n: r, t, b: Z, fall: shape.tube_m };
    if (shape.type === "disc" && f.sheet === "top") return { p: plus(plus([0, 0, 0], r, v * shape.radius_m), Z, shape.thick_m / 2), n: Z, t, b: cross(Z, t), fall: 0 };
    return null;
  };
  for (const f of features) {
    const at = place(f);
    if (!at) (refused.push(`${f.id}: nothing is carved there on a ${shape.type}`), undefined);
    if (!at) continue;
    if (carved.length >= MAX_CARVED) {
      refused.push(`${f.id}: at most ${MAX_CARVED} carved features`);
      continue;
    }
    const part = carved.length;
    if (f.kind === "trench") {
      const all = f.long_deg ?? 360;
      const turn = ((f.turn_deg ?? 0) * Math.PI) / 180;
      const [half, lip] = [f.size_m / 2, shape.type === "disc" ? 0 : dot(at.p, at.n)];
      // Along the hull: a great ring of a ball at any slant, or straight round a cylinder or a ring.
      const n = plus([at.b[0] * Math.cos(turn), at.b[1] * Math.cos(turn), at.b[2] * Math.cos(turn)], at.t, -Math.sin(turn));
      if (!(lip > 0) || (shape.type !== "ball" && Math.abs(Math.sin(turn)) > 1e-6)) {
        refused.push(`${f.id}: a trench runs round a ball, or straight round a cylinder or a ring`);
        continue;
      }
      const deep = Math.min(f.depth_m ?? f.size_m * 0.7, lip * 0.3);
      const c = shape.type === "ball" ? ([0, 0, 0] as V3) : plus([0, 0, 0], Z, at.p[2]);
      const x = at.n;
      const frame: Frame = { origin: c, x, y: cross(n, x), z: n };
      const h = (all / 360) * Math.PI;
      const whole = all >= 360;
      const o = { part, from: whole ? 0 : -h, to: whole ? TURN : h };
      carved.push({ kind: "slot", c, n, half, mid: x, cos: whole ? -1 : Math.cos(h), lip });
      const [rim, wide] = [Math.min(0.12 * f.size_m, 220), 0.3 * f.size_m];
      line("trench", frame, lip - deep, -half, lip - deep, half, 1, o);
      line("trench", frame, lip - deep, half, lip + rim, half, 1, o);
      line("trench", frame, lip + rim, -half, lip - deep, -half, 1, o);
      const smooth = { ...o, smooth: true };
      line("lip", frame, lip + rim, half, lip + rim, half + wide, 1, smooth);
      line("lip", frame, lip + rim, half + wide, lip - wide * 0.3, half + wide, 1, smooth);
      line("lip", frame, lip + rim, -half - wide, lip + rim, -half, 1, smooth);
      line("lip", frame, lip - wide * 0.3, -half - wide, lip + rim, -half - wide, 1, smooth);
      // A trench that stops has a wall across each end: flat, so turned about an axis very far away.
      if (!whole)
        for (const end of [-1, 1]) {
          const th = h * end;
          const rhat = plus([x[0] * Math.cos(th), x[1] * Math.cos(th), x[2] * Math.cos(th)], frame.y, Math.sin(th));
          const that = cross(n, rhat);
          const far = 1e4 * f.size_m;
          // It looks back into the trench.
          const out: V3 = [-that[0] * end, -that[1] * end, -that[2] * end];
          const axis = rhat;
          const y = cross(axis, out);
          const turn_ = half / far;
          made.push(sheetOf({ face: "trench", origin: plus(c, out, -far), x: out, y, z: axis, from: -turn_, to: turn_, profile: { arc: false, r0: far, z0: lip - deep, r1: far, z1: lip + rim }, side: 1, upTo: sharesOf(w, 0, true), horizon_m: 0, part, smooth: false }));
        }
      continue;
    }
    const a = f.size_m / 2;
    if (at.fall > 0 && a > 0.7 * at.fall) {
      refused.push(`${f.id}: too wide for this hull`);
      continue;
    }
    // The rim is a flat ring; on a ball it lies a little under the hull's own height there.
    const sag = at.fall > 0 ? at.fall - Math.sqrt(at.fall ** 2 - a * a) : 0;
    const c = plus(at.p, at.n, -sag);
    const frame = facing(at.n, c);
    carved.push({ kind: "round", c, n: at.n, half: a, mid: at.n, cos: -1, lip: 0 });
    const o = { part };
    const wide = Math.min(0.1 * a, 1500);
    const rim = Math.min(0.02 * a, 260);
    const outer = a + wide;
    const drop = at.fall > 0 ? Math.sqrt(at.fall ** 2 - a * a) - Math.sqrt(at.fall ** 2 - outer * outer) : 0;
    const smooth = { ...o, smooth: true };
    line("lip", frame, outer, rim, a, rim, 1, smooth);
    line("lip", frame, outer, -drop - rim, outer, rim, 1, smooth);
    if (f.kind === "dish") {
      const deep = Math.min(f.depth_m ?? 0.3 * a, 0.9 * a);
      const rho = (a * a + deep * deep) / (2 * deep);
      const zc = rho - deep;
      line("lip", frame, a, rim, a, 0, 1, smooth);
      const f1 = Math.asin(-zc / rho);
      const hub = 0.07 * a;
      const f0 = -Math.acos(hub / rho);
      const rows = cuts(0, f1 - f0, (d) => Math.cos(f1 - d), 0.2 * (f1 - f0), 0.03 * (f1 - f0));
      for (const [d0, d1] of rows) add("dish", frame, { arc: true, rc: 0, zc, a: rho, f0: f1 - d1, f1: f1 - d0 }, -1, smooth);
      // The feed is a low boss in the middle: struts over the bowl would lay their shadows across the hull.
      const foot = zc - Math.sqrt(rho * rho - hub * hub);
      const top = foot + 0.35 * deep;
      line("feed", frame, hub, foot - 0.02 * deep, hub * 0.8, top, 1, o);
      line("feed", frame, hub * 0.8, top, 0, top, 1, smooth);
    } else {
      const deep = f.depth_m ?? 1.6 * a;
      line("mouth", frame, a, rim, a, -deep, 1, o);
      line("mouth", frame, a, -deep, 0, -deep, 1, o);
    }
  }
  return { sheets: made.map((s, id) => ({ ...s, id })), carved, radius_m, refused };
}

/** Whether a disc of hull `reach` metres round `p` meets a carved place. */
export function meets(holes: readonly Hole[], p: Readonly<V3>, reach: number): boolean {
  return holes.some((h) => {
    const d = plus(p, h.c, -1);
    if (h.kind === "round") return Math.hypot(...d) < h.half + reach;
    const off = dot(d, h.n);
    if (Math.abs(off) > h.half + reach) return false;
    if (h.cos <= -1) return true;
    const flat = plus(d, h.n, -off);
    const r = Math.hypot(...flat);
    return Math.acos(Math.max(-1, Math.min(1, dot(flat, h.mid) / r))) < Math.acos(h.cos) + reach / r;
  });
}

/** The carved features a style usually has, placed by the seed: a dish well off the middle, trenches at a slant, a mouth at the pole. */
export function usualFeatures(shape: HullShape, w: Worn): HullFeature[] {
  const u = (n: number) => unit24(placeHash(w.seed, 0x6665, n));
  const out: HullFeature[] = [];
  const { dish = 0, mouth = 0, trench = 0 } = w.style.usual;
  if (shape.type === "ball") {
    const R = shape.radius_m;
    const lon = u(1);
    // About 25 to 40 degrees below the middle, so it is nobody else's station.
    if (dish) out.push({ id: "dish", kind: "dish", sheet: "hull", at: [lon, (1 - Math.sin(0.42 + 0.28 * u(2))) / 2], size_m: R * (0.46 + 0.16 * u(3)) });
    if (mouth) out.push({ id: "mouth", kind: "mouth", sheet: "hull", at: [0, 1], size_m: R * (0.2 + 0.08 * u(4)) });
    // Each trench is drawn again until it keeps clear of what is already there.
    for (let i = 0; i < trench; i++)
      for (let go = 0; go < 24; go++) {
        const [n, north] = [100 * (i + 1) + 10 * go, i % 2 === 0];
        const f: HullFeature = { id: `trench-${i + 1}`, kind: "trench", sheet: "hull", at: [u(n), north ? 0.6 + 0.16 * u(n + 1) : 0.36 + 0.14 * u(n + 1)], size_m: Math.min(R * (0.014 + 0.012 * u(n + 2)), 4000), long_deg: 50 + 70 * u(n + 3), turn_deg: (u(n + 4) < 0.5 ? 1 : -1) * (10 + 28 * u(n + 5)) };
        const { carved } = hullOf(shape, w, [...out, f]);
        const mine = carved.at(-1)!;
        const y = cross(mine.n, mine.mid);
        const half = Math.acos(mine.cos);
        const clear = Array.from({ length: 49 }, (_, k) => ((k - 24) / 24) * half).every((t) => !meets(carved.slice(0, -1), plus([mine.mid[0] * Math.cos(t) * R, mine.mid[1] * Math.cos(t) * R, mine.mid[2] * Math.cos(t) * R], y, Math.sin(t) * R), R * 0.07));
        if (!clear) continue;
        out.push(f);
        break;
      }
  } else if (shape.type === "cylinder") {
    for (let i = 0; i < Math.min(2, trench); i++) out.push({ id: `trench-${i + 1}`, kind: "trench", sheet: "wall", at: [0, i ? 0.9 : 0.1], size_m: Math.min(shape.length_m * 0.025, 4000) });
  } else if (shape.type === "torus" && trench) out.push({ id: "trench-1", kind: "trench", sheet: "hull", at: [0, 0.5], size_m: Math.min(shape.tube_m * 0.06, 4000) });
  return out;
}
