// The campaign's own craft beside their world in True (UR8): what the chart hands this view of each, and what a frame
// of the drawing needs of it (renderer space-built.ts has the sums).
import { hangs, spaceLight, turning, type GpuBuilt, type SpaceModel } from "../../../renderer/src/index.ts";

type V3 = [number, number, number];

/** A craft in orbit at the date shown: where it is about its world, from the kernel (`ships_at` `near`), and its build. */
export interface CraftHere {
  id: string;
  name: string;
  words: string;
  /** The world it circles. */
  with: string;
  near: { r_m: V3; v_m_s: V3 };
  /** Null while its build is read, or when it has none. */
  model: SpaceModel | null;
}
export const NO_CRAFTS: readonly CraftHere[] = [];

/** How far out the camera may go from a craft before it is let go for the world again, in its own radii. */
export const VISIT_FAR = 80;
/** As near as it comes, in its own radii: clear of every part. */
export const VISIT_NEAR = 1.15;

/** One craft for the drawing. `turned_s`: how long the picture has run, for one that spins. `eye` is in the world's frame, in the drawing's units; `per_m` those units in a metre. */
export function craftDrawn(c: CraftHere, o: { eye: Readonly<V3>; per_m: number; radius_m: number; sun: V3; star_rad: number; albedo: V3; lux: number; t_s: number | null; turned_s: number }): GpuBuilt | null {
  if (!c.model) return null;
  const { r_m, v_m_s } = c.near;
  return {
    id: c.id,
    model: c.model,
    rel: [r_m[0] * o.per_m - o.eye[0], r_m[1] * o.per_m - o.eye[1], r_m[2] * o.per_m - o.eye[2]],
    per_m: o.per_m,
    axes: c.model.pose?.spin ? turning(c.model.pose.spin, r_m, v_m_s, o.turned_s) : hangs(c.model.across_m, r_m, v_m_s),
    light: spaceLight(r_m, o.radius_m, o.sun, o.star_rad, o.albedo),
    lux: o.lux,
    sun: o.sun,
    down: [-r_m[0], -r_m[1], -r_m[2]],
    t_s: o.t_s,
  };
}
