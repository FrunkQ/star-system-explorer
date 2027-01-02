// Close-up (Alex, 25 Nov: "the UI to be able to get in close for beauty shots"): the camera in True may come down to
// a low, grazing orbit over the world at the centre of the frame. Pure numbers, shared by every view that orbits a
// world: how close it may come, how a zoom step moves near the ground (by height, not by distance from the centre),
// where it looks (from the centre at altitude, tipping toward the horizon as it comes down), and the ground under
// it for the detail ladder's deep tiles (VP3 part 4 reads `GroundView`).
import { basis, type Vec3 } from "./frames.ts";
import type { GroundAsk } from "./texture-ladder.ts";

/** The lowest the camera comes, metres over the ground (a high aircraft's height): a few km in every world. */
export const CLOSE_FLOOR_M = 3000;
/** ...but never under this share of the radius, so a giant keeps a little of its curve in view (14 km over Jupiter). */
export const CLOSE_FLOOR_SHARE = 2e-4;
/**
 * Over a star the camera stops this share of the radius above the surface (the star close-up): 4.3 radii from its
 * centre the disc's angular radius is 13.5 degrees, so it fills three fifths of a 45-degree view's height and a
 * prominence standing a third of a radius over the limb is still in sight, clear of the cards at the top and foot
 * (at 2.6 radii the disc filled the whole height, GPU check of 28 Nov 2026). The star's face and glow are flat
 * pictures facing the camera (gpu.ts sprites) at most 512 and 640 px across; nearer, they would be blown up past
 * their detail and lose the sphere's shape (fudge register).
 */
export const STAR_CLOSE_SHARE = 3.3;
/** Within this many radii of the centre a zoom step scales the height over the ground, and the view starts to tip. */
export const CLOSE_REACH = 4;

/** The nearest the camera's distance from the world's centre may come, in the drawing's units (`r` its drawn radius). */
export function closeMin(r: number, radius_m?: number | null, star = false): number {
  if (star) return r * (1 + STAR_CLOSE_SHARE);
  const share = radius_m && radius_m > 0 ? Math.max(CLOSE_FLOOR_SHARE, CLOSE_FLOOR_M / radius_m) : 0.01;
  return r * (1 + share);
}

/**
 * The radius of a sphere's outline as a flat picture at its centre facing the camera: a sphere of radius `r` seen from
 * `d` away fills asin(r/d) of the view, which at its centre's distance is r/sqrt(1 - (r/d)^2), more than r up close.
 */
export function outlineRadius(r: number, d: number): number {
  const q = d > 0 ? Math.min(0.999, r / d) : 0;
  return r / Math.sqrt(1 - q * q);
}

/** One zoom step by `f` (below 1 nearer): far out it scales the distance, near the world the height over the ground. */
export function zoomNear(dist: number, r: number, f: number): number {
  return r > 0 && dist < CLOSE_REACH * r ? r + (dist - r) * f : dist * f;
}

const norm = (v: Vec3): Vec3 => {
  const n = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
};
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Where the camera looks from `eye` at a world of drawn radius `r` centred on `centre`: at the centre from three
 * radii out or more; nearer, the view tips toward the horizon (toward the frame's `up` side), until just over the
 * ground the horizon sits a little above the middle of the picture. Returns a point on the new line of sight.
 */
export function grazeLook(eye: Vec3, centre: Vec3, r: number, fovY: number, up: Vec3 = [0, 0, 1]): Vec3 {
  const to: Vec3 = [centre[0] - eye[0], centre[1] - eye[1], centre[2] - eye[2]];
  const d = Math.hypot(to[0], to[1], to[2]);
  if (!(r > 0) || !(d > r)) return centre;
  const g = Math.min(1, Math.max(0, (3 - d / r) / 2));
  if (g === 0) return centre;
  const c = norm(to);
  // The horizon lies asin(r/d) from the centre's direction; aim a little short of it so the ground fills the lower part.
  const phi = g * Math.max(0, Math.asin(Math.min(1, r / d)) - 0.3 * fovY);
  let t: Vec3 = [up[0] - dot(up, c) * c[0], up[1] - dot(up, c) * c[1], up[2] - dot(up, c) * c[2]];
  if (Math.hypot(t[0], t[1], t[2]) < 1e-6) t = Math.abs(c[0]) < 0.9 ? [1 - c[0] * c[0], -c[0] * c[1], -c[0] * c[2]] : [-c[1] * c[0], 1 - c[1] * c[1], -c[1] * c[2]];
  t = norm(t);
  const k = Math.cos(phi);
  const s = Math.sin(phi);
  return [eye[0] + d * (c[0] * k + t[0] * s), eye[1] + d * (c[1] * k + t[1] * s), eye[2] + d * (c[2] * k + t[2] * s)];
}

/** The ground under the camera, for the detail ladder (VP3 part 4) to read finer tiles there first. */
export interface GroundView {
  /** The world's id. */
  body: string;
  /** Unit direction from the world's centre to the point under the camera, in the world's own frame. */
  toward: Vec3;
  /** The ground one screen pixel spans there, metres (straight down; a grazing view's far ground is coarser). */
  m_per_px: number;
  /** The camera's height over the ground, metres. */
  height_m: number;
  /** OB2: the ground in the picture when the point under the camera is not (`groundAhead`); absent when it is. */
  ahead?: GroundAsk[];
}

/**
 * The ground under a camera at `eye` over a world of drawn radius `r` (and true radius `radius_m`) centred on
 * `centre`, seen with a vertical field `fovY` across `height_px` pixels; null when the camera is not near it (beyond
 * `CLOSE_REACH` radii) or the world's size is not known. `axes` are the axes the globe is drawn turned to (`globeAxes`),
 * so `toward` is in the world's own frame, where its tiles are; left out, the drawing's own.
 */
export function groundUnder(body: string, eye: Vec3, centre: Vec3, r: number, radius_m: number | null | undefined, fovY: number, height_px: number, axes?: Axes): GroundView | null {
  if (!(r > 0) || !(radius_m && radius_m > 0)) return null;
  const v: Vec3 = [eye[0] - centre[0], eye[1] - centre[1], eye[2] - centre[2]];
  const d = Math.hypot(v[0], v[1], v[2]);
  if (!(d > r) || d > CLOSE_REACH * r) return null;
  const height_m = ((d - r) / r) * radius_m;
  const t = norm(v);
  return { body, toward: axes ? intoAxes(t, axes) : t, m_per_px: (height_m * 2 * Math.tan(fovY / 2)) / Math.max(1, height_px), height_m };
}

/** The grid of places on the screen the ground ahead is looked for at. */
export const AHEAD_GRID = [12, 8] as const;

/**
 * OB2: the ground a picture shows when the point under the camera is outside it (a world's edge behind a ship, a
 * horizon): where rays through a grid of places on the screen meet the ground, each with the metres a pixel spans there
 * (the mean of across and along the view, which a slant stretches). Undefined when the point under the camera is in the
 * picture, where ground finest straight below is ground finest in view; empty when no ray meets the ground.
 */
export function groundAhead(cam: { eye: Vec3; look: Vec3; fovY: number; width: number; height: number; roll?: number; centre?: readonly [number, number] }, centre: Vec3, r: number, radius_m: number, axes?: Axes): GroundAsk[] | undefined {
  const { f, r: right, u } = basis(cam.eye, cam.look, cam.roll ?? 0);
  const o: Vec3 = [cam.eye[0] - centre[0], cam.eye[1] - centre[1], cam.eye[2] - centre[2]];
  const px = (2 * Math.tan(cam.fovY / 2)) / Math.max(1, cam.height);
  const [mx, my] = [cam.width * (cam.centre?.[0] ?? 0.5), cam.height * (cam.centre?.[1] ?? 0.5)];
  // Straight down on the screen, if it is on it.
  const down = -dot(o, f);
  if (down > 0) {
    const x = mx - dot(o, right) / down / px;
    const y = my + dot(o, u) / down / px;
    if (x >= 0 && x <= cam.width && y >= 0 && y <= cam.height) return undefined;
  }
  const oo = dot(o, o);
  const out: GroundAsk[] = [];
  const [nx, ny] = AHEAD_GRID;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const a = (((i + 0.5) / nx) * cam.width - mx) * px;
      const b = (my - ((j + 0.5) / ny) * cam.height) * px;
      const d = norm([f[0] + right[0] * a + u[0] * b, f[1] + right[1] * a + u[1] * b, f[2] + right[2] * a + u[2] * b]);
      const k = dot(o, d);
      const q = k * k - oo + r * r;
      if (!(q > 0) || k >= 0) continue;
      const t = -k - Math.sqrt(q);
      if (!(t > 0)) continue;
      const at = norm([o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t]);
      const across = ((t * px) / r) * radius_m;
      out.push({ toward: axes ? intoAxes(at, axes) : at, m_per_px: across / Math.sqrt(Math.max(1e-3, -dot(at, d))) });
    }
  return out;
}

/** A globe's own axes in the drawing (x toward longitude 0, y, z its north pole), as the drawing turns it. */
export type Axes = readonly [Vec3, Vec3, Vec3];

/**
 * The axes a globe is drawn turned to (gpu.ts): its spin frame when it has one; else its pole by the shortest turn from
 * z, when it is drawn turned to its pole (a flattened world); else unturned.
 */
export function globeAxes(frame?: Axes | null, pole?: Vec3 | null): Axes {
  if (frame) return frame;
  if (pole) {
    const [px, py, pz] = norm(pole);
    // The shortest turn taking z onto the pole (Rodrigues), its columns; turned right round, about x.
    if (pz < -1 + 1e-12) return [[1, 0, 0], [0, -1, 0], [0, 0, -1]];
    const k = 1 / (1 + pz);
    return [[1 - px * px * k, -px * py * k, -px], [-px * py * k, 1 - py * py * k, -py], [px, py, pz]];
  }
  return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
}
/** A direction in the drawing as the globe's own (its components on `axes`). */
export const intoAxes = (v: Vec3, a: Axes): Vec3 => [dot(v, a[0]), dot(v, a[1]), dot(v, a[2])];
/** A direction in the globe's own frame back in the drawing. */
export const fromAxes = (v: Vec3, a: Axes): Vec3 => [0, 1, 2].map((i) => v[0] * a[0][i]! + v[1] * a[1][i]! + v[2] * a[2][i]!) as Vec3;

/**
 * DN5: where a camera over a world stands and looks, as the ground screen (Land) takes it: the point under the eye
 * (latitude and longitude on the world's own axes), the height over it, and the way it looks there (heading clockwise
 * from north, pitch up from the level). `eye` and `look` are in the drawing, the world centred on `centre`.
 */
export function standOver(eye: Vec3, look: Vec3, centre: Vec3, r: number, radius_m: number, axes: Axes): { lat_deg: number; lon_deg: number; height_m: number; heading_deg: number; pitch_deg: number } | null {
  const v: Vec3 = [eye[0] - centre[0], eye[1] - centre[1], eye[2] - centre[2]];
  const d = Math.hypot(v[0], v[1], v[2]);
  if (!(r > 0) || !(d > r) || !(radius_m > 0)) return null;
  const up = intoAxes(norm(v), axes);
  const fwd = intoAxes(norm([look[0] - eye[0], look[1] - eye[1], look[2] - eye[2]]), axes);
  // East and north on the ground there; at a pole, east is taken along y.
  let east: Vec3 = [-up[1], up[0], 0];
  if (Math.hypot(east[0], east[1]) < 1e-9) east = [0, 1, 0];
  east = norm(east);
  const north: Vec3 = [up[1] * east[2] - up[2] * east[1], up[2] * east[0] - up[0] * east[2], up[0] * east[1] - up[1] * east[0]];
  const deg = 180 / Math.PI;
  return {
    lat_deg: Math.asin(Math.max(-1, Math.min(1, up[2]))) * deg,
    lon_deg: Math.atan2(up[1], up[0]) * deg,
    height_m: ((d - r) / r) * radius_m,
    heading_deg: (((Math.atan2(dot(fwd, east), dot(fwd, north)) * deg) % 360) + 360) % 360,
    pitch_deg: Math.asin(Math.max(-1, Math.min(1, dot(fwd, up)))) * deg,
  };
}

/** The star's hour at a longitude, degrees: 0 at its noon, over 0 after it. `toStar` is the way to it in the drawing. */
export function starHour(lon_deg: number, toStar: Vec3, axes: Axes): number {
  const s = intoAxes(toStar, axes);
  return ((((lon_deg - (Math.atan2(s[1], s[0]) * 180) / Math.PI + 180) % 360) + 360) % 360) - 180;
}

/** The orbit camera of a view about the world at its centre: turned `yaw` about the pole, raised `pitch`, at `dist`. */
export interface Orbit {
  yaw: number;
  pitch: number;
  dist: number;
}

/**
 * The orbit camera as a postcard's camera keeps it (PC2): the eye as a unit direction from the world's centre and a
 * distance in the world's radii (`r` its drawn radius). The view's up is the frame's pole, and where it looks follows
 * from these (`grazeLook`), so nothing more is needed to draw the same picture again.
 */
export function orbitEye(o: Orbit, r: number): { dir: Vec3; radii: number } | null {
  if (!(r > 0) || !(o.dist > 0)) return null;
  const c = Math.cos(o.pitch);
  return { dir: [c * Math.cos(o.yaw), c * Math.sin(o.yaw), Math.sin(o.pitch)], radii: o.dist / r };
}

/** The orbit camera that puts the eye at `dir` (from the centre), `radii` world radii out (the inverse of orbitEye). */
export function orbitOf(dir: Vec3, radii: number, r: number): Orbit {
  const d = norm(dir);
  return { yaw: Math.atan2(d[1], d[0]), pitch: Math.asin(Math.max(-1, Math.min(1, d[2]))), dist: radii * r };
}

/** How far out the near plane goes, as a share of the way to the nearest world's surface: nothing drawn is that close. */
const NEAR_SHARE = 0.01;

/**
 * The least the near plane may be, for an eye `eye` whose view turns about something `dist` away, among `worlds` (middle
 * and radius, all in the drawing's units). A near plane held in close leaves the depth buffer too few steps far off to
 * tell a world's clouds from the ground 0.2% of a radius under them, so it goes out as the eye does.
 */
export function nearOut(eye: readonly [number, number, number], dist: number, worlds: readonly { at: readonly [number, number, number]; r: number }[]): number {
  let clear = dist;
  for (const w of worlds) clear = Math.min(clear, Math.hypot(eye[0] - w.at[0], eye[1] - w.at[1], eye[2] - w.at[2]) - w.r);
  return Math.max(0, clear * NEAR_SHARE);
}
