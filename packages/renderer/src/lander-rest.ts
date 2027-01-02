// How a landed craft rests on the ground it is drawn on (LR7). One mechanism for any lander on any world: its feet
// read the drawn ground (the caller's `ground`, the same heights the surface draws at that level of detail), its legs
// are equal springs, so it settles on the plane that shares its weight evenly between them (the least-squares plane
// through the ground under its feet), and each leg gives within its stroke so every pad touches where it can. It
// stands while its centre of mass is over its feet: the static tip angle is the slope at which the centre of mass,
// tilted with the craft, reaches the edge of the feet's polygon downhill. Nothing here depends on the world's
// gravity: a static rest on rigid ground tips at the same angle on any world (gravity sets the load, not the angle).
//
// The automatic touchdown looks before it settles: if the aimed spot is steeper than the craft is built to land on
// (a share of its tip angle, leaving room for touchdown motion), or a foot would hang, it sets down at the nearest
// spot within its divert reach that is fit, and says how far it moved and why; if none is, it takes the least bad.
// It never refuses a landing. Pure numbers; no three.js, so it runs in tests and on any seat.

import type { BellyShip } from "./belly-lander.ts";
import type { ShipMesh } from "./ship-mesh.ts";
import { standingShape } from "./solid-pieces.ts";
import { partToBuild, type PlacedPart } from "./ship-build.ts";
import { say } from "../../ui-contract/src/index.ts";

/** A craft's footing in its own frame, in units of its height: feet east and north (at heading 0, in order round). */
export interface LanderFooting {
  feet: readonly (readonly [number, number])[];
  /** The centre of mass's height above the pads. */
  com: number;
  /** How far each leg can give, up or down, from its rest length. 0: no legs (a hull standing on its tail, or on stiff legs). */
  stroke: number;
  /** Its feet are stiff legs of its own design, not its stern's rim. */
  on_legs?: boolean;
  /** It stands on feet of its own that do not give (a craft that lies along the ground). */
  own_feet?: true;
  /** Its legs are driven: each goes this far in and out to keep the craft level while it can, as `stroke` is in its height. */
  levels?: { in: number; out: number };
}

/** The stock lander's legs (surface-lander.ts builds them from these): radius, how far out the pads reach, pad size. */
export const STOCK_LEG = { r: 0.022, foot: 0.52, pad: 0.07 } as const;
/** Its engine's bell, shares of its height: the mouth's radius, and how high it stands over the pads (its flame starts there). */
export const STOCK_NOZZLE = { r: 0.104, up: 0.265 } as const;
/**
 * The stock lander's footing: four pads on the diagonals, its centre of mass a little under half its height (the
 * body and tanks from 0.3 to 0.62, the lighter cabin above), its legs giving a twentieth of its height each way
 * (fudge register, "The lander settles on the ground").
 */
export const STOCK_FOOTING: LanderFooting = {
  feet: [0, 1, 2, 3].map((i) => {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    return [Math.cos(a) * STOCK_LEG.foot, Math.sin(a) * STOCK_LEG.foot] as const;
  }),
  com: 0.45,
  stroke: 0.05,
};

/** Each leg's sole on a design that stands on its tail: its middle in the build, its width, and how long the leg is, metres. */
function soles(placed: readonly PlacedPart[]): { at: [number, number, number]; width_m: number; leg_m: number }[] {
  return placed.filter((q) => q.part.kind === "legs").map((q) => {
    const { solids, radius_m: r } = standingShape(q);
    const ends = (solids ?? []).map((b) => b.stations[0]!);
    const at = Math.min(...ends.map((s) => s.at));
    const corners = ends.filter((s) => s.at === at).flatMap((s) => s.corners);
    const mid = (k: 0 | 1) => (corners.length ? (corners.reduce((a, c) => a + c[k], 0) / corners.length) * r : 0);
    const wide = (k: 0 | 1) => (corners.length ? (Math.max(...corners.map((c) => c[k])) - Math.min(...corners.map((c) => c[k]))) * r : 0);
    // As wide as a round foot of the same spread.
    return { at: partToBuild(q, [ends.length ? at * q.part.shape.length_m : 0, mid(0), mid(1)]) as [number, number, number], width_m: Math.sqrt(wide(0) * wide(1)), leg_m: q.part.shape.length_m };
  });
}

/**
 * Where a design's own legs meet the ground when it stands on its tail, (y, z) in its build: the middle of each leg's
 * lowest outline. Null when it has fewer than three, or something else reaches lower than they do (it stands on that).
 */
export function tailFeet(placed: readonly PlacedPart[], lowest_m: number): [number, number][] | null {
  const feet = soles(placed).map((f) => f.at);
  return feet.length >= 3 && feet.every((f) => f[0] - lowest_m < 0.1) ? feet.map((f) => [f[1], f[2]]) : null;
}

/** The soles of the legs it stands on its tail on (LB1, the dents they leave): their mean width and the legs' length, metres. */
export function tailSole(placed: readonly PlacedPart[]): { width: number; leg: number } {
  const all = soles(placed);
  const mean = (f: (s: (typeof all)[number]) => number) => all.reduce((a, s) => a + f(s), 0) / Math.max(1, all.length);
  return { width: mean((s) => s.width_m), leg: mean((s) => s.leg_m) };
}

/**
 * A designed ship standing on its tail (LR6b): it rests on its own legs' feet (`tailFeet`), or with none on its
 * stern's rim, four points at the hull's half-width, with no legs to give; its centre of mass at the middle of its hull (fudge register, "The lander settles on the
 * ground": no mass distribution along the ship yet). Units are the ship's length, as the lander draws it.
 */
export function shipFooting(mesh: ShipMesh, belly?: BellyShip, feet?: readonly (readonly [number, number])[] | null): LanderFooting {
  if (belly) {
    // On its own feet, its middle between them; its hull's middle stands in for its centre of mass.
    const [lo, hi] = belly.landed.bounds;
    const H = hi[2] - lo[2];
    const mid = belly.feet.reduce((a, f) => a + f[0] / belly.feet.length, 0);
    const round = belly.feet.map((f) => [(f[0] - mid) / H, f[1] / H] as const).sort((a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]));
    return { feet: round, com: ((belly.hull[0][2] + belly.hull[1][2]) / 2 - lo[2]) / H, stroke: belly.legs ? Math.min(belly.legs.in_m, belly.legs.out_m) / H : 0, own_feet: true, ...(belly.legs ? { levels: { in: belly.legs.in_m / H, out: belly.legs.out_m / H } } : {}) };
  }
  const [lo, hi] = mesh.bounds;
  const len = hi[0] - lo[0];
  // One with nothing that counts as a hull (a rover let down by itself, a ball of bags) stands on all it is.
  const [hlo, hhi] = Number.isFinite(mesh.hull_bounds[0][0]) ? mesh.hull_bounds : mesh.bounds;
  const r = len > 0 ? Math.max(hhi[1] - hlo[1], hhi[2] - hlo[2]) / 2 / len : 0.1;
  const com = len > 0 ? ((hlo[0] + hhi[0]) / 2 - lo[0]) / len : 0.5;
  if (feet && len > 0) {
    const round = feet.map(([y, z]) => [y / len, z / len] as const).sort((a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]));
    return { feet: round, com, stroke: 0, on_legs: true };
  }
  return { feet: [0, 1, 2, 3].map((i) => [Math.cos((i * Math.PI) / 2) * r, Math.sin((i * Math.PI) / 2) * r] as const), com, stroke: 0 };
}

/** How a craft rests at one spot. Heights in the site's metres; the craft's origin is its pads' plane at its centre. */
export interface LanderRest {
  at_m: [number, number];
  /** The pads' plane's height at `at_m`, m (the drawn lander's origin). */
  base_m: number;
  /** The plane's rise per metre east and north. */
  slope: [number, number];
  /** Each foot's pad below the craft's own plane, m (+ a leg let out downhill, − a leg pushed in). */
  legs_m: number[];
  /** The widest gap under any pad once its leg is fully out, m (0: every foot touches). */
  hanging_m: number;
  /** Its tilt, and the tilt downhill at which it would tip, degrees. */
  tilt_deg: number;
  tip_deg: number;
  /** Its centre of mass is over its feet. */
  stands: boolean;
}

type Ground = (x: number, y: number) => number;

/** Where a craft's feet are in the site's metres (its feet turned by its heading and tilted with its plane). */
export function feetAt(f: LanderFooting, h_m: number, heading_deg: number, at: readonly [number, number], slope: readonly [number, number]): [number, number][] {
  const t = (-heading_deg * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  // A tilt carries a point (x, y, 0) onto the plane z = bx x + by y by the shortest turn: its xy shrink along the
  // slope by cos(tilt) (Rodrigues' turn of (0, 0, 1) to the plane's normal).
  const [bx, by] = slope;
  const g = Math.hypot(bx, by);
  const cosT = 1 / Math.sqrt(1 + g * g);
  const ux = g > 0 ? bx / g : 1;
  const uy = g > 0 ? by / g : 0;
  return f.feet.map(([fx, fy]) => {
    const x = (fx * c - fy * s) * h_m;
    const y = (fx * s + fy * c) * h_m;
    const along = x * ux + y * uy;
    const shrink = along * (cosT - 1);
    return [at[0] + x + ux * shrink, at[1] + y + uy * shrink];
  });
}

/** The least-squares plane z = c + bx (x − x0) + by (y − y0) through points (3 × 3 normal equations). */
function plane(pts: readonly [number, number, number][], x0: number, y0: number): { c: number; bx: number; by: number } {
  let n = 0, sx = 0, sy = 0, sz = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0;
  for (const [X, Y, z] of pts) {
    const x = X - x0;
    const y = Y - y0;
    n++, (sx += x), (sy += y), (sz += z), (sxx += x * x), (syy += y * y), (sxy += x * y), (sxz += x * z), (syz += y * z);
  }
  // Cramer's rule on [[n, sx, sy], [sx, sxx, sxy], [sy, sxy, syy]] · [c, bx, by] = [sz, sxz, syz].
  const det3 = (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  const D = det3(n, sx, sy, sx, sxx, sxy, sy, sxy, syy);
  if (!(Math.abs(D) > 1e-12)) return { c: n ? sz / n : 0, bx: 0, by: 0 };
  return {
    c: det3(sz, sx, sy, sxz, sxx, sxy, syz, sxy, syy) / D,
    bx: det3(n, sz, sy, sx, sxz, sxy, sy, syz, syy) / D,
    by: det3(n, sx, sz, sx, sxx, sxz, sy, sxy, syz) / D,
  };
}

/** The lowest plane through three of the points that has the centre inside them and no point above it; null: none. */
function tripod(pts: readonly [number, number, number][], x0: number, y0: number): { c: number; bx: number; by: number } | null {
  let best: { c: number; bx: number; by: number } | null = null;
  const n = pts.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      for (let k = j + 1; k < n; k++) {
        const tri = [pts[i]!, pts[j]!, pts[k]!];
        const cross = (a: readonly number[], b: readonly number[]) => (b[0]! - a[0]!) * (y0 - a[1]!) - (b[1]! - a[1]!) * (x0 - a[0]!);
        const c1 = cross(tri[0]!, tri[1]!);
        const c2 = cross(tri[1]!, tri[2]!);
        const c3 = cross(tri[2]!, tri[0]!);
        const e = 1e-9;
        if (!((c1 >= -e && c2 >= -e && c3 >= -e) || (c1 <= e && c2 <= e && c3 <= e))) continue;
        const q = plane(tri, x0, y0);
        if (pts.some(([x, y, z]) => z > q.c + q.bx * (x - x0) + q.by * (y - y0) + 1e-6)) continue;
        if (!best || q.c < best.c) best = q;
      }
  return best;
}

/** How far from the centre the feet's polygon reaches along a direction (u a unit vector, in the craft's plane). */
function reach(feet: readonly (readonly [number, number])[], ux: number, uy: number): number {
  let best = Infinity;
  for (let i = 0; i < feet.length; i++) {
    const [ax, ay] = feet[i]!;
    const [bx, by] = feet[(i + 1) % feet.length]!;
    const ex = bx - ax;
    const ey = by - ay;
    // s u = a + t e: solve by 2 × 2 cross products.
    const den = ux * ey - uy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const s = (ax * ey - ay * ex) / den;
    const t = (ax * uy - ay * ux) / den;
    if (s > 0 && t >= -1e-9 && t <= 1 + 1e-9) best = Math.min(best, s);
  }
  return Number.isFinite(best) ? best : 0;
}

/**
 * How a craft on driven legs stands over points of ground: the least of their plane's slope at which every leg still
 * reaches, and the height nearest its legs' usual length. Null when no lean up to the whole slope lets them all reach.
 */
function levelled(pts: readonly [number, number, number][], p: { c: number; bx: number; by: number }, x0: number, y0: number, inM: number, outM: number): { c: number; bx: number; by: number } | null {
  const over = (k: number) => pts.map(([x, y, z]) => z - k * (p.bx * (x - x0) + p.by * (y - y0)));
  const reaches = (k: number) => Math.max(...over(k)) - Math.min(...over(k)) <= inM + outM;
  if (!reaches(1)) return null;
  let [lo, hi] = [0, reaches(0) ? 0 : 1];
  for (let i = 0; i < 30 && hi > 0; i++) {
    const k = (lo + hi) / 2;
    if (reaches(k)) hi = k;
    else lo = k;
  }
  const at = over(hi);
  return { c: Math.max(Math.max(...at) - inM, Math.min(Math.min(...at) + outM, at.reduce((a, z) => a + z / at.length, 0))), bx: hi * p.bx, by: hi * p.by };
}

/**
 * Settle a craft `h_m` high at a spot on the drawn ground. `lean_m`: how much further than usual each driven leg is told to
 * reach (a craft that kneels, or tips its ramp to the ground); it then leans with the ground instead of keeping level.
 */
export function settle(f: LanderFooting, h_m: number, heading_deg: number, at: readonly [number, number], ground: Ground, lean_m?: readonly number[] | null): LanderRest {
  let slope: [number, number] = [0, 0];
  let pts: [number, number, number][] = [];
  let p = { c: 0, bx: 0, by: 0 };
  // Twice: the tilt moves the feet a little along the slope, so the ground is read again where they now stand.
  for (let pass = 0; pass < 2; pass++) {
    pts = feetAt(f, h_m, heading_deg, at, slope).map(([x, y]) => [x, y, ground(x, y)]);
    if (pts.some((q) => !Number.isFinite(q[2]))) pts = pts.map(([x, y, z]) => [x, y, Number.isFinite(z) ? z : ground(at[0], at[1])]);
    p = plane(lean_m && f.levels ? pts.map(([x, y, z], i) => [x, y, z + (lean_m[i] ?? 0)]) : pts, at[0], at[1]);
    slope = [p.bx, p.by];
  }
  const leans = !!(lean_m && f.levels);
  const level = f.levels && !leans && levelled(pts, p, at[0], at[1], f.levels.in * h_m, f.levels.out * h_m);
  if (level) p = level;
  const S = level || leans ? Math.max(f.levels!.in, f.levels!.out) * h_m : f.stroke * h_m;
  // A leg whose pad cannot reach the ground carries no load: the craft settles on the others (while three remain).
  if (S > 0 && !level && !leans) {
    let on = pts.slice();
    while (on.length > 3) {
      const q = plane(on, at[0], at[1]);
      let worst = -1;
      let gap = S;
      on.forEach(([x, y, z], i) => {
        const d = q.c + q.bx * (x - at[0]) + q.by * (y - at[1]) - z;
        if (d > gap) (gap = d), (worst = i);
      });
      if (worst < 0) break;
      on = on.filter((_, i) => i !== worst);
      p = plane(on, at[0], at[1]);
    }
  }
  // No legs to give (a hull on its tail): a rigid base rocks onto three of its points, the lowest-standing tripod
  // that holds its centre and keeps every other point on or over the ground.
  if (S === 0 && pts.length > 3) {
    const tri = tripod(pts, at[0], at[1]);
    if (tri) p = tri;
  }
  const onPlane = (x: number, y: number) => p.c + p.bx * (x - at[0]) + p.by * (y - at[1]);
  // A pad whose ground stands higher than its leg can give lifts the whole craft by the rest.
  let lift = 0;
  for (const [x, y, z] of pts) lift = Math.max(lift, z - onPlane(x, y) - S);
  const base = p.c + lift;
  let hanging = 0;
  const legs = pts.map(([x, y, z]) => {
    const e = z - (onPlane(x, y) + lift);
    if (-e > S) hanging = Math.max(hanging, -e - S);
    return -Math.max(-S, Math.min(S, e));
  });
  const g = Math.hypot(p.bx, p.by);
  const tilt = (Math.atan(g) * 180) / Math.PI;
  // Downhill in the craft's own frame (the feet's polygon is in its frame, turned by its heading).
  const t = (heading_deg * Math.PI) / 180;
  const dx = g > 0 ? -p.bx / g : 1;
  const dy = g > 0 ? -p.by / g : 0;
  const ux = dx * Math.cos(t) - dy * Math.sin(t);
  const uy = dx * Math.sin(t) + dy * Math.cos(t);
  const tip = (Math.atan2(reach(f.feet, ux, uy), Math.max(1e-6, f.com)) * 180) / Math.PI;
  return { at_m: [at[0], at[1]], base_m: base, slope: [p.bx, p.by], legs_m: legs, hanging_m: hanging, tilt_deg: tilt, tip_deg: tip, stands: tilt < tip };
}

/** The automatic touchdown's choice of where to set down: the rest there, the aimed spot's, and how far it moved. */
export interface Touchdown {
  rest: LanderRest;
  aimed: LanderRest;
  moved_m: number;
  /** The rest is fit to land on (within the landing share of its tip angle, no foot hanging). */
  fit: boolean;
  /** Every pad on the ground at the rest, and at the aimed spot (always for a rigid base, which rocks on three). */
  down: boolean;
  aimed_down: boolean;
  /** Something already stands on the aimed spot. */
  aimed_taken?: boolean;
  /** It has legs that give, stiff ones, or feet of its own under a craft that lies along the ground (a rigid base stands on its tail). */
  legs: boolean | "stiff" | "feet";
  /** A boulder this high stood on the aimed spot, m. */
  boulder_m?: number;
  /** caution or danger once down (the kernel's hazard levels: danger over the limit, caution over 75% of it). */
  level: "ok" | "caution" | "danger";
}

/** What a craft is built to land on: the share of its tip angle, and how far it may divert, in its own heights. */
export interface TouchdownLimits {
  tilt_share: number;
  reach_heights: number;
}

/** A pad hanging by more than this share of the craft's height is a foot off the ground (a centimetre on a 2 m lander). */
const HANG_SHARE = 0.005;

/** A foot off the ground counts against a craft on legs; a rigid base always rocks on three points, so not against it. */
const hangs = (f: LanderFooting, r: LanderRest, h_m: number) => f.stroke > 0 && r.hanging_m > HANG_SHARE * h_m;
const fitOf = (f: LanderFooting, r: LanderRest, h_m: number, lim: TouchdownLimits) => r.stands && r.tilt_deg <= lim.tilt_share * r.tip_deg && !hangs(f, r, h_m);
/** How bad a rest is: its tilt over what it may land on, and its hanging feet, in one number (0 or less: fit). */
const badness = (f: LanderFooting, r: LanderRest, h_m: number, lim: TouchdownLimits) => r.tilt_deg / Math.max(1e-6, lim.tilt_share * r.tip_deg) + (f.stroke > 0 ? r.hanging_m / (HANG_SHARE * h_m) / 10 : 0);

/** The highest stone, m, that would foul a craft standing at a spot (0: none): higher than the room under it, inside its feet. */
export type Boulders = (at: readonly [number, number]) => number;

/** The highest a stone may stand under a craft, m: half the room under its nozzles, the rest for its legs' give and its tilt. */
export const stoneRoom = (nozzle_up_m: number): number => Math.max(LEAST_BOULDER_M, nozzle_up_m / 2);
/** A stone lower than this is stood on or rolled aside whatever the craft, m. */
const LEAST_BOULDER_M = 0.25;

/**
 * Where the automatic touchdown sets down: the aimed spot if fit, else the nearest fit spot on rings out to the
 * divert reach (twelve spokes, rings half a footprint apart), the flattest on the first ring that has one; else the
 * least bad spot seen. Never on a spot where something stands (`clear`), while there is another. Deterministic: the same ground gives the same spot on every seat.
 */
export function touchdown(f: LanderFooting, h_m: number, heading_deg: number, aim: readonly [number, number], ground: Ground, lim: TouchdownLimits, boulder: Boulders = () => 0, clear: (x: number, y: number) => boolean = () => true): Touchdown {
  const aimed = settle(f, h_m, heading_deg, aim, ground);
  const blocked = boulder(aimed.at_m);
  const taken = !clear(aim[0], aim[1]);
  const told = (rest: LanderRest, moved_m: number, fit: boolean): Touchdown => restedAt({ rest, aimed, moved_m, fit, ...(blocked > 0 ? { boulder_m: blocked } : {}), down: true, ...(taken ? { aimed_taken: true } : {}), aimed_down: !hangs(f, aimed, h_m), legs: f.stroke > 0 || (f.own_feet ? "feet" : f.on_legs ? "stiff" : false), level: "ok" }, f, rest, h_m, lim);
  if (!taken && !blocked && fitOf(f, aimed, h_m, lim)) return told(aimed, 0, true);
  const foot = Math.max(...f.feet.map(([x, y]) => Math.hypot(x, y))) * h_m;
  const reachM = lim.reach_heights * h_m;
  // Rings half a footprint apart, at most 24 of them (a long ship's reach is many footprints).
  const step = Math.max(0.5, foot / 2, reachM / 24);
  let worst = aimed;
  // A boulder under it is worse than any slope it can stand on.
  let worstBad = taken ? Infinity : badness(f, aimed, h_m, lim) + (blocked > 0 ? 1 : 0);
  for (let ring = 1; ring * step <= reachM + 1e-9; ring++) {
    let best: LanderRest | null = null;
    for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6;
      const at: [number, number] = [aim[0] + ring * step * Math.sin(a), aim[1] + ring * step * Math.cos(a)];
      if (!clear(...at)) continue;
      const r = settle(f, h_m, heading_deg, at, ground);
      // Off the drawn ground (past the patch): not a place to go.
      if (!Number.isFinite(r.base_m) || !Number.isFinite(r.tilt_deg)) continue;
      const fit = fitOf(f, r, h_m, lim);
      const bad = badness(f, r, h_m, lim);
      if (!(fit && (!best || r.tilt_deg < best.tilt_deg)) && bad >= worstBad) continue;
      const stone = boulder(r.at_m) > 0;
      if (fit && !stone && (!best || r.tilt_deg < best.tilt_deg)) best = r;
      const b = bad + (stone ? 1 : 0);
      if (b < worstBad) (worstBad = b), (worst = r);
    }
    if (best) return told(best, ring * step, true);
  }
  const moved = Math.hypot(worst.at_m[0] - aim[0], worst.at_m[1] - aim[1]);
  return told(worst, moved, false);
}

/**
 * Whether a chosen spot may be kept as the things standing here change: nothing stands within `reach_m` of it, or no
 * thing came or went since it was chosen among `then` of them (so a spot that was the best to be had is not chosen again
 * every frame).
 */
export function spotClear(at: readonly number[] | undefined, reach_m: number, things: readonly { x: number; y: number; r: number }[], then: number): boolean {
  return things.length === then || !at || things.every((o) => Math.hypot(o.x - at[0]!, o.y - at[1]!) > o.r + reach_m);
}

/**
 * A touchdown with the craft settled afresh at its spot (the drawn ground there sharpened or coarsened): the same choice
 * of spot, judged on how it rests now.
 */
export function restedAt(t: Touchdown, f: LanderFooting, rest: LanderRest, h_m: number, lim: TouchdownLimits): Touchdown {
  const limit = lim.tilt_share * rest.tip_deg;
  const level = !rest.stands || rest.tilt_deg > limit || hangs(f, rest, h_m) ? "danger" : rest.tilt_deg > 0.75 * limit ? "caution" : "ok";
  return { ...t, rest, down: !hangs(f, rest, h_m), level };
}

/** The words for where it set down (Land's line under the walk pad), or "" when it came down where aimed on fit ground. */
export function touchdownWords(t: Touchdown): string {
  // A tenth of a degree is flat to a person: under it the sums only leave their own rounding.
  const deg = (v: number) => say(((Math.abs(v) < 0.05 ? 0 : v) * Math.PI) / 180, "angle", undefined, { sig: 2 }).text;
  const feet = !t.legs ? "on its tail" : t.legs === "feet" ? "on its feet" : t.legs === "stiff" ? "on its legs" : t.down ? "every foot down" : "a foot off the ground";
  if (t.moved_m > 0) {
    const [dx, dy] = [t.rest.at_m[0] - t.aimed.at_m[0], t.rest.at_m[1] - t.aimed.at_m[1]];
    const dir = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"][Math.round(((Math.atan2(dx, dy) * 180) / Math.PI + 360) / 45) % 8];
    if (t.aimed_taken) return `Set down ${say(t.moved_m, "length", undefined, { sig: 2 }).text} ${dir} of the aim, as something stands there; here ${deg(t.rest.tilt_deg)}, ${feet}${t.fit ? "" : ", the best within reach"}.`;
    const why = t.boulder_m ? `a boulder ${say(t.boulder_m, "length", undefined, { sig: 2 }).text} high stood there` : t.aimed.stands ? `the aimed spot sloped ${deg(t.aimed.tilt_deg)}${t.aimed_down ? "" : " with a foot hanging"}` : `it would have tipped over on the aimed spot (${deg(t.aimed.tilt_deg)})`;
    return `Hazardous ground: set down ${say(t.moved_m, "length", undefined, { sig: 2 }).text} ${dir} of the aim, as ${why}; here ${deg(t.rest.tilt_deg)}, ${feet}${t.fit ? "" : ", the best within reach"}.`;
  }
  if (t.level === "ok") return "";
  return `${t.level === "danger" ? "Hazardous ground" : "Sloping ground"}: standing at ${deg(t.rest.tilt_deg)} (tips at ${deg(t.rest.tip_deg)}), ${feet}.`;
}
