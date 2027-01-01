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
  /** In a picture shared with other levels: the turn from this one's axes to those they are all told in, as three rows
   * (left out: the same). */
  axes?: readonly (readonly number[])[];
  /**
   * Where the line of sight meets the picture, as shares of its width and height from the top left (absent: the
   * middle, 0.5 and 0.5). A view moves it to the middle of the part of the picture nothing covers (the side card), so
   * the subject is never drawn under the card (PRESS2, 7 Dec 2026). Shares, so labels in CSS pixels, the 2D painter in
   * drawing pixels and a still of another size all agree.
   */
  centre?: readonly [number, number];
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
  const cx = w * (c.centre?.[0] ?? 0.5);
  const cy = h * (c.centre?.[1] ?? 0.5);
  if (c.ortho) return { x: cx + x * k, y: cy - y * k, depth: z };
  if (!(z > 0)) return null;
  return { x: cx + (x * k) / z, y: cy - (y * k) / z, depth: z };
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

/** The share of the picture's width and height where its middle is once `clear` (insets in pixels, of a picture `w` by
 * `h`) is left out: the line of sight goes through the middle of what nothing covers. */
export function clearCentre(w: number, h: number, clear: { left?: number; top?: number; right?: number; bottom?: number } | null | undefined): [number, number] {
  if (!clear || !(w > 0) || !(h > 0)) return [0.5, 0.5];
  const l = Math.max(0, clear.left ?? 0);
  const r = Math.max(0, clear.right ?? 0);
  const t = Math.max(0, clear.top ?? 0);
  const b = Math.max(0, clear.bottom ?? 0);
  // Never more than half the picture left out on a side: a card as wide as the view would put the subject off it.
  const lo = (x: number, of: number) => Math.min(x, of / 2);
  return [(lo(l, w) + (w - lo(r, w))) / 2 / w, (lo(t, h) + (h - lo(b, h))) / 2 / h];
}

type Rect = { left: number; top: number; right: number; bottom: number; width: number; height: number };
/** How far a card (`over`, a page rectangle) lies over a picture (`pic`), as insets in from the picture's sides: from the
 * side nearer the card's middle, or from the top or foot for a sheet wider than three fifths of the picture. Null when
 * it does not lie over the picture. A small gap keeps a world off the card's edge. */
export function coverOf(pic: Rect, over: Rect, gap = 12): { left: number; top: number; right: number; bottom: number } | null {
  if (!(pic.width > 0 && pic.height > 0 && over.width > 0 && over.height > 0)) return null;
  if (over.right <= pic.left || over.left >= pic.right || over.bottom <= pic.top || over.top >= pic.bottom) return null;
  const none = { left: 0, top: 0, right: 0, bottom: 0 };
  if (over.width > pic.width * 0.6) {
    const mid = (over.top + over.bottom) / 2;
    return mid > (pic.top + pic.bottom) / 2 ? { ...none, bottom: Math.min(pic.height, pic.bottom - over.top + gap) } : { ...none, top: Math.min(pic.height, over.bottom - pic.top + gap) };
  }
  const mid = (over.left + over.right) / 2;
  return mid > (pic.left + pic.right) / 2 ? { ...none, right: Math.min(pic.width, pic.right - over.left + gap) } : { ...none, left: Math.min(pic.width, over.right - pic.left + gap) };
}

/** Whether two insets are the same to the pixel (null for none). */
export function sameCover(a: { left: number; top: number; right: number; bottom: number } | null | undefined, b: { left: number; top: number; right: number; bottom: number } | null | undefined): boolean {
  if (!a || !b) return !a === !b;
  return Math.round(a.left) === Math.round(b.left) && Math.round(a.top) === Math.round(b.top) && Math.round(a.right) === Math.round(b.right) && Math.round(a.bottom) === Math.round(b.bottom);
}
