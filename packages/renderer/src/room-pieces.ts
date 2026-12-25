// Prefabricated rooms (a part whose shape's look is "room"): square cells on legs, joined side by side into a base. A
// room is a whole number of cells each way, or has one end or both rounded; where it meets another room its edge runs
// straight through, and where it does not it is chamfered, with a window or a door in each cell of its wall. The ground
// (ground-built.ts) and the Shipyard (builder-shapes.ts) draw the same pieces. Pure numbers.
import type { Part } from "../../ui-contract/src/index.ts";
import type { Piece, SystemKind } from "./ship-design.ts";

type P2 = [number, number];

/** What a room is laid out from: a placed part's own numbers (ship-build.ts `PlacedPart`). */
export interface RoomAt {
  key: string;
  shape: Part["shape"];
  /** Its underside's height, and its middle across. */
  x0: number;
  y: number;
  z: number;
  /** Quarter turns: 0 has its span along z. */
  turn_deg: number;
  /** It stands on another room's roof, so it has no legs. */
  upper: boolean;
}

// The look of a prefab, metres: authored for the picture (fudge register, JD3-rooms).
/** How far a wall leans in at the roof and the floor, and over what height. */
const CHAMFER = 0.45;
const SILL = 0.28;
/** The gap under the floor that the legs stand in. */
const CLEAR = 0.7;
const POST_R = 0.09;
const POST_UP = 0.4;
const PLATE = { gap: 0.16, thick: 0.05 } as const;
const WINDOW = { half: 0.85, lo: 0.52, hi: 0.76, proud: 0.03 } as const;
const DOOR = { half: 0.75, lo: 0.06, hi: 0.72 } as const;
const GATE_HALF_CELLS = 0.92;
const ARC = 10;

/** A room's outline, anticlockwise in (y, z), from its half-width, its span and its rounded ends. */
export function roomOutline(s: Part["shape"], turn_deg = 0): P2[] {
  const w = s.radius_m;
  const h = (s.span_m ?? 2 * w) / 2;
  const ends = s.round_ends ?? 0;
  const out: P2[] = [];
  const arc = (from: number, cz: number) => {
    for (let i = 0; i <= ARC; i++) {
      const a = from + (i * Math.PI) / ARC;
      out.push([w * Math.cos(a), cz + w * Math.sin(a)]);
    }
  };
  if (ends > 1) arc(Math.PI, -h + w);
  else out.push([-w, -h], [w, -h]);
  if (ends > 0) arc(0, h - w);
  else out.push([w, h], [-w, h]);
  // A full disc's two arcs meet: the doubled points go.
  const kept = out.filter((p, i) => {
    const q = out[(i + 1) % out.length]!;
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6;
  });
  const q = ((Math.round(turn_deg / 90) % 4) + 4) % 4;
  return kept.map(([y, z]) => (q === 0 ? [y, z] : q === 1 ? [z, -y] : q === 2 ? [-y, -z] : [-z, y]));
}

/** A convex outline with each edge moved in by its own distance (out when negative). */
export function insetBy(o: readonly P2[], d: readonly number[]): P2[] {
  const n = o.length;
  const line = (i: number) => {
    const a = o[i]!;
    const b = o[(i + 1) % n]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const u: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    // Anticlockwise, so the inside is on the left.
    return { u, p: [a[0] - u[1] * d[i]!, a[1] + u[0] * d[i]!] as P2 };
  };
  return o.map((_, i) => {
    const a = line((i + n - 1) % n);
    const b = line(i);
    const det = a.u[0] * b.u[1] - a.u[1] * b.u[0];
    if (Math.abs(det) < 1e-9) return b.p;
    const t = ((b.p[0] - a.p[0]) * b.u[1] - (b.p[1] - a.p[1]) * b.u[0]) / det;
    return [a.p[0] + t * a.u[0], a.p[1] + t * a.u[1]];
  });
}

/** The part of a rectangle inside a convex anticlockwise outline. */
function clipped(rect: readonly P2[], o: readonly P2[]): P2[] {
  let got: P2[] = [...rect];
  for (let i = 0; i < o.length && got.length; i++) {
    const a = o[i]!;
    const b = o[(i + 1) % o.length]!;
    const side = (p: P2) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const next: P2[] = [];
    got.forEach((p, k) => {
      const q = got[(k + 1) % got.length]!;
      const [sp, sq] = [side(p), side(q)];
      if (sp >= 0) next.push(p);
      if (sp * sq < 0) next.push([p[0] + ((q[0] - p[0]) * sp) / (sp - sq), p[1] + ((q[1] - p[1]) * sp) / (sp - sq)]);
    });
    got = next;
  }
  return got;
}

const areaOf = (o: readonly P2[]) => o.reduce((s, p, i) => s + p[0] * o[(i + 1) % o.length]![1] - p[1] * o[(i + 1) % o.length]![0], 0) / 2;

interface Laid {
  at: RoomAt;
  /** Its outline in the build's frame. */
  o: P2[];
}
const NEAR = 0.05;
/** The share of edge `a`-`b` a neighbour's edges cover from outside, as [from, to] along it. */
function meets(a: P2, b: P2, others: readonly Laid[], level: number): { from: number; to: number; whole: boolean }[] {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const u: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  const out: { from: number; to: number; whole: boolean }[] = [];
  for (const r of others) {
    if (Math.abs(r.at.x0 - level) > NEAR) continue;
    for (let i = 0; i < r.o.length; i++) {
      const p = r.o[i]!;
      const q = r.o[(i + 1) % r.o.length]!;
      const off = (c: P2) => Math.abs((c[0] - a[0]) * u[1] - (c[1] - a[1]) * u[0]);
      if (off(p) > NEAR || off(q) > NEAR) continue;
      const t = [p, q].map((c) => (c[0] - a[0]) * u[0] + (c[1] - a[1]) * u[1]);
      const [from, to] = [Math.max(0, Math.min(...t)), Math.min(l, Math.max(...t))];
      if (to - from < 0.5) continue;
      // Whole: all of the neighbour's edge lies on this one too.
      out.push({ from, to, whole: Math.min(...t) > -NEAR && Math.max(...t) < l + NEAR });
    }
  }
  return out;
}

const laidOf = (at: RoomAt): Laid => ({ at, o: roomOutline(at.shape, at.turn_deg).map(([y, z]) => [at.y + y, at.z + z]) });

/** One room's pieces, given every room of the build. */
export function roomPieces(at: RoomAt, all: readonly RoomAt[], system: SystemKind, label: string): Piece[] {
  const me = laidOf(at);
  const others = all.filter((r) => r.key !== at.key).map(laidOf);
  const { shape: s } = at;
  const cell = s.cell_m ?? 2 * s.radius_m;
  const [w, h] = [s.radius_m, (s.span_m ?? 2 * s.radius_m) / 2];
  const lo = at.x0 + (at.upper ? 0 : CLEAR);
  const hi = at.x0 + s.length_m;
  const out: Piece[] = [];
  const prism = (x0: number, x1: number, foot: P2[], head: P2[], tone?: Piece["tone"]) => {
    const rel = (o: P2[]) => o.map(([y, z]) => [y - at.y, z - at.z] as P2);
    out.push({ system, shape: "body", x0, x1, r0: Math.min(w, h), r1: Math.min(w, h), y: at.y, z: at.z, sides: 4, prism: { foot: rel(foot), head: rel(head) }, ...(tone ? { tone } : {}), label, part: at.key, member: at.key });
  };
  const n = me.o.length;
  const joins = me.o.map((a, i) => meets(a, me.o[(i + 1) % n]!, others, at.x0));
  // Whether an edge ends in square corners: beside a curve it can only run straight up, not reach out.
  const way = (i: number) => Math.atan2(me.o[(i + 1) % n]![1] - me.o[i % n]![1], me.o[(i + 1) % n]![0] - me.o[i % n]![0]);
  const square = (i: number) => [way(i) - way(i + n - 1), way(i + 1) - way(i)].every((t) => Math.abs(Math.sin(t)) > 0.9);
  const inset = me.o.map((a, i) => {
    const l = Math.hypot(me.o[(i + 1) % n]![0] - a[0], me.o[(i + 1) % n]![1] - a[1]);
    const j = joins[i]!.find((x) => x.to - x.from > l - 2 * NEAR);
    // Straight through where two rooms' ends match; into the other's chamfer where it is the wider wall.
    return !j ? CHAMFER : j.whole || !square(i) ? 0 : -CHAMFER;
  });
  const wall = insetBy(me.o, inset.map((d) => Math.min(0, d)));
  const roof = insetBy(me.o, inset);
  const sill = insetBy(me.o, inset.map((d) => (d > 0 ? SILL : d)));
  prism(lo, lo + SILL, sill, wall, "trim");
  prism(lo + SILL, hi - CHAMFER, wall, wall);
  prism(hi - CHAMFER, hi, wall, roof);

  // The roof's plates, one to a cell, cut to the outline.
  const turned = Math.round(at.turn_deg / 90) % 2 !== 0;
  const [half_y, half_z] = turned ? [h, w] : [w, h];
  const inside = insetBy(me.o, inset.map((d) => Math.max(0, d) + PLATE.gap));
  const ny = Math.max(1, Math.round((2 * half_y) / cell));
  const nz = Math.max(1, Math.round((2 * half_z) / cell));
  // The seams between them show the frame.
  prism(hi, hi + 0.01, inside, inside, "trim");
  for (let i = 0; i < ny; i++)
    for (let k = 0; k < nz; k++) {
      const y0 = at.y - half_y + (2 * half_y * i) / ny + PLATE.gap;
      const y1 = at.y - half_y + (2 * half_y * (i + 1)) / ny - PLATE.gap;
      const z0 = at.z - half_z + (2 * half_z * k) / nz + PLATE.gap;
      const z1 = at.z - half_z + (2 * half_z * (k + 1)) / nz - PLATE.gap;
      const plate = clipped([[y0, z0], [y1, z0], [y1, z1], [y0, z1]], inside);
      if (plate.length > 2 && areaOf(plate) > 0.4) prism(hi, hi + PLATE.thick, plate, plate);
    }

  // Each wall, a cell at a time: a post at each end of it, a window or the door in the middle where nothing joins.
  const tall = hi - lo;
  const post = ([y, z]: P2) => {
    if (out.some((p) => !p.prism && Math.hypot(p.y - y, p.z - z) < 0.3)) return;
    const stand = (x0: number, x1: number, r: number) => out.push({ system, shape: "body", x0, x1, r0: r, r1: r, y, z, sides: 6, tone: "trim", label, part: at.key, member: at.key });
    stand(at.x0, hi + POST_UP, POST_R);
    if (!at.upper) stand(at.x0, at.x0 + 0.08, POST_R * 2.6);
  };
  const arcs: P2[] = [];
  for (let i = 0; i < n; i++) {
    const a = me.o[i]!;
    const b = me.o[(i + 1) % n]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.8 * cell) {
      arcs.push(a, b);
      continue;
    }
    const u: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const many = Math.max(1, Math.round(l / cell));
    const along = (t: number, off: number): P2 => [a[0] + u[0] * t + u[1] * off, a[1] + u[1] * t - u[0] * off];
    const open = (t: number) => !joins[i]!.some((j) => t > j.from - NEAR && t < j.to + NEAR);
    const pane = (t: number, half: number, x0: number, x1: number, tone: Piece["tone"]) => {
      const q = [along(t - half, WINDOW.proud), along(t - half, -0.1), along(t + half, -0.1), along(t + half, WINDOW.proud)].reverse() as P2[];
      const ccw = areaOf(q) > 0 ? q : q.reverse();
      prism(x0, x1, ccw, ccw, tone);
    };
    // The door is in the wall its span starts from (the outline's first edge).
    const doorway = i === 0 && (s.opening === "door" || s.opening === "gate");
    if (doorway && s.opening === "gate") pane(l / 2, (GATE_HALF_CELLS * l) / 2, lo + DOOR.lo * tall, lo + 0.8 * tall, "dark");
    for (let k = 0; k <= many; k++) {
      const t = (k * l) / many;
      if (open(t)) post(along(t, POST_R));
      if (k === many) break;
      const mid = ((k + 0.5) * l) / many;
      if (!open(mid)) continue;
      if (doorway) {
        if (s.opening === "door" && k === Math.floor(many / 2)) pane(mid, DOOR.half, lo + DOOR.lo * tall, lo + DOOR.hi * tall, "dark");
      } else if (s.opening !== "blind") pane(mid, Math.min(WINDOW.half, 0.32 * cell), lo + WINDOW.lo * tall, lo + WINDOW.hi * tall, "dark");
    }
  }
  // Round a curve, a post about every cell.
  let last: P2 | null = null;
  for (const p of arcs) if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.8 * cell) post((last = p));
  return out;
}

/** Where a room's door or gate stands, in the build's (y, z), a little outside it; null when it has none. */
export function doorOf(at: RoomAt): P2 | null {
  if (at.shape.opening !== "door" && at.shape.opening !== "gate") return null;
  const o = laidOf(at).o;
  const [a, b] = [o[0]!, o[1]!];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(a[0] + b[0]) / 2 + (2 * (b[1] - a[1])) / l, (a[1] + b[1]) / 2 - (2 * (b[0] - a[0])) / l];
}

/** Whether a part is a prefabricated room. */
export const isRoom = (s: Part["shape"]): boolean => s.look === "room";
