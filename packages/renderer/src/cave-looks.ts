// What the camera's meter meets from inside a cave: the cave's own walls, by the hollow it stands in, never the sunlit
// ground over its roof. A look goes from one convex piece of a hollow into the next (ground-hollows.ts) until it meets
// rock, or comes out over the ground.
import type { Hollow } from "./ground-hollows.ts";
import type { GroundSolid } from "./ground-solids.ts";

type N3 = readonly [number, number, number];

/** Where a look from inside a cave ends: on rock, with its share of daylight, or out in the open that far on. */
export type CaveLook = { dist_m: number; n: N3; share: number; albedo: number } | { out_m: number };

/** Two pieces that meet within this of one another are one space, m. */
const JOIN_M = 0.1;

/** Looks from `eye` (site metres, before the world's curve); null where the eye is in no cave. */
export function caveLooks(solids: readonly GroundSolid[], eye: readonly number[], groundZ: (x: number, y: number) => number): ((d: readonly number[]) => CaveLook) | null {
  const [ex, ey, ez] = [eye[0]!, eye[1]!, eye[2]!];
  const caves = solids.filter((s) => s.hollows);
  const voids: Hollow[] = caves.flatMap((s) => s.hollows!());
  if (!voids.some((h) => h.planes.every((p) => p[0] * ex + p[1] * ey + p[2] * ez < p[3] + JOIN_M))) return null;
  /** The daylight's share and the rock's reflectance at the drawn vertex nearest a point. */
  const at = (x: number, y: number, z: number) => {
    let [best, share, albedo] = [Infinity, 1, 0.1];
    for (const { mesh: m } of caves)
      for (let i = 0; i < m.positions.length; i += 3) {
        const d = (m.positions[i]! - x) ** 2 + (m.positions[i + 1]! - y) ** 2 + (m.positions[i + 2]! - z) ** 2;
        if (d < best) ((best = d), (share = m.cave[(i / 3) * 4 + 3]!), (albedo = 0.2126 * m.albedo[i]! + 0.7152 * m.albedo[i + 1]! + 0.0722 * m.albedo[i + 2]!));
      }
    return { share, albedo };
  };
  return (d) => {
    // Each piece's stretch of the look, and the plane it leaves by.
    const runs: { a: number; b: number; by: N3 }[] = [];
    for (const h of voids) {
      let [a, b] = [0, Infinity];
      let by: N3 = [0, 0, 1];
      for (const p of h.planes) {
        const along = p[0] * d[0]! + p[1] * d[1]! + p[2] * d[2]!;
        const room = p[3] - (p[0] * ex + p[1] * ey + p[2] * ez);
        if (Math.abs(along) < 1e-9) {
          if (room < 0) a = Infinity;
        } else if (along > 0) {
          if (room / along < b) ((b = room / along), (by = [p[0], p[1], p[2]]));
        } else a = Math.max(a, room / along);
      }
      if (b > a) runs.push({ a, b, by });
    }
    let t = 0;
    let by: N3 = [0, 0, 1];
    for (let on = true; on; ) {
      on = false;
      for (const r of runs) if (r.a <= t + JOIN_M && r.b > t) ((t = r.b), (by = r.by), (on = true));
    }
    const [x, y, z] = [ex + t * d[0]!, ey + t * d[1]!, ez + t * d[2]!];
    // An open piece's space runs on over the ground.
    if (!(z < groundZ(x, y))) {
      let [lo, hi] = [0, t];
      for (let k = 0; k < 20; k++) {
        const m = (lo + hi) / 2;
        if (ez + m * d[2]! < groundZ(ex + m * d[0]!, ey + m * d[1]!)) lo = m;
        else hi = m;
      }
      return { out_m: hi };
    }
    return { dist_m: t, n: [-by[0], -by[1], -by[2]], ...at(x, y, z) };
  };
}
