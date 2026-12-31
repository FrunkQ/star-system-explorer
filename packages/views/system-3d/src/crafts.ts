// The campaign's own craft beside their world in True (UR8): what the chart hands this view of each, and what a frame
// of the drawing needs of it (renderer space-built.ts has the sums).
import type { ShipBroken } from "../../../ui-contract/src/index.ts";
import { brokenDrawn, brokenModel, CALM, carriedOn, FacePlay, hangs, MAX_DRAWN_RPM, spaceLight, stood, turning, usualBerth, type FacePose, type GpuBuilt, type SpaceModel, type Standing, type Stands, type Triad, cross, type SpaceLight } from "../../../renderer/src/index.ts";

type V3 = [number, number, number];

/** A craft in orbit at the date shown: where it is about its world, from the kernel (`ships_at` `near`), and its build. */
export interface CraftHere extends Standing {
  name: string;
  words: string;
  /** The world it circles, or is still beside on its way; its star ("star" as read) once it is clear of them. */
  with: string;
  /** Between the stars: `with` is then the place it is at, and no body. */
  open?: boolean;
  /** It is on its way somewhere, not going round. */
  course?: boolean;
  /** Where the kernel has it `after_s` later, about the same world, when it is on its way by then or was at the date shown. */
  then?: { r_m: V3; v_m_s: V3; after_s: number } | undefined;
  /** Its engines burn at the date shown: how hard, and the way they push it (`ships_at` `burn`). */
  burn?: { throttle: number; along: V3 } | undefined;
  /** Null while its build is read, or when it has none. */
  model: SpaceModel | null;
  /** The expression its face should wear (SF1); null or absent: calm. */
  feels?: FacePose | null;
  /** Its build's x, y and z, once it is stood (`standing`). */
  axes?: Triad;
  /** On a line with another (AT2): which carrier's, and for the held one its ends and what the two turn about, from their world. */
  tie?: string;
  line?: Stands["line"];
  /** On its way in to one it will turn with (AT3). */
  joins?: Stands["joins"];
  /** Broken up (DS1), as it was when read. */
  broken?: ShipBroken | undefined;
}

/** A way square to `along`, on the side `r` is, whichever way that is. */
const aside = (r: V3, along: V3): V3 => {
  const n = cross(r, along);
  return Math.hypot(...n) > 1e-6 * Math.hypot(...r) ? n : cross(Math.abs(along[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], along);
};
/** One that nothing holds and nothing points: it turns if its state does, or hangs. */
const axesFree = (c: CraftHere, turned_s: number): Triad => {
  const { r: r_m, v: v_m_s } = c.way ?? { r: c.near.r_m, v: c.near.v_m_s };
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
  const eye = (hz: number) => (hz * rate * 60 > MAX_DRAWN_RPM ? (turned_s * MAX_DRAWN_RPM) / 60 : undefined);
  const free = (c: CraftHere) => axesFree(c, turned_s);
  // One told which way to face keeps the side it had uppermost while it burns: only its nose is the engines' to point.
  const side = (c: CraftHere): V3 | null => {
    const y = c.heading ? stood([c], free, () => null, eye).get(c.id)!.axes[1] : null;
    return y && Math.hypot(...cross(y, c.burn!.along)) > 1e-3 ? [y[0], y[1], y[2]] : null;
  };
  const by = stood(
    // Its engines push it the way it is told to go, so while they burn its nose points there whatever it is told to face;
    // one held by another, or on a line with it, stands as the two do.
    crafts.map((c) =>
      c.burn && !c.held && !tied.has(c.id)
        ? { ...c, heading: { of: "sky" as const, x: c.burn.along, y: side(c) ?? (c.way ? aside(c.way.r, c.burn.along) : cross(c.near.r_m, c.near.v_m_s)) } }
        : c.heading && !c.heading.turn && !tied.has(c.id) && c.model?.pose?.spin
          ? { ...c, heading: undefined }
          : c,
    ),
    free,
    (on, c) => (on.model && c.model ? usualBerth(on.model, c.model) : null),
    eye,
  );
  return crafts.map((c) => {
    const s = by.get(c.id)!;
    const tie = c.held?.line ? c.held.on : tied.has(c.id) ? c.id : undefined;
    return { ...c, near: { ...c.near, r_m: s.r_m }, axes: c.broken ? c.broken.axes : s.axes, ...(tie ? { tie } : {}), ...(s.line ? { line: s.line } : {}), ...(s.joins ? { joins: s.joins } : {}) };
  });
}
const apart = (a: Readonly<V3>, b: Readonly<V3>) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** How many times their own two sizes apart one coming in begins to draw the camera back to hold both, and how many when it does. */
const NEARING = [6, 1.3] as const;
/** How far the camera draws back from one that breaks up, in its own radii. */
const BROKEN_FAR = 25;
/**
 * What the camera goes round beside a craft, and how far it reaches: the craft, or the two of a pair about the point
 * they turn about. One coming in to be a pair is held by itself while far, then both are, so nothing jumps as they meet.
 */
export function besideOf(c: CraftHere, all: readonly CraftHere[]): { at_m: V3; reach_m: number } {
  // One broken up is held with its cloud as that grows: the camera draws back, up to a point.
  const r = c.model?.radius_m ?? 1;
  const alone = { at_m: c.near.r_m, reach_m: c.broken ? Math.min(BROKEN_FAR * r, r + 1.8 * c.broken.cloud.middle_m_s * (c.broken.after_s + (c.after_s ?? 0))) : r };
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

/** Room left round a craft as it is first seen, over its own reach: its nose clear of the view's buttons along the top. */
const VISIT_ROOM = 1.2;
/**
 * How far off the camera first stands from a craft that reaches `reach` from its middle: the whole of it in the part of
 * the picture nothing covers, whichever way it lies. `clear` is the lesser side of that part, a share of the picture's height.
 */
export const visitFrom = (reach: number, fovY: number, clear: number): number => (VISIT_ROOM * reach) / Math.sin(Math.atan(Math.tan(fovY / 2) * clear));

/** Each craft's face from moment to moment, kept while its page is. */
export class CraftFaces {
  #plays = new Map<string, FacePlay>();
  /** What to draw now. `t_s` null: the picture stands still, and so does the face. */
  at(c: CraftHere, t_s: number | null): GpuBuilt["face"] {
    if (!c.model?.face) return undefined;
    let p = this.#plays.get(c.id);
    if (!p) this.#plays.set(c.id, (p = new FacePlay(c.id)));
    return { pose: p.at(c.feels ?? CALM, t_s ?? 0, t_s === null) };
  }
}

const toward = (r: Readonly<V3>): V3 => [-r[0], -r[1], -r[2]];
type Place = { r_m: V3; v_m_s: V3 };
/** One on its way somewhere with only one reading of it, `dt_s` on: straight ahead at the speed it has. */
export const flownOn = (r: V3, v: V3, dt_s: number): Place => ({ r_m: [r[0] + v[0] * dt_s, r[1] + v[1] * dt_s, r[2] + v[2] * dt_s], v_m_s: v });

/** A push that begins or ends within this share of the time between two readings of its end is taken to run right through. */
const RIGHT_THROUGH = 1e-3;
/**
 * One on its way, `t_s` after the kernel had it at `a`, when it has it at `b` `span_s` later. The two places and speeds
 * say what push acted between them and when: a push all the way leaves it halfway behind where the new speed would have
 * put it, a late one (an engine lit) further back, an early one (an engine cut) less. So it moves under that push, off
 * and on as the kernel's own places say, and is at `b` at `b`'s time. Past either end it goes on as it was there.
 */
export function flownBetween(a: Place, b: Place, span_s: number, t_s: number): Place {
  const each = (f: (i: 0 | 1 | 2) => number): V3 => [f(0), f(1), f(2)];
  const dv = each((i) => b.v_m_s[i] - a.v_m_s[i]);
  const off = each((i) => b.r_m[i] - a.r_m[i] - a.v_m_s[i] * span_s);
  const dv2 = dv[0] ** 2 + dv[1] ** 2 + dv[2] ** 2;
  // How much of the way at the new speed's gain it has come: 1/2 for a push all the way through.
  const share = dv2 > 0 ? (off[0] * dv[0] + off[1] * dv[1] + off[2] * dv[2]) / (dv2 * span_s) : 0.5;
  // Two pushes against each other between the readings (a ship that turns over): taken as even, the rest eased in.
  const even = !(share >= 0 && share <= 1) || Math.abs(share - 0.5) < RIGHT_THROUGH;
  const from = even ? 0 : Math.max(0, 1 - 2 * share) * span_s;
  const to = even ? span_s : Math.min(1, 2 * (1 - share)) * span_s;
  // The share of the change in speed made by `t`, and the time it has then been gained over.
  const gained = (t: number): { k: number; s: number } => {
    const long = to - from;
    if (!(long > 0)) return t < from || (t === from && from === 0) ? { k: 0, s: 0 } : { k: 1, s: t - from };
    const on = Math.max(from > 0 ? 0 : -Infinity, Math.min(to < span_s ? long : Infinity, t - from));
    return { k: on / long, s: (on * on) / (2 * long) + (on / long) * (t - from - on) };
  };
  const [now, end] = [gained(t_s), gained(span_s)];
  // What the push does not account for (a pull that turns, a ship that turns over) is eased in between the two.
  const u = Math.min(1, Math.max(0, t_s / span_s));
  const w = u * u * (3 - 2 * u);
  return {
    r_m: each((i) => a.r_m[i] + a.v_m_s[i] * t_s + dv[i] * now.s + (off[i] - dv[i] * end.s) * w),
    v_m_s: each((i) => a.v_m_s[i] + dv[i] * now.k),
  };
}

/** Longest a stopped clock may stand from the second a craft was read for and still carry it on, seconds. */
const STOPPED_S = 1;
/**
 * A craft where it is `t_s` after it was read. `runs`: the clock does; stopped, it stands between two whole seconds at
 * the most, or the reading is another date's, still to be replaced.
 */
export function carried(c: CraftHere, t_s: number, runs: boolean): CraftHere {
  if (!runs && !(Math.abs(t_s) < STOPPED_S)) return c;
  const { r_m, v_m_s } = c.near;
  const near = c.then ? flownBetween(c.near, c.then, c.then.after_s, t_s) : c.course ? flownOn(r_m, v_m_s, t_s) : carriedOn(r_m, v_m_s, t_s);
  return { ...c, near, after_s: t_s };
}

/** One craft for the drawing. No `sun`: the thing at the centre is its star. `turned_s`: how long the picture has run, for one that spins. `eye` is in the world's frame, in the drawing's units; `per_m` those units in a metre. */
export function craftDrawn(c: CraftHere, o: { eye: Readonly<V3>; per_m: number; radius_m: number; sun: V3 | null; star_rad: number; albedo: V3; lux: number; t_s: number | null; turned_s: number; calm?: boolean; heat?: { star_k: number; full_w_m2: number; world_w_m2: number; grey?: boolean } | null; between?: { light: SpaceLight; sun: V3; down: V3 } | null; faces?: CraftFaces }): GpuBuilt | null {
  if (!c.model) return null;
  const { r_m } = c.near;
  // A place about its world, from its middle in its own frame.
  const own = (p: Readonly<V3>): V3 => c.axes!.map((a) => a[0] * (p[0] - r_m[0]) + a[1] * (p[1] - r_m[1]) + a[2] * (p[2] - r_m[2])) as V3;
  const sun = o.between?.sun ?? o.sun ?? toward(r_m);
  const light = o.between ? o.between.light : o.sun ? spaceLight(r_m, o.radius_m, sun, o.star_rad, o.albedo) : { star: 1, world: [0, 0, 0] as V3 };
  // In infrared its world warms it by its own heat besides what it throws back.
  const world = o.heat && o.sun && o.heat.full_w_m2 > 0 ? (o.heat.world_w_m2 / o.heat.full_w_m2) * (o.radius_m / Math.hypot(...r_m)) ** 2 : 0;
  const broken = c.broken ? brokenDrawn(c.model, c.broken, c.after_s ?? 0, o.calm) : undefined;
  return {
    id: c.id,
    model: c.broken ? brokenModel(c.model, c.broken) : c.model,
    broken,
    rel: [r_m[0] * o.per_m - o.eye[0], r_m[1] * o.per_m - o.eye[1], r_m[2] * o.per_m - o.eye[2]],
    per_m: o.per_m,
    axes: c.axes ?? axesFree(c, o.turned_s),
    light,
    ...(o.heat ? { heat: { star_k: o.heat.star_k, full_w_m2: o.heat.full_w_m2, world, ...(o.heat.grey ? { grey: true } : {}) } } : {}),
    lux: o.lux,
    sun,
    down: o.between?.down ?? toward(r_m),
    t_s: o.t_s,
    face: o.faces?.at(c, o.t_s),
    turned_s: o.turned_s,
    tie: c.tie,
    line: c.line && c.axes ? { from: own(c.line.ends[1]), to: own(c.line.ends[0]) } : undefined,
    ...(c.burn ? { burn: c.burn.throttle } : {}),
  };
}
