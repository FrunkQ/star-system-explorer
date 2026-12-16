// Where the eye stands on a star (Alex, 15 Dec 2026: the Sun "acts like a billboard and the same face always faces the
// camera"). A star's face is drawn flat for the eye (star.ts `drawStar`), so it must be drawn from where the camera
// actually is: the latitude the eye sits over, its longitude round the spin axis, and how far the pole leans on the
// screen. Orbit a star and its far side comes round; look down on it and its pole shows. Presentation only: nothing
// here changes the star.
//
// Longitudes round the spin axis count in the star's equator from the drawing's x axis (laid square onto the equator;
// the drawing's y where the pole lies along x; a view that turns the whole drawing gives its own `zero`), the frame the star's turn (`turnAt`) and its mass ejections share, in
// the sense the kernel turns a star's own frame: the way its planets go round (sse-activity `space_lon_deg`: the
// direction in space is the place on the star plus the turn). `drawStar` puts a point at longitude `lon` on the eye's side when `lon` equals its `lon_deg`, a point
// ninety degrees further on to the right.
import type { Vec3 } from "./frames.ts";
import { cameraAxes } from "./stage/project.ts";

export interface StarView {
  /** Latitude of the point under the eye, degrees (positive: the north pole tipped toward the eye). */
  lat_deg: number;
  /** The eye's longitude round the spin axis, degrees from the drawing's own zero (see the file's head). */
  lon_deg: number;
  /** How far the face is turned on the screen so its north pole points where the pole truly lies, radians, counter-clockwise. */
  roll_rad: number;
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * The view of a star from the camera: `pole` its spin axis (north), `toEye` from the star toward the camera (the
 * negated camera-relative position), `camera` the view's forward and up; `zero`, given, the direction longitudes count
 * from (laid onto the equator), for a view that turns the star's frame itself (the size comparison's yaw).
 */
export function starView(pole: Vec3, toEye: Vec3, camera: { forward: Vec3; up: Vec3 }, zero?: Vec3): StarView {
  const n = unit(pole);
  const e = unit(toEye);
  const lat = Math.asin(Math.max(-1, Math.min(1, dot(n, e))));
  // The longitude's zero: the drawing's x laid onto the equator (its y if the pole lies along x).
  const ref: Vec3 = zero && Math.abs(dot(unit(zero), n)) < 0.99 ? zero : Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const e0 = unit([ref[0] - dot(ref, n) * n[0], ref[1] - dot(ref, n) * n[1], ref[2] - dot(ref, n) * n[2]]);
  const e1 = cross(n, e0);
  const lon = Math.atan2(dot(e, e1), dot(e, e0));
  // The pole on the screen: its share along the camera's right and up. Seen down the pole, any roll will do.
  const { r, u } = cameraAxes(camera);
  const px = dot(n, r);
  const py = dot(n, u);
  const roll = Math.hypot(px, py) < 1e-9 ? 0 : Math.atan2(-px, py);
  return { lat_deg: (lat * 180) / Math.PI, lon_deg: (((lon * 180) / Math.PI) % 360 + 360) % 360, roll_rad: roll };
}

/**
 * Steps for a view's angles so a face is drawn again only when what the eye sees has moved about a pixel at the disc's
 * centre: `disc_px` the disc's diameter in the face's pixels.
 */
export function viewStep(disc_px: number): number {
  return Math.max(0.25, Math.min(5, 360 / (Math.PI * Math.max(1, disc_px))));
}

/** An angle held to its step, degrees. */
export const onStep = (deg: number, step: number) => Math.round(deg / step) * step;
