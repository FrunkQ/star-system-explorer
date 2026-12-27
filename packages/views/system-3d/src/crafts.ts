// The campaign's own craft beside their world in True (UR8): what the chart hands this view of each, and what a frame
// of the drawing needs of it (renderer space-built.ts has the sums).
import { cross, hangs, spaceLight, stood, turning, usualBerth, type GpuBuilt, type SpaceModel, type Standing, type Triad } from "../../../renderer/src/index.ts";

type V3 = [number, number, number];

/** A craft in orbit at the date shown: where it is about its world, from the kernel (`ships_at` `near`), and its build. */
export interface CraftHere extends Standing {
  name: string;
  words: string;
  /** The world it circles, or is still beside on its way; its star ("star" as read) once it is clear of them. */
  with: string;
  /** It is on its way somewhere, not going round. */
  course?: boolean;
  /** Its engines burn at the date shown: how hard, and the way they push it (`ships_at` `burn`). */
  burn?: { throttle: number; along: V3 } | undefined;
  /** Null while its build is read, or when it has none. */
  model: SpaceModel | null;
  /** Its build's x, y and z, once it is stood (`standing`). */
  axes?: Triad;
}

/** One that nothing holds and nothing points: it turns if its state does, or hangs. */
const axesFree = (c: CraftHere, turned_s: number): Triad => {
  const { r_m, v_m_s } = c.near;
  return c.model?.pose?.spin ? turning(c.model.pose.spin, r_m, v_m_s, turned_s) : hangs(c.model?.across_m ?? [1, 1, 1], r_m, v_m_s);
};

/** Each craft where it is and turned as it is, `turned_s` into the picture's run: one held by another at its place on it (AT1). A heading is let be while it spins. */
export function standing(crafts: readonly CraftHere[], turned_s: number): readonly CraftHere[] {
  const by = stood(
    // Its engines push it the way it is told to go, so while they burn its nose points there whatever it is told to face.
    crafts.map((c) => (c.burn ? { ...c, heading: { of: "sky" as const, x: c.burn.along, y: cross(c.near.r_m, c.near.v_m_s) } } : c.heading && c.model?.pose?.spin ? { ...c, heading: undefined } : c)),
    (c) => axesFree(c, turned_s),
    (on, c) => (on.model && c.model ? usualBerth(on.model, c.model) : null),
  );
  return crafts.map((c) => {
    const s = by.get(c.id)!;
    return { ...c, near: { ...c.near, r_m: s.r_m }, axes: s.axes };
  });
}
export const NO_CRAFTS: readonly CraftHere[] = [];

/** How far out the camera may go from a craft before it is let go for the world again, in its own radii. */
export const VISIT_FAR = 80;
/** As near as it comes, in its own radii: clear of every part. */
export const VISIT_NEAR = 1.15;

const toward = (r: Readonly<V3>): V3 => [-r[0], -r[1], -r[2]];
/** One on its way somewhere, `dt_s` on: straight ahead at the speed it has. */
export const flownOn = (r: V3, v: V3, dt_s: number): { r_m: V3; v_m_s: V3 } => ({ r_m: [r[0] + v[0] * dt_s, r[1] + v[1] * dt_s, r[2] + v[2] * dt_s], v_m_s: v });

/** One craft for the drawing. No `sun`: the thing at the centre is its star. `turned_s`: how long the picture has run, for one that spins. `eye` is in the world's frame, in the drawing's units; `per_m` those units in a metre. */
export function craftDrawn(c: CraftHere, o: { eye: Readonly<V3>; per_m: number; radius_m: number; sun: V3 | null; star_rad: number; albedo: V3; lux: number; t_s: number | null; turned_s: number; heat?: { star_k: number; full_w_m2: number; world_w_m2: number; grey?: boolean } | null }): GpuBuilt | null {
  if (!c.model) return null;
  const { r_m } = c.near;
  const sun = o.sun ?? toward(r_m);
  const light = o.sun ? spaceLight(r_m, o.radius_m, sun, o.star_rad, o.albedo) : { star: 1, world: [0, 0, 0] as V3 };
  // In infrared its world warms it by its own heat besides what it throws back.
  if (o.heat && o.sun && o.heat.full_w_m2 > 0) {
    const own = (o.heat.world_w_m2 / o.heat.full_w_m2) * (o.radius_m / Math.hypot(...r_m)) ** 2;
    light.world = light.world.map((x) => x + own) as V3;
  }
  return {
    id: c.id,
    model: c.model,
    rel: [r_m[0] * o.per_m - o.eye[0], r_m[1] * o.per_m - o.eye[1], r_m[2] * o.per_m - o.eye[2]],
    per_m: o.per_m,
    axes: c.axes ?? axesFree(c, o.turned_s),
    light,
    ...(o.heat ? { heat: { star_k: o.heat.star_k, full_w_m2: o.heat.full_w_m2, ...(o.heat.grey ? { grey: true } : {}) } } : {}),
    lux: o.lux,
    sun,
    down: toward(r_m),
    t_s: o.t_s,
    ...(c.burn ? { burn: c.burn.throttle } : {}),
  };
}
