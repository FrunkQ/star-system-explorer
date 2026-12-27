// The campaign's own craft beside their world in True (UR8): what the chart hands this view of each, and what a frame
// of the drawing needs of it (renderer space-built.ts has the sums).
import { hangs, spaceLight, stood, usualBerth, type GpuBuilt, type SpaceModel, type Standing, type Triad } from "../../../renderer/src/index.ts";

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
}

/** Each craft where it is and turned as it is: one held by another at its place on it (AT1). */
export function standing(crafts: readonly CraftHere[]): readonly CraftHere[] {
  const by = stood(
    crafts,
    (c) => hangs(c.model?.across_m ?? [1, 1, 1], c.near.r_m, c.near.v_m_s),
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

/** One craft for the drawing. `eye` is in the world's frame, in the drawing's units; `per_m` those units in a metre. */
export function craftDrawn(c: CraftHere, o: { eye: Readonly<V3>; per_m: number; radius_m: number; sun: V3; star_rad: number; albedo: V3; lux: number; t_s: number | null }): GpuBuilt | null {
  if (!c.model) return null;
  const { r_m, v_m_s } = c.near;
  return {
    id: c.id,
    model: c.model,
    rel: [r_m[0] * o.per_m - o.eye[0], r_m[1] * o.per_m - o.eye[1], r_m[2] * o.per_m - o.eye[2]],
    per_m: o.per_m,
    axes: c.axes ?? hangs(c.model.across_m, r_m, v_m_s),
    light: spaceLight(r_m, o.radius_m, o.sun, o.star_rad, o.albedo),
    lux: o.lux,
    sun: o.sun,
    down: [-r_m[0], -r_m[1], -r_m[2]],
    t_s: o.t_s,
  };
}
