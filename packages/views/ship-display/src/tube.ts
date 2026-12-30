// The drawing kit of the ship's own two-colour screen (RG2): everything on it is put where the curved glass shows it, so
// lines stay smooth at any size, and is laid out in hundredths of the picture, so a card, a phone and a wall of screens
// hold the same display. Pure: sizes and points in, path text out.
import { drawn, ontoGlass } from "../../../ui-contract/src/index.ts";

export type Pt = readonly [number, number];
export type V3 = [number, number, number];

export interface Tube {
  w: number;
  h: number;
  /** A hundredth of the picture, and the size of its letters. */
  u: number;
  fs: number;
  /** Too narrow for the tapes: two figures stand at the foot instead. */
  narrow: boolean;
  /** Clear of the glass's rim. */
  edge: { x: number; y: number };
  tape: { top: number; foot: number; mid: number; half: number };
  onto: (x: number, y: number) => Pt;
  /** A path through points, bent as the glass bends it; nothing where any point is behind the eye. */
  draw: (ps: readonly (Pt | null)[], close?: boolean) => string;
  /** A long line some of whose points cannot be seen: the pieces that can. */
  pieces: (ps: readonly (Pt | null)[]) => string;
  /** Where words stand, turned as the glass turns a level line there. */
  stand: (x: number, y: number) => string;
  box: (x: number, y: number, wide: number, high: number) => string;
  ring: (x: number, y: number, r: number, n?: number) => string;
  diamond: (x: number, y: number, r: number) => string;
  /** Four corners round a spot. */
  /** A vector beam's bright points, where it turns. */
  points(ps: readonly (Pt | null)[]): string;
  brackets: (x: number, y: number, r: number) => string;
}

/** A long line is bent in pieces of this many pixels. */
const PIECE = 24;

export function tube(w: number, h: number, glass = 0): Tube {
  const u = Math.min(h, w * 0.62) / 100;
  const fs = Math.max(11, 2.9 * u);
  const onto = (x: number, y: number): Pt => {
    const [a, b] = ontoGlass(x / w, y / h, glass);
    return [a * w, b * h];
  };
  const run = (ps: readonly Pt[]): string => {
    let d = "";
    ps.forEach((p, i) => {
      const q = ps[i - 1];
      const n = q && glass > 0 ? Math.max(1, Math.min(40, Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / PIECE))) : 1;
      for (let k = 1; k <= n; k++) {
        const s = k / n;
        const [x, y] = onto(q ? q[0] + (p[0] - q[0]) * s : p[0], q ? q[1] + (p[1] - q[1]) * s : p[1]);
        d += `${i ? "L" : "M"}${drawn(x)} ${drawn(y)}`;
      }
    });
    return d;
  };
  const draw = (ps: readonly (Pt | null)[], close = false): string => {
    if (!ps.length || ps.some((p) => !p)) return "";
    const all = ps as readonly Pt[];
    return close ? run([...all, all[0]!]) + "Z" : run(all);
  };
  const pieces = (ps: readonly (Pt | null)[]): string => {
    let d = "";
    let on: Pt[] = [];
    for (const p of [...ps, null]) {
      if (p) on.push(p);
      else {
        if (on.length > 1) d += run(on);
        on = [];
      }
    }
    return d;
  };
  const stand = (x: number, y: number): string => {
    const [a, b, c] = [onto(x - 8, y), onto(x + 8, y), onto(x, y)];
    return `translate(${drawn(c[0])} ${drawn(c[1])}) rotate(${drawn((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI, 2)})`;
  };
  return {
    w,
    h,
    u,
    fs,
    narrow: w < 60 * fs * 0.75 || w < h * 1.05,
    edge: { x: Math.max(12, 0.055 * w), y: Math.max(12, 0.065 * h) },
    tape: { top: 0.22 * h, foot: 0.68 * h, mid: 0.45 * h, half: 0.23 * h },
    onto,
    draw,
    pieces,
    stand,
    box: (x, y, wide, high) => draw([[x, y], [x + wide, y], [x + wide, y + high], [x, y + high]], true),
    ring: (x, y, r, n = 28) => draw(Array.from({ length: n }, (_, i) => [x + r * Math.cos((2 * Math.PI * i) / n), y + r * Math.sin((2 * Math.PI * i) / n)] as Pt), true),
    diamond: (x, y, r) => draw([[x, y - r], [x + r, y], [x, y + r], [x - r, y]], true),
    points: (ps) => ps.flatMap((p) => (p ? [draw(Array.from({ length: 8 }, (_, i) => [p[0] + 0.42 * u * Math.cos((Math.PI * i) / 4), p[1] + 0.42 * u * Math.sin((Math.PI * i) / 4)] as Pt), true)] : [])).join(""),
    brackets: (x, y, r) => {
      const k = 0.42 * r;
      return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => draw([[x + a * r, y + b * (r - k)], [x + a * r, y + b * r], [x + a * (r - k), y + b * r]])).join("");
    },
  };
}

// ── Where the screen looks ──────────────────────────────────────────────────────────────────────────────────────────

export interface Lens {
  eye: V3;
  fwd: V3;
  up: V3;
  fov_deg: number;
}
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
export const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
export const norm = (a: readonly number[]): V3 => {
  const l = Math.hypot(a[0]!, a[1]!, a[2]!) || 1;
  return [a[0]! / l, a[1]! / l, a[2]! / l];
};
export const plus = (a: readonly number[], b: readonly number[], k = 1): V3 => [a[0]! + b[0]! * k, a[1]! + b[1]! * k, a[2]! + b[2]! * k];
export const less = (a: readonly number[], b: readonly number[]): V3 => plus(a, b, -1);

/** Where a point is seen on a picture, or null behind the eye; and how many pixels a metre is there. */
export function eyeOf(l: Lens, w: number, h: number): { point: (p: readonly number[]) => Pt | null; way: (d: readonly number[]) => Pt | null; scale: (p: readonly number[]) => number } {
  const right = norm(cross(l.fwd, l.up));
  const top = cross(right, l.fwd);
  const focal = h / 2 / Math.tan((l.fov_deg * Math.PI) / 360);
  const way = (d: readonly number[]): Pt | null => {
    const z = dot(d, l.fwd);
    return z > 0.02 * Math.hypot(d[0]!, d[1]!, d[2]!) ? [w / 2 + (dot(d, right) / z) * focal, h / 2 - (dot(d, top) / z) * focal] : null;
  };
  return { way, point: (p) => way(less(p, l.eye)), scale: (p) => focal / Math.max(1e-9, dot(less(p, l.eye), l.fwd)) };
}
