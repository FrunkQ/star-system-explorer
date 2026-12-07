// Where a camera-relative point falls on a stage's picture, and which drawn item a press lands on (world stage design,
// section 3). One copy of the projection the world layer draws with (three.js `lookAt` from the origin along
// `forward`, `up` rolled square to it), so labels, pins and presses sit exactly on what is drawn. Pure: tested in node.
import type { Vec3 } from "../frames.ts";

/** A stage camera: at the origin, looking along `forward`, display units (rendering rule 3). */
export interface StageCamera {
  forward: Vec3;
  up: Vec3;
  /** Vertical field of view, radians (perspective). */
  fovY: number;
  near?: number;
  far?: number;
  /** Seen straight on, sizes kept whatever the distance: the view's width and height in display units. */
  ortho?: { width: number; height: number; near: number; far: number };
}

/** The camera's right, true up and forward, unit length (forward × up is right, as three.js `lookAt` builds them). */
export function cameraAxes(c: Pick<StageCamera, "forward" | "up">): { f: Vec3; r: Vec3; u: Vec3 } {
  const fl = Math.hypot(c.forward[0], c.forward[1], c.forward[2]) || 1;
  const f: Vec3 = [c.forward[0] / fl, c.forward[1] / fl, c.forward[2] / fl];
  let r: Vec3 = [f[1] * c.up[2] - f[2] * c.up[1], f[2] * c.up[0] - f[0] * c.up[2], f[0] * c.up[1] - f[1] * c.up[0]];
  let rl = Math.hypot(r[0], r[1], r[2]);
  if (rl < 1e-9) {
    // Up along the line of sight: any square right will do.
    r = Math.abs(f[2]) < 0.9 ? [f[1], -f[0], 0] : [0, f[2], -f[1]];
    rl = Math.hypot(r[0], r[1], r[2]) || 1;
  }
  r = [r[0] / rl, r[1] / rl, r[2] / rl];
  const u: Vec3 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  return { f, r, u };
}

/** Pixels per display unit at unit depth (perspective), or per display unit outright (ortho), for a picture `h` high. */
export function pixelScale(c: StageCamera, w: number, h: number): number {
  return c.ortho ? w / c.ortho.width : h / 2 / Math.tan(c.fovY / 2);
}

/**
 * A camera-relative point on a picture `w` by `h` pixels (any pixels: CSS for labels, drawing pixels for the 2D
 * painter): x right, y down from the top left, and its depth along the line of sight. Null behind the camera.
 */
export function projectPoint(c: StageCamera, w: number, h: number, p: readonly [number, number, number]): { x: number; y: number; depth: number } | null {
  const { f, r, u } = cameraAxes(c);
  const z = p[0] * f[0] + p[1] * f[1] + p[2] * f[2];
  const x = p[0] * r[0] + p[1] * r[1] + p[2] * r[2];
  const y = p[0] * u[0] + p[1] * u[1] + p[2] * u[2];
  const k = pixelScale(c, w, h);
  if (c.ortho) return { x: w / 2 + x * k, y: h / 2 - y * k, depth: z };
  if (!(z > 0)) return null;
  return { x: w / 2 + (x * k) / z, y: h / 2 - (y * k) / z, depth: z };
}

/** A drawn disc's radius in pixels: `radius` display units at `depth`. */
export function discPx(c: StageCamera, w: number, h: number, radius: number, depth: number): number {
  const k = pixelScale(c, w, h);
  return c.ortho ? radius * k : (radius * k) / Math.max(1e-9, depth);
}

/**
 * The item a press at (x, y) lands on: anywhere on its drawn disc, or within `reach_px` of its centre, the nearest
 * centre winning; null on empty sky.
 */
export function pickItem(c: StageCamera, w: number, h: number, items: readonly { id: string; rel: readonly [number, number, number]; radius: number }[], x: number, y: number, reach_px = 12): string | null {
  let best: { id: string; d: number } | null = null;
  for (const it of items) {
    const p = projectPoint(c, w, h, it.rel);
    if (!p) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d > Math.max(reach_px, discPx(c, w, h, it.radius, p.depth) + 2)) continue;
    if (!best || d < best.d) best = { id: it.id, d };
  }
  return best?.id ?? null;
}
