// Where the card's True globe (TrueGlobe.svelte) puts its camera. The card's turn (lon, lat, degrees) is counted about
// the world's own axes from the star's side, a little round from it (DAY_SIDE), so a world first shows its day with the
// terminator in view wherever it is in its orbit. Counted from the orbit's own axis instead, a world near periapsis
// (Earth and Mars in early December) showed only its night: a black disc with a thin crescent (3 Dec 2026, phones and
// desktop alike). Presentation only.
import { poleOf, type Vec3 } from "../../../renderer/src/index.ts";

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

/**
 * The world's axes in the system's frame (e0 its longitude 0, e1, z its north pole): its spin model's (the scene's
 * `orbit.axes`), else its tilt leaning its pole as the main view leans it (renderer rings.ts `poleOf`, System3D's
 * `pole`), so its rings lie in its equator on the card as in the main view. Taken as upright, a tilted world's rings
 * lay in its orbit's plane, edge on to its star and unlit: the card framed rings it never showed, a small planet in a
 * black disc (issue 1236, Alpha Skuviozonis b).
 */
export function globeAxes(axes: readonly [readonly number[], readonly number[]] | null, tilt_rad: number | undefined): [Vec3, Vec3, Vec3] {
  const t = tilt_rad ?? 0;
  const e0: Vec3 = axes ? [axes[0][0]!, axes[0][1]!, axes[0][2]!] : [Math.cos(t), 0, -Math.sin(t)];
  const z: Vec3 = axes ? [axes[1][0]!, axes[1][1]!, axes[1][2]!] : poleOf(t);
  const e1: Vec3 = [z[1] * e0[2] - z[2] * e0[1], z[2] * e0[0] - z[0] * e0[2], z[0] * e0[1] - z[1] * e0[0]];
  return [e0, e1, z];
}
