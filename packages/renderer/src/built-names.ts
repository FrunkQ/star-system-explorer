// The names of what stands on the ground, where the eye sees them: over each thing's top, nearest first, none laid over
// another. The Chart writes them (ground diagram); pure, so a test can stand where the eye does.
import type { BuiltStand, BuiltThing } from "./ground-built.ts";

type V3 = readonly [number, number, number];
export interface NamedTop {
  id: string;
  name: string;
  /** It belongs to another that stands here and carries that one's name: `name` is only what it adds, and it waits its turn. */
  of?: string;
  at: V3;
}
export interface GroundLens {
  eye: V3;
  fwd: V3;
  up: V3;
  fov_deg: number;
}
export interface NameSeen {
  id: string;
  name: string;
  x: number;
  y: number;
}

/** A label's size on the picture, pixels: a letter's width, a line's height, and how far over its thing it is written. */
const LABEL = { letter: 6.6, line: 16, over: 8 } as const;

/** Where a name is written for each thing that stands: the middle of it, at its top. */
export function topsOf(stands: readonly { thing: BuiltThing; stand: BuiltStand }[]): NamedTop[] {
  return stands.map(({ thing, stand }) => {
    const of = stands.map((s) => s.thing).filter((t) => t.name && thing.name.startsWith(`${t.name} `)).sort((a, b) => a.name.length - b.name.length)[0];
    return { id: thing.id, name: of ? thing.name.slice(of.name.length + 1) : thing.name, ...(of ? { of: of.id } : {}), at: [stand.origin[0], stand.origin[1], stand.origin[2] + thing.model.bounds[1][0]] };
  });
}

/** The names in view, at most `most`: a base before what belongs to it, then the nearest first, and one that would lie over a nearer one is left out. */
export function namesSeen(tops: readonly NamedTop[], lens: GroundLens, w: number, h: number, most = 12): NameSeen[] {
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const side = cross(lens.fwd, lens.up);
  const l = Math.hypot(...side) || 1;
  const right: V3 = [side[0] / l, side[1] / l, side[2] / l];
  const top = cross(right, lens.fwd);
  const focal = h / 2 / Math.tan((lens.fov_deg * Math.PI) / 360);
  const out: (NameSeen & { half: number })[] = [];
  const near = tops.map((t) => ({ t, d: [t.at[0] - lens.eye[0], t.at[1] - lens.eye[1], t.at[2] - lens.eye[2]] as V3 })).sort((a, b) => Number(!!a.t.of) - Number(!!b.t.of) || dot(a.d, a.d) - dot(b.d, b.d));
  for (const { t, d } of near) {
    const z = dot(d, lens.fwd);
    if (!t.name || z < 1) continue;
    const half = (t.name.length * LABEL.letter) / 2;
    const [x, y] = [w / 2 + (dot(d, right) / z) * focal, h / 2 - (dot(d, top) / z) * focal - LABEL.over];
    if (x < half || x > w - half || y < LABEL.line || y > h) continue;
    if (out.some((o) => Math.abs(o.x - x) < o.half + half + LABEL.over && Math.abs(o.y - y) < LABEL.line)) continue;
    out.push({ id: t.id, name: t.name, x, y, half });
    if (out.length === most) break;
  }
  return out.map(({ half: _, ...o }) => o);
}
