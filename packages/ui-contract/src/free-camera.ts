// The free camera (track FC, free camera design 4.1 to 4.3): the Zoom (the focal length, Alex 4 Dec 2026: "Lens"
// means which light, so the focal control is called Zoom), its named stops, and the geometry that turns one camera
// record (eye, look direction) into a view's own orbit-and-slide camera and back. Pure, so every view and test reads
// the same sums. Presentation only: never read by physics, never in the state hash.
import type { Vec3 } from "./pose.ts";
import { sayNumber } from "./figures.ts";

/** The frame's height in mm that a focal length is quoted against: a 35 mm camera's 24 mm, so "50 mm" means what a
 * photographer expects (the mock-up's film). */
export const ZOOM_FRAME_MM = 24;
/** The Zoom's range in mm: 14 mm (wide, about 81 degrees across the height) to 2000 mm (a telescope, about 0.7). */
export const ZOOM_MM_MIN = 14;
export const ZOOM_MM_MAX = 2000;

const RAD = Math.PI / 180;

/** The field of view across the height, degrees, of a focal length in mm. */
export function fovOfMm(mm: number): number {
  return (2 * Math.atan(ZOOM_FRAME_MM / 2 / mm)) / RAD;
}
/** The focal length in mm whose field across the height is this many degrees. */
export function mmOfFov(fov_deg: number): number {
  return ZOOM_FRAME_MM / 2 / Math.tan((fov_deg * RAD) / 2);
}

/** The named stops (design 4.3), widest first. */
export const ZOOM_STOPS: readonly { name: string; mm: number }[] = [
  { name: "Wide", mm: 24 },
  { name: "Normal", mm: 50 },
  { name: "Portrait", mm: 100 },
  { name: "Long", mm: 250 },
  { name: "Telescope", mm: 1000 },
];

/** A focal length kept in range and rounded as a lens is named: whole mm. */
export function clampMm(mm: number): number {
  if (!Number.isFinite(mm)) return 50;
  return Math.round(Math.max(ZOOM_MM_MIN, Math.min(ZOOM_MM_MAX, mm)));
}

/** "50 mm, 27° across": the Zoom said both ways (design 4.3). */
export function zoomWords(fov_deg: number): string {
  return `${sayNumber(Math.round(mmOfFov(fov_deg)), 4)} mm, ${sayNumber(fov_deg, 2)}° across`;
}

/** The slider's 0 to 1000 position for a focal length (even steps in ratio, as a zoom ring turns), and back. */
export function zoomSlider(mm: number): number {
  return Math.round((1000 * Math.log(clampMm(mm) / ZOOM_MM_MIN)) / Math.log(ZOOM_MM_MAX / ZOOM_MM_MIN));
}
export function mmOfSlider(v: number): number {
  return clampMm(ZOOM_MM_MIN * (ZOOM_MM_MAX / ZOOM_MM_MIN) ** (Math.max(0, Math.min(1000, v)) / 1000));
}

/** Hold its size (design 4.4): the distance that keeps a subject the same size on the picture when the field changes
 * from `fromFov` to `toFov` (degrees), the camera moving along its line of sight. */
export function holdSizeDistance(distance: number, fromFov: number, toFov: number): number {
  return (distance * Math.tan((fromFov * RAD) / 2)) / Math.tan((toFov * RAD) / 2);
}

// ---- One camera record and a view's orbit-and-slide camera (System 3D, True, Wireframe) ----
// That view's camera swings round a point on its frame's plane (z = 0), the slide `pan`, at `dist` with `yaw` and
// `pitch`, and looks at that point. Look around (design 4.2) holds the eye still and turns the head instead.

export interface OrbitSlide {
  pan: [number, number];
  yaw: number;
  pitch: number;
  dist: number;
}

const len = (v: Vec3) => Math.hypot(v[0], v[1], v[2]);
const unit = (v: Vec3): Vec3 => {
  const l = len(v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** Where the orbit-and-slide camera's eye is, and the unit direction it looks along. */
export function eyeOfOrbit(o: OrbitSlide): { eye: Vec3; look: Vec3 } {
  const c = Math.cos(o.pitch);
  const off: Vec3 = [o.dist * c * Math.cos(o.yaw), o.dist * c * Math.sin(o.yaw), o.dist * Math.sin(o.pitch)];
  return { eye: [o.pan[0] + off[0], o.pan[1] + off[1], off[2]], look: unit([-off[0], -off[1], -off[2]]) };
}

/** The pitch an orbit camera may take, as the view clamps it (straight over or under the plane turns no further). */
export const ORBIT_PITCH_MAX = 1.45;

/**
 * The orbit-and-slide camera whose eye is at `eye` and which looks along `look`: the slide is where the line of sight
 * meets the frame's plane. Null where it cannot be one: the line of sight never meets the plane ahead (looking level or
 * away from it), or meets it so steeply that the view would clamp the pitch. Then Look around holds it exactly.
 */
export function orbitOfEye(eye: Vec3, look: Vec3): OrbitSlide | null {
  const l = unit(look);
  if (!(Math.abs(l[2]) > 1e-9)) return null;
  const t = -eye[2] / l[2];
  if (!(t > 0) || !Number.isFinite(t)) return null;
  const pan: [number, number] = [eye[0] + t * l[0], eye[1] + t * l[1]];
  const off: Vec3 = [eye[0] - pan[0], eye[1] - pan[1], eye[2]];
  const dist = len(off);
  if (!(dist > 0)) return null;
  const pitch = Math.asin(Math.max(-1, Math.min(1, off[2] / dist)));
  if (Math.abs(pitch) > ORBIT_PITCH_MAX) return null;
  return { pan, yaw: Math.atan2(off[1], off[0]), pitch, dist };
}

/** The head's turn (yaw about the frame's pole, pitch above its plane) that looks along a direction, and back. */
export function headOf(look: Vec3): { yaw: number; pitch: number } {
  const l = unit(look);
  return { yaw: Math.atan2(l[1], l[0]), pitch: Math.asin(Math.max(-1, Math.min(1, l[2]))) };
}
export function lookOfHead(h: { yaw: number; pitch: number }): Vec3 {
  const c = Math.cos(h.pitch);
  return [c * Math.cos(h.yaw), c * Math.sin(h.yaw), Math.sin(h.pitch)];
}
/** Look around keeps the head from tipping over the pole, where up would flip. */
export const HEAD_PITCH_MAX = 1.5;

/** Two directions within this many degrees are the same look: the record leaves `look` out (the centre). */
export const LOOK_SAME_DEG = 0.05;
export function sameDirection(a: Vec3, b: Vec3, deg = LOOK_SAME_DEG): boolean {
  const ua = unit(a);
  const ub = unit(b);
  const d = ua[0] * ub[0] + ua[1] * ub[1] + ua[2] * ub[2];
  return d >= Math.cos(deg * RAD);
}

/**
 * The camera numbers (FC5, design 4.4) for a subject of radius `radius_m` seen from `distance_m` from its centre
 * through a field `fov_deg` high: the field's height at the subject, and how much of the picture's height the subject
 * fills (its own angle against the field's, as a fraction; over 1 when it overfills). Null inside the subject.
 */
export function cameraNumbers(distance_m: number, radius_m: number, fov_deg: number): { field_m: number; fills: number } | null {
  if (!(distance_m > radius_m) || !(radius_m > 0) || !(fov_deg > 0)) return null;
  const t = Math.tan((fov_deg * RAD) / 2);
  return { field_m: 2 * distance_m * t, fills: Math.tan(Math.asin(radius_m / distance_m)) / t };
}

/** The picture's right and up before any roll, for a line of sight (as the renderer's basis: the pole up, or +y when
 * looking straight along it). */
function unrolled(f: Vec3): { r: Vec3; u: Vec3 } {
  const up: Vec3 = Math.abs(f[2]) > 0.999 ? [0, 1, 0] : [0, 0, 1];
  const rx = f[1] * up[2] - f[2] * up[1];
  const ry = f[2] * up[0] - f[0] * up[2];
  const rz = f[0] * up[1] - f[1] * up[0];
  const l = Math.hypot(rx, ry, rz) || 1;
  const r: Vec3 = [rx / l, ry / l, rz / l];
  return { r, u: [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]] };
}
/** Roll (FC5, design 4.4): the camera's up for a line of sight `f` (a unit vector) turned by `roll` radians, as the
 * renderer's basis turns it. This is the record's `up`. */
export function upOfRoll(f: Vec3, roll: number): Vec3 {
  const { r, u } = unrolled(f);
  const c = Math.cos(roll);
  const s = Math.sin(roll);
  return [u[0] * c - r[0] * s, u[1] * c - r[1] * s, u[2] * c - r[2] * s];
}
/** The roll that brings a wanted up (the record's `up`, or a world's local vertical to level its horizon) to the top
 * of the picture, for a line of sight `f`; 0 when the wanted up lies along the line of sight. */
export function rollFor(f: Vec3, up: Vec3): number {
  const { r, u } = unrolled(f);
  const R = up[0] * r[0] + up[1] * r[1] + up[2] * r[2];
  const U = up[0] * u[0] + up[1] * u[1] + up[2] * u[2];
  return Math.hypot(R, U) < 1e-9 ? 0 : Math.atan2(-R, U);
}
/** Roll as a person reads it: degrees, the picture turned clockwise positive, from -180 to 180. */
export function rollWords(roll: number): string {
  const deg = Math.round(((((roll / RAD) % 360) + 540) % 360) - 180);
  return deg === 0 ? "Level" : `${sayNumber(Math.abs(deg), 3)}° ${deg > 0 ? "clockwise" : "anticlockwise"}`;
}

/** Fly (FC6, design 4.2): how far the camera goes in a second, a share of its clearance from the nearest thing drawn,
 * so one control works from just over the ground to between the worlds. Shift goes four times as fast. */
export const FLY_SHARE_PER_S = 0.8;
export const FLY_FAST = 4;
/** The least clearance a flight keeps, as a share of the nearest thing's own radius: it never goes inside. */
export const FLY_KEEP_OUT = 0.02;
export function flySpeed(clearance: number, fast = false): number {
  return Math.max(0, clearance) * FLY_SHARE_PER_S * (fast ? FLY_FAST : 1);
}
