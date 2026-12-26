// Where a built craft's livery marks fall (livery.ts), from the build alone: which side of it meets the air, and how far
// each part stands from the nearest engine's mouth. Pure sums; the paint itself is livery.ts.
import type { PlacedPart } from "./ship-build.ts";
import type { Stance } from "./livery.ts";

type V3 = readonly [number, number, number];

/** An engine marks the hull this many of its own radii ahead of its mouth, and fades this much faster to the side (fudge register, MS2-scorch). */
export const SCORCH_REACH = 4;
const SCORCH_ASIDE = 1.5;

const middle = (q: PlacedPart): V3 => q.c ?? [q.x0 + q.part.shape.length_m / 2, q.y, q.z];

/**
 * How it meets the air: a shield longer than it is wide lies along its belly; any other craft comes down on its tail.
 * And where that hot side is: how low its shield lies, or where its stern is, metres.
 */
export function hotSide(placed: readonly PlacedPart[]): { stance: Stance; foot_m: number } {
  const belly = placed.filter((q) => q.part.kind === "shield" && q.part.shape.length_m > 2 * q.part.shape.radius_m);
  if (!belly.length) return { stance: "tail", foot_m: Math.min(...placed.map((q) => q.x0), Infinity) };
  const low = (q: PlacedPart) => {
    const s = q.part.shape;
    const down = s.solids ? Math.min(...s.solids.flatMap((b) => b.stations.flatMap((st) => st.corners.map((c) => c[1])))) : -1;
    return middle(q)[2] + down * s.radius_m;
  };
  return { stance: "belly", foot_m: Math.min(...belly.map(low)) };
}

/**
 * How strongly the engines scorch a point of the hull: 1 at a mouth's rim and behind it, nothing a few radii ahead or to
 * the side, and below nothing beyond, so that a long part with corners only at its ends still fades where it should.
 */
export function scorchOn(placed: readonly PlacedPart[]): (x: number, y: number, z: number) => number {
  const mouths = placed
    .filter((e) => e.part.kind === "engine")
    .map((e) => {
      const [, y, z] = middle(e);
      return { x: e.x0, y, z, r: e.part.shape.radius_m };
    });
  return (x, y, z) => {
    let most = -1;
    for (const m of mouths) most = Math.max(most, 1 - (Math.max(0, x - m.x) + SCORCH_ASIDE * Math.max(0, Math.hypot(y - m.y, z - m.z) - m.r)) / (SCORCH_REACH * m.r));
    return most;
  };
}
