// A base on uneven ground (BM1; Alex, 26 Dec 2026: "each building on its own levelling plkatform rather that them all as a
// whole - sloped corridirs between", "or chunks"). Rooms that share a wall make one chunk, level throughout; a passage
// with something at each of its ends and nothing at its sides is a ramp between two chunks. Each chunk stands at its own
// height, the highest ground under it, raised where a ramp would be too steep to climb or would run into the land. A row
// of panels is a chunk of its own. Read when a base is stood on the ground as drawn, so every base does it, whoever laid
// it out. Pure numbers, in the design's own (y, z).
import { laidOf, type RoomAt } from "./room-pieces.ts";

type P2 = [number, number];

/** The steepest a passage runs, a rise for each metre along: steps past this (authored, fudge register "Built things on the ground"). */
export const RAMP_MOST = 0.3;

export interface Ramp {
  key: string;
  /** The chunks at its two ends. */
  a: number;
  b: number;
  /** Its middle at the first end, the way along it, and how long it is. */
  from: P2;
  along: P2;
  length_m: number;
}

export interface Floors {
  /** How many level chunks there are; the first is the one the design's own root stands in. */
  chunks: number;
  ramps: Ramp[];
  /** Which floor each thing stands on: a chunk's number, or `chunks` and the ramp's. */
  of: ReadonlyMap<string, number>;
}

/** A thing that stands level by itself: a row of panels, a dome, a tank. */
export interface Apart {
  key: string;
}

/** The floors of a build's rooms; null when it is all one. */
export function floorsOf(rooms: readonly RoomAt[], apart: readonly Apart[] = []): Floors | null {
  const down = rooms.filter((r) => !r.upper);
  if (down.length + apart.length < 2) return null;
  const box = down.map((r) => {
    const o = laidOf(r).o;
    return [0, 1].map((k) => [Math.min(...o.map((p) => p[k]!)), Math.max(...o.map((p) => p[k]!))] as P2) as [P2, P2];
  });
  const cell = (i: number) => down[i]!.shape.cell_m ?? 2 * down[i]!.shape.radius_m;
  /** The axis two rooms meet along (0: y), and which side of the first the second is; null when they do not. */
  const meet = (i: number, k: number): { axis: 0 | 1; side: -1 | 1 } | null => {
    const near = 0.2 * Math.min(cell(i), cell(k));
    for (const axis of [0, 1] as const) {
      const [p, q, s, t] = [box[i]![axis], box[k]![axis], box[i]![1 - axis]!, box[k]![1 - axis]!];
      if (Math.min(s[1], t[1]) - Math.max(s[0], t[0]) < 0.5) continue;
      if (Math.abs(q[0] - p[1]) < near) return { axis, side: 1 };
      if (Math.abs(p[0] - q[1]) < near) return { axis, side: -1 };
    }
    return null;
  };
  const by = down.map((_, i) => down.flatMap((_, k) => (k === i ? [] : [{ k, m: meet(i, k) }])).filter((x) => x.m !== null) as { k: number; m: { axis: 0 | 1; side: -1 | 1 } }[]);
  const ramps = new Map<number, { axis: 0 | 1; ends: [number, number] }>();
  down.forEach((r, i) => {
    const s = r.shape;
    if (s.radius_m > 0.6 * cell(i) || s.opening || s.roof || s.round_ends) return;
    if (by[i]!.some((x) => ramps.has(x.k))) return;
    const axis = by[i]![0]?.m.axis;
    if (axis === undefined || by[i]!.some((x) => x.m.axis !== axis)) return;
    // Its long way, where it has one.
    const [ly, lz] = box[i]!.map((b) => b[1] - b[0]) as P2;
    if (Math.abs(ly - lz) > 0.5 && (ly > lz ? 0 : 1) !== axis) return;
    const ends = ([-1, 1] as const).map((side) => by[i]!.filter((x) => x.m.side === side));
    if (ends.some((e) => e.length !== 1)) return;
    ramps.set(i, { axis, ends: [ends[0]![0]!.k, ends[1]![0]!.k] });
  });
  // What touches, but for the ramps, is one chunk.
  const chunk = new Array<number>(down.length).fill(-1);
  let chunks = 0;
  const fill = (i: number) => {
    const edge = [i];
    chunk[i] = chunks;
    for (const a of edge) for (const { k } of by[a]!) if (!ramps.has(k) && chunk[k]! < 0) ((chunk[k] = chunks), edge.push(k));
    chunks++;
  };
  down.forEach((_, i) => !ramps.has(i) && chunk[i]! < 0 && fill(i));
  // A passage that leaves a chunk and comes back to it lies level with it.
  for (const [i, r] of ramps) if (chunk[r.ends[0]] === chunk[r.ends[1]]) ((chunk[i] = chunk[r.ends[0]]!), ramps.delete(i));
  const of = new Map<string, number>();
  const out: Ramp[] = [];
  down.forEach((r, i) => chunk[i]! >= 0 && of.set(r.key, chunk[i]!));
  for (const a of apart) of.set(a.key, chunks++);
  if (chunks < 2) return null;
  for (const [i, r] of ramps) {
    const [p, q] = [box[i]![r.axis], box[i]![1 - r.axis]!];
    const mid = (q[0] + q[1]) / 2;
    of.set(down[i]!.key, chunks + out.length);
    out.push({ key: down[i]!.key, a: chunk[r.ends[0]]!, b: chunk[r.ends[1]]!, from: r.axis ? [mid, p[0]] : [p[0], mid], along: r.axis ? [0, 1] : [1, 0], length_m: p[1] - p[0] });
  }
  return { chunks, ramps: out, of };
}

/** The height of each chunk over a level base: `ground` is the land's height at a point, `feet` the points each floor
 * stands on. */
export function chunkLevels(f: Floors, feet: readonly { at: P2; on: number }[], ground: (y: number, z: number) => number): number[] {
  const level = new Array<number>(f.chunks).fill(-Infinity);
  const under: { r: Ramp; t: number; g: number }[] = [];
  for (const { at, on } of feet) {
    const g = ground(...at);
    if (on < f.chunks) level[on] = Math.max(level[on]!, g);
    else {
      const r = f.ramps[on - f.chunks]!;
      under.push({ r, t: shareAlong(r, ...at), g });
    }
  }
  const least = Math.min(...level.filter(Number.isFinite), ...under.map((u) => u.g));
  for (let i = 0; i < level.length; i++) if (!Number.isFinite(level[i]!)) level[i] = Number.isFinite(least) ? least : 0;
  // Only ever up, so it settles: a floor is made up, never dug in.
  for (let pass = 0, moved = true; moved && pass < 200; pass++) {
    moved = false;
    for (const r of f.ramps) {
      const most = RAMP_MOST * r.length_m;
      const [lo, hi] = level[r.a]! < level[r.b]! ? [r.a, r.b] : [r.b, r.a];
      if (level[hi]! - level[lo]! > most + 1e-6) ((level[lo] = level[hi]! - most), (moved = true));
    }
    for (const { r, t, g } of under) {
      const d = g - (level[r.a]! + (level[r.b]! - level[r.a]!) * t);
      if (d > 0.01) ((level[r.a] = level[r.a]! + d), (level[r.b] = level[r.b]! + d), (moved = true));
    }
  }
  return level;
}

const shareAlong = (r: Ramp, y: number, z: number) => Math.min(1, Math.max(0, ((y - r.from[0]) * r.along[0] + (z - r.from[1]) * r.along[1]) / r.length_m));

/** How far a point on a floor is lifted, and how fast that changes along y and z. */
export function liftOf(f: Floors, level: readonly number[], on: number, y: number, z: number): { up: number; slope: P2 } {
  if (on < f.chunks) return { up: level[on]!, slope: [0, 0] };
  const r = f.ramps[on - f.chunks]!;
  const k = (level[r.b]! - level[r.a]!) / r.length_m;
  return { up: level[r.a]! + (level[r.b]! - level[r.a]!) * shareAlong(r, y, z), slope: [k * r.along[0], k * r.along[1]] };
}
