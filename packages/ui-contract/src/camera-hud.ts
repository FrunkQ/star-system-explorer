// The camera HUD for Fly (Alex, 10 Dec 2026: "stuff used in flight/space sims to help orientate - arrows pointing at nearby
// offscreen objects... artificial horizon"): the sums only, pure and tested; the view draws them over the picture.
// Presentation only: it reads the camera and where things are drawn, and changes nothing.
import type { Vec3 } from "./pose.ts";

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The camera's axes: where it looks, the picture's up and right (unit vectors, square to each other). */
export interface HudAxes {
  f: Vec3;
  u: Vec3;
  r: Vec3;
}

/**
 * The artificial horizon against a vertical (a world's local vertical near it, else the frame's pole): `pitch`, the
 * line of sight's angle above the level, radians; `bank`, how far the level line is turned on screen, radians,
 * clockwise positive (as SVG turns); `x`, `y`, where the level line crosses the middle of the picture, in pixels from
 * the point the camera looks at (y down). `k` is pixels per unit of tangent (half the height over tan of half the
 * field).
 */
export function horizonOf(ax: HudAxes, vert: Vec3, k: number): { pitch: number; bank: number; x: number; y: number } {
  const vr = dot(ax.r, vert);
  const vu = dot(ax.u, vert);
  const pitch = Math.asin(Math.max(-1, Math.min(1, dot(ax.f, vert))));
  const n = Math.hypot(vr, vu);
  if (!(n > 1e-9)) return { pitch, bank: 0, x: 0, y: 0 };
  // The level line lies square to the vertical as the picture shows it; looking up, it sits below the middle.
  const t = Math.tan(Math.max(-1.55, Math.min(1.55, pitch))) * k;
  return { pitch, bank: Math.atan2(vr, vu), x: -(vr / n) * t, y: (vu / n) * t };
}

/** Something drawn that the HUD may point at. */
export interface HudThing {
  id: string;
  name: string;
  at: Vec3;
}
/** An arrow at the picture's edge toward something out of sight: where (pixels in the view), which way (radians, SVG
 * turns: 0 points right, positive turns clockwise) and how far away it is (display units). */
export interface EdgeMark {
  id: string;
  name: string;
  x: number;
  y: number;
  angle: number;
  dist: number;
}

/**
 * Arrows for the nearest things out of sight (behind the camera or past the picture's edge), at most `most`, laid on
 * a box `inset` pixels inside the picture. `centre` is the point the camera looks at, in pixels; `w` and `h` the
 * picture's size.
 */
export function edgeMarks(eye: Vec3, ax: HudAxes, k: number, w: number, h: number, centre: [number, number], things: readonly HudThing[], most = 6, inset = 30): EdgeMark[] {
  const out: EdgeMark[] = [];
  const left = centre[0] - inset;
  const right = w - inset - centre[0];
  const up = centre[1] - inset;
  const down = h - inset - centre[1];
  for (const t of things) {
    const rel: Vec3 = [t.at[0] - eye[0], t.at[1] - eye[1], t.at[2] - eye[2]];
    const dist = Math.hypot(...rel);
    if (!(dist > 0)) continue;
    const x = dot(rel, ax.r);
    const y = -dot(rel, ax.u);
    const z = dot(rel, ax.f);
    if (z > 0) {
      const px = (x / z) * k;
      const py = (y / z) * k;
      if (px > -left && px < right && py > -up && py < down) continue;
    }
    // Which way on the screen: straight behind with no lean, point down.
    let dx = x;
    let dy = y;
    if (Math.hypot(dx, dy) < 1e-12 * dist) ((dx = 0), (dy = 1));
    const s = Math.min(dx > 0 ? right / dx : dx < 0 ? -left / dx : Infinity, dy > 0 ? down / dy : dy < 0 ? -up / dy : Infinity);
    out.push({ id: t.id, name: t.name, x: centre[0] + dx * s, y: centre[1] + dy * s, angle: Math.atan2(dy, dx), dist });
  }
  return out.sort((a, b) => a.dist - b.dist).slice(0, Math.max(0, most));
}

/** A place over a world from an eye (display units about its centre) and the world's axes (x to longitude 0, z its
 * pole, y east): latitude and longitude in degrees (east positive) and the distance from the centre. */
export function overPlace(eye: Vec3, axes: readonly [Vec3, Vec3, Vec3]): { lat: number; lon: number; d: number } {
  const d = Math.hypot(...eye);
  if (!(d > 0)) return { lat: 0, lon: 0, d: 0 };
  const lat = (Math.asin(Math.max(-1, Math.min(1, dot(eye, axes[2]) / d))) * 180) / Math.PI;
  const lon = (Math.atan2(dot(eye, axes[1]), dot(eye, axes[0])) * 180) / Math.PI;
  return { lat, lon, d };
}
/** The eye over a latitude and longitude (degrees, east positive) at distance `d` from the centre: back from `overPlace`. */
export function eyeAtPlace(lat: number, lon: number, d: number, axes: readonly [Vec3, Vec3, Vec3]): Vec3 {
  const la = (lat * Math.PI) / 180;
  const lo = (lon * Math.PI) / 180;
  const c = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
  return [0, 1, 2].map((i) => d * (c[0]! * axes[0][i]! + c[1]! * axes[1][i]! + c[2]! * axes[2][i]!)) as Vec3;
}

/**
 * A latitude or longitude as a person types it: "-11.2", "11.2 S", "114°E", "114 e". `kind` says which: N and S for a
 * latitude, E and W for a longitude. Null when it cannot be read or is out of range.
 */
export function readAngle(text: string, kind: "lat" | "lon"): number | null {
  const m = /^\s*([+-]?\d+(?:[.,]\d+)?)\s*°?\s*([nsewNSEW])?\s*$/.exec(text);
  if (!m) return null;
  let v = Number(m[1]!.replace(",", "."));
  const hemi = m[2]?.toLowerCase();
  if (hemi) {
    if (kind === "lat" ? !"ns".includes(hemi) : !"ew".includes(hemi)) return null;
    if (hemi === "s" || hemi === "w") v = -Math.abs(v);
  }
  if (!Number.isFinite(v)) return null;
  if (kind === "lat") return Math.abs(v) <= 90 ? v : null;
  return Math.abs(v) <= 360 ? ((((v + 180) % 360) + 360) % 360) - 180 : null;
}
