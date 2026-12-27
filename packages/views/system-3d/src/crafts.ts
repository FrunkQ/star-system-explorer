// The campaign's own craft beside their world in True (UR8): what the chart hands this view of each, and what a frame
// of the drawing needs of it (renderer space-built.ts has the sums).
import { hangs, MAX_DRAWN_RPM, spaceLight, stood, turning, usualBerth, type GpuBuilt, type SpaceModel, type Standing, type Stands, type Triad } from "../../../renderer/src/index.ts";

type V3 = [number, number, number];

/** A craft in orbit at the date shown: where it is about its world, from the kernel (`ships_at` `near`), and its build. */
export interface CraftHere extends Standing {
  name: string;
  words: string;
  /** The world it circles. */
  with: string;
  /** Null while its build is read, or when it has none. */
  model: SpaceModel | null;
  /** Its build's x, y and z, once it is stood (`standing`). */
  axes?: Triad;
  /** On a line with another (AT2): which carrier's, and for the held one its ends and what the two turn about, from their world. */
  tie?: string;
  line?: Stands["line"];
  /** On its way in to one it will turn with (AT3). */
  joins?: Stands["joins"];
}

/** One that nothing holds and nothing points: it turns if its state does, or hangs. */
const axesFree = (c: CraftHere, turned_s: number): Triad => {
  const { r_m, v_m_s } = c.near;
  return c.model?.pose?.spin ? turning(c.model.pose.spin, r_m, v_m_s, turned_s) : hangs(c.model?.across_m ?? [1, 1, 1], r_m, v_m_s);
};

/**
 * Each craft where it is and turned as it is, `turned_s` into the picture's run: one held by another at its place on it
 * (AT1), two on a line about the centre of mass they share (AT2). Its state's spin wins over a heading that does not turn, and gives way to one that does (AT3) and to a pair's. `rate`: how fast
 * the clock runs. A pair's turn is on the clock's own time, since that is where it goes when it is let go; past the
 * rate an eye can follow it is drawn at that rate instead, as a design's own spin is.
 */
export function standing(crafts: readonly CraftHere[], turned_s: number, rate = 0): readonly CraftHere[] {
  const tied = new Set(crafts.flatMap((c) => (c.held?.line ? [c.held.on] : [])));
  const by = stood(
    crafts.map((c) => (c.heading && !c.heading.turn && !tied.has(c.id) && c.model?.pose?.spin ? { ...c, heading: undefined } : c)),
    (c) => axesFree(c, turned_s),
    (on, c) => (on.model && c.model ? usualBerth(on.model, c.model) : null),
    (hz) => (hz * rate * 60 > MAX_DRAWN_RPM ? (turned_s * MAX_DRAWN_RPM) / 60 : undefined),
  );
  return crafts.map((c) => {
    const s = by.get(c.id)!;
    const tie = c.held?.line ? c.held.on : tied.has(c.id) ? c.id : undefined;
    return { ...c, near: { ...c.near, r_m: s.r_m }, axes: s.axes, ...(tie ? { tie } : {}), ...(s.line ? { line: s.line } : {}), ...(s.joins ? { joins: s.joins } : {}) };
  });
}
const apart = (a: Readonly<V3>, b: Readonly<V3>) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** How many times their own two sizes apart one coming in begins to draw the camera back to hold both, and how many when it does. */
const NEARING = [6, 1.3] as const;
/**
 * What the camera goes round beside a craft, and how far it reaches: the craft, or the two of a pair about the point
 * they turn about. One coming in to be a pair is held by itself while far, then both are, so nothing jumps as they meet.
 */
export function besideOf(c: CraftHere, all: readonly CraftHere[]): { at_m: V3; reach_m: number } {
  const alone = { at_m: c.near.r_m, reach_m: c.model?.radius_m ?? 1 };
  const about = (o: V3, two: readonly CraftHere[]) => ({ at_m: o, reach_m: Math.max(...two.map((x) => apart(x.near.r_m, o) + x.model!.radius_m)) });
  const held = c.line ? c : all.find((x) => x.line && x.tie === c.id);
  if (held?.line) {
    const both = all.filter((x) => x.tie === held.tie && x.model);
    return both.length ? about(held.line.about, both) : alone;
  }
  const comes = c.joins ? c : all.find((x) => x.joins?.on === c.id);
  const on = comes && all.find((x) => x.id === comes.joins!.on);
  if (!comes?.model || !on?.model) return alone;
  const far = apart(comes.near.r_m, on.near.r_m) / (comes.model.radius_m + on.model.radius_m);
  const k = Math.min(1, Math.max(0, (NEARING[0] - far) / (NEARING[0] - NEARING[1])));
  if (k === 0) return alone;
  const both = about(comes.joins!.about, [comes, on]);
  const w = k * k * (3 - 2 * k);
  return { at_m: alone.at_m.map((x, i) => x + (both.at_m[i]! - x) * w) as V3, reach_m: alone.reach_m + (both.reach_m - alone.reach_m) * w };
}
export const NO_CRAFTS: readonly CraftHere[] = [];

/** How far out the camera may go from a craft before it is let go for the world again, in its own radii. */
export const VISIT_FAR = 80;
/** As near as it comes, in its own radii: clear of every part. */
export const VISIT_NEAR = 1.15;

/** One craft for the drawing. `turned_s`: how long the picture has run, for one that spins. `eye` is in the world's frame, in the drawing's units; `per_m` those units in a metre. */
export function craftDrawn(c: CraftHere, o: { eye: Readonly<V3>; per_m: number; radius_m: number; sun: V3; star_rad: number; albedo: V3; lux: number; t_s: number | null; turned_s: number }): GpuBuilt | null {
  if (!c.model) return null;
  const { r_m } = c.near;
  // A place about its world, from its middle in its own frame.
  const own = (p: Readonly<V3>): V3 => c.axes!.map((a) => a[0] * (p[0] - r_m[0]) + a[1] * (p[1] - r_m[1]) + a[2] * (p[2] - r_m[2])) as V3;
  return {
    id: c.id,
    model: c.model,
    rel: [r_m[0] * o.per_m - o.eye[0], r_m[1] * o.per_m - o.eye[1], r_m[2] * o.per_m - o.eye[2]],
    per_m: o.per_m,
    axes: c.axes ?? axesFree(c, o.turned_s),
    light: spaceLight(r_m, o.radius_m, o.sun, o.star_rad, o.albedo),
    lux: o.lux,
    sun: o.sun,
    down: [-r_m[0], -r_m[1], -r_m[2]],
    t_s: o.t_s,
    turned_s: o.turned_s,
    tie: c.tie,
    line: c.line && c.axes ? { from: own(c.line.ends[1]), to: own(c.line.ends[0]) } : undefined,
  };
}
