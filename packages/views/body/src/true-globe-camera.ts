// Where the card's True globe (TrueGlobe.svelte) puts its camera. The card's turn (lon, lat, degrees) is counted about
// the world's own axes from the star's side, a little round from it (DAY_SIDE), so a world first shows its day with the
// terminator in view wherever it is in its orbit. Counted from the orbit's own axis instead, a world near periapsis
// (Earth and Mars in early December) showed only its night: a black disc with a thin crescent (3 Dec 2026, phones and
// desktop alike). Presentation only.
import type { Vec3 } from "../../../renderer/src/index.ts";

/** How far round from the star the camera starts, radians: enough to show the terminator, mostly day. */
export const DAY_SIDE = (35 * Math.PI) / 180;

/** The unit direction from the world to the camera. `sunFrom` is the unit direction from the world to its star;
 * `axes` are the world's orbit axes (e0 toward periapsis, e1, z its pole). */
export function cameraFrom(sunFrom: Vec3, axes: readonly [Vec3, Vec3, Vec3], lonDeg: number, latDeg: number): Vec3 {
  const [e0, e1, z] = axes;
  const sx = sunFrom[0] * e0[0] + sunFrom[1] * e0[1] + sunFrom[2] * e0[2];
  const sy = sunFrom[0] * e1[0] + sunFrom[1] * e1[1] + sunFrom[2] * e1[2];
  const lo = (lonDeg * Math.PI) / 180 + (Math.hypot(sx, sy) > 1e-6 ? Math.atan2(sy, sx) : 0) + DAY_SIDE;
  const la = (latDeg * Math.PI) / 180;
  return [0, 1, 2].map((i) => Math.cos(la) * Math.cos(lo) * e0[i]! + Math.cos(la) * Math.sin(lo) * e1[i]! + Math.sin(la) * z[i]!) as Vec3;
}
