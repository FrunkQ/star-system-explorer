// Groundworks: ground someone dug out or filled in, laid over the world's own heights. The record keeps each as a line
// of points, a width, and either metres added or a level to bring the ground to (kernel `groundworks_in`). The world's
// ground is never changed: a work is one more term over it, in the order the works were made, so taking one away gives
// back what was there, and only the nodes under it are worked out again.
//
// The sum is the kernel's (crates/sse-record/src/groundlay.rs): only +, x, / and square root on directions worked out
// once per work. `tests/fixtures/groundworks.json` holds both to the same numbers.

import type { GroundShape } from "../../ui-contract/src/index.ts";

type V3 = [number, number, number];

export type { GroundShape };

interface Work {
  shape: GroundShape;
  points: V3[];
  middle: V3;
  reach2: number;
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (a: V3): V3 => {
  const l = Math.sqrt(dot(a, a));
  return [a[0] / l, a[1] / l, a[2] / l];
};
const dirOf = (lat: number, lon: number): V3 => {
  const la = (lat * Math.PI) / 180;
  const lo = (lon * Math.PI) / 180;
  return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
};

function workOf(shape: GroundShape, radius_m: number): Work {
  const points = shape.line.map(([la, lo]) => dirOf(la, lo));
  const sum: V3 = [0, 0, 0];
  for (const p of points) for (let k = 0; k < 3; k++) sum[k]! += p[k]!;
  // Points that cancel out (a line round the whole world) have no middle: every point then asks the line itself.
  const whole = dot(sum, sum) < 1e-6;
  const middle = whole ? points[0]! : unit(sum);
  let far = 0;
  for (const p of points) far = Math.max(far, Math.sqrt(dot(sub(p, middle), sub(p, middle))));
  const reach = far + ((shape.ruts_m ?? 0) / 2 + shape.half_width_m + shape.side_m) / radius_m;
  return { shape, points, middle, reach2: whole ? 4 : reach * reach };
}

/** How much of a work's change reaches a point (0 to 1), and where along its line that is: the point before, and how far on to the next. */
function reachOf(w: Work, d: V3, radius_m: number): [share: number, at: number, along: number] {
  const from = sub(d, w.middle);
  if (dot(from, from) > w.reach2) return [0, 0, 0];
  const apart = w.shape.ruts_m;
  const [off, at, along] = apart !== undefined ? [rutOff(w, d, (0.5 * apart) / radius_m), 0, 0] : nearestOf(w, d);
  const past = off * radius_m - w.shape.half_width_m;
  if (past > 0 && past >= w.shape.side_m) return [0, 0, 0];
  const x = past <= 0 ? 1 : 1 - past / w.shape.side_m;
  return [x * x * (3 - 2 * x), at, along];
}

/** How far a point is from a work's line, in radii, and where along it: the point before, and how far on to the next. */
function nearestOf(w: Work, d: V3): [off: number, at: number, along: number] {
  const ps = w.points;
  let best = Infinity;
  let at = 0;
  let along = 0;
  // Spots stand alone: each point is a run of no length.
  const joined = w.shape.spots ? 0 : 1;
  for (let k = 0; k < Math.max(ps.length, 1 + joined) - joined; k++) {
    const a = ps[k]!;
    const ab = sub(ps[k + joined] ?? a, a);
    const l2 = dot(ab, ab);
    const t = l2 > 0 ? Math.min(1, Math.max(0, dot(sub(d, a), ab) / l2)) : 0;
    const e = sub(d, unit([a[0] + t * ab[0], a[1] + t * ab[1], a[2] + t * ab[2]]));
    const e2 = dot(e, e);
    if (e2 < best) ((best = e2), (at = k), (along = t));
  }
  return [Math.sqrt(best), at, along];
}

/**
 * How far a point is from the middle of the nearest of a pair of ruts, each `out` to one side of the line, in radii.
 * Where the line crosses itself every run's ruts count; past its ends there are none, and round the outside of a corner
 * they bend.
 */
function rutOff(w: Work, d: V3, out: number): number {
  const ps = w.points;
  let best = Infinity;
  // How far the run before went past its own end, for a corner's outside.
  let before = -1;
  for (let k = 0; k < ps.length - 1; k++) {
    const a = ps[k]!;
    const ab = sub(ps[k + 1]!, a);
    const l2 = dot(ab, ab);
    if (l2 <= 0) continue;
    const t = dot(sub(d, a), ab) / l2;
    const corner = t < 0 && before > 1;
    before = t;
    if (t > 1 || (t < 0 && !corner)) continue;
    const e = sub(d, corner ? a : unit([a[0] + t * ab[0], a[1] + t * ab[1], a[2] + t * ab[2]]));
    best = Math.min(best, Math.abs(Math.sqrt(dot(e, e)) - out));
  }
  return best;
}

/** The metres a work changes ground standing at `h`. */
function changeOf(w: Work, d: V3, h: number, radius_m: number): number {
  // A hollow under the ground leaves the ground over it as it was (ground-dug.ts draws it).
  if (w.shape.under) return 0;
  const [share, at, along] = reachOf(w, d, radius_m);
  if (share <= 0) return 0;
  const s = w.shape;
  if ("by_m" in s.change) return share * s.change.by_m;
  const z = s.change.to_m;
  const a = z[at] ?? z[0]!;
  const b = z[at + 1] ?? a;
  const by = share * (a + along * (b - a) - h);
  return s.only === "dig" ? Math.min(by, 0) : s.only === "fill" ? Math.max(by, 0) : by;
}

/** A groundwork as drawn: `grown` where things grow on it again (passed off as natural); fresh ground is bare. */
export interface DrawnWork extends GroundShape {
  grown?: boolean;
}

/** A world's groundworks, ready to lay over its heights. */
export class GroundWorks {
  private readonly works: Work[];
  readonly shapes: readonly GroundShape[];
  readonly radius_m: number;
  constructor(shapes: readonly GroundShape[], radius_m: number) {
    this.shapes = shapes;
    this.radius_m = radius_m;
    this.works = shapes.filter((s) => s.line.length).map((s) => workOf(s, radius_m));
  }

  get count(): number {
    return this.works.length;
  }

  /** The ground at a direction once every work is laid over its own height, m. */
  over(d: V3, h: number): number {
    let z = h;
    for (const w of this.works) z += changeOf(w, d, z, this.radius_m);
    return z;
  }

  /** The most any work's change reaches a point, 0 to 1. */
  share(d: V3): number {
    return this.works.reduce((most, w) => Math.max(most, reachOf(w, d, this.radius_m)[0]), 0);
  }

  /** How far a point is from the nearest work's middle line, m (infinite where there is none). */
  off(d: V3): number {
    return this.works.reduce((least, w) => Math.min(least, nearestOf(w, d)[0] * this.radius_m), Infinity);
  }

  /** What each work that reaches the point did there, in the order made: its place in the list and the metres it added or took. */
  at(d: V3, h: number): { work: number; by_m: number }[] {
    const out: { work: number; by_m: number }[] = [];
    let z = h;
    this.works.forEach((w, work) => {
      const by_m = changeOf(w, d, z, this.radius_m);
      if (by_m !== 0) (out.push({ work, by_m }), (z += by_m));
    });
    return out;
  }

  /** The works that can reach within `r_m` of a point: the only ones a tile or a window there need lay. */
  near(d: V3, r_m: number): GroundWorks {
    const pick = this.works.filter((w) => {
      const e = sub(d, w.middle);
      return Math.sqrt(dot(e, e)) <= Math.sqrt(w.reach2) + r_m / this.radius_m;
    });
    return pick.length === this.works.length ? this : new GroundWorks(pick.map((w) => w.shape), this.radius_m);
  }
}

/** The widest loose stone swept away this far from a work's middle, m (`GroundShape.sweeps`). */
export function stoneSwept(s: NonNullable<GroundShape["sweeps"]>, off_m: number): number {
  return off_m <= s.out_m ? s.stone_m : (s.stone_m * s.out_m * s.out_m) / (off_m * off_m);
}

/** How far out a work still changes the ground, or the stones on it, m. */
export function workReach(s: GroundShape, least_stone_m: number): number {
  const w = s.sweeps;
  return Math.max((s.ruts_m ?? 0) / 2 + s.half_width_m + s.side_m, w && w.stone_m > least_stone_m ? w.out_m * Math.sqrt(w.stone_m / least_stone_m) : 0);
}

/** The whole width a work changes, m (one rut's, of tracks): what a drawn level must be able to show. */
export function workWidth(s: GroundShape): number {
  return 2 * s.half_width_m + s.side_m;
}

/** Two shapes that lay the same ground. */
export function sameShape(a: DrawnWork, b: DrawnWork): boolean {
  return a === b || JSON.stringify([a.line, a.half_width_m, a.side_m, a.change, a.only, a.under, !!a.spots, a.sweeps, a.ruts_m, !!a.grown]) === JSON.stringify([b.line, b.half_width_m, b.side_m, b.change, b.only, b.under, !!b.spots, b.sweeps, b.ruts_m, !!b.grown]);
}

/** The works that differ between two lists: laying the ground again under these alone gives the second. */
export function changedShapes(was: readonly DrawnWork[], now: readonly DrawnWork[]): DrawnWork[] {
  let i = 0;
  while (i < was.length && i < now.length && sameShape(was[i]!, now[i]!)) i++;
  let k = 0;
  while (k < was.length - i && k < now.length - i && sameShape(was[was.length - 1 - k]!, now[now.length - 1 - k]!)) k++;
  return [...was.slice(i, was.length - k), ...now.slice(i, now.length - k)];
}

/**
 * How much ground a work moves, m³, dug and filled, by walking a grid of points over it. `ground` is the height before it
 * (with the works made earlier already laid), or undefined where it cannot be read; `points` is about how many are read.
 */
export function rockMoved(shape: GroundShape, radius_m: number, ground: (d: V3) => number | undefined, points = 4000): { dug_m3: number; filled_m3: number } {
  const w = workOf(shape, radius_m);
  const up = w.middle;
  const east = unit(Math.abs(up[2]) < 0.99 ? [-up[1], up[0], 0] : [0, -up[2], up[1]]);
  const north: V3 = [up[1] * east[2] - up[2] * east[1], up[2] * east[0] - up[0] * east[2], up[0] * east[1] - up[1] * east[0]];
  const pad = ((shape.ruts_m ?? 0) / 2 + shape.half_width_m + shape.side_m) / radius_m;
  const xs = w.points.map((p) => dot(p, east));
  const ys = w.points.map((p) => dot(p, north));
  const [x0, x1, y0, y1] = [Math.min(...xs) - pad, Math.max(...xs) + pad, Math.min(...ys) - pad, Math.max(...ys) + pad];
  const step = Math.sqrt(((x1 - x0) * (y1 - y0)) / points);
  const cell = step * step * radius_m * radius_m;
  let dug = 0;
  let filled = 0;
  for (let y = y0 + step / 2; y < y1; y += step)
    for (let x = x0 + step / 2; x < x1; x += step) {
      const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
      const d: V3 = [x * east[0] + y * north[0] + z * up[0], x * east[1] + y * north[1] + z * up[1], x * east[2] + y * north[2] + z * up[2]];
      const h = ground(d);
      if (h === undefined) continue;
      const by = changeOf(w, d, h, radius_m);
      if (by < 0) dug -= by;
      else filled += by;
    }
  return { dug_m3: dug * cell, filled_m3: filled * cell };
}
