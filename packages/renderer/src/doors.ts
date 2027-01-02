// Doors a craft can go through (DK1; Alex, 31 Dec 2026: "ships have panels that can open and close but some ships may dock
// inside a door. So same general purpose tool"). A door is one record on any built part: which side it is in, how wide and
// high, and how its leaves move. From it the part is drawn hollow with the opening cut through its wall, and the leaves are
// parts of their own that move by the ship's states like any other moving part. Whatever is meant to go in is measured
// from its own build against the opening and the room behind it. Geometry only: a leaf is the piece of wall it closes, so
// nothing is weighed twice and no figure of the part changes.
import type { Part, PartShape, PartSolid, ShipState } from "../../ui-contract/src/index.ts";
import type { BuiltPart, PlacedPart } from "./ship-build.ts";

export type DoorSide = "nose" | "stern" | "top" | "underside" | "starboard" | "port-side";
/** Two leaves that swing out from the middle, two that slide apart, or one hinged at an edge: let down as a ramp, or swung up
 * to stand out over the way in. */
export type DoorOpens = "leaves" | "slide" | "ramp" | "up";
export interface BuiltDoor {
  side: DoorSide;
  /** In a side: how far it runs along the ship. In an end: how wide it is. */
  long_m: number;
  /** Across that: round the hull in a side, how high in an end. */
  across_m: number;
  opens: DoorOpens;
  /** The part stands on its stern, as a building or a rocket on its tail does: a door in its side starts at that floor, and
   * `long_m` is how high it is. */
  floor?: "stern";
  /** A ramp in an end: how far under level it goes on down to the ground, degrees. */
  falls_deg?: number;
}

/** The two ways a door stands, as a ship's states name them. */
export const DOOR_POSES = ["open", "shut"] as const;
export type DoorPose = (typeof DOOR_POSES)[number];

type P2 = [number, number];
type V3 = [number, number, number];
/** A side's own directions in the part's (y, z): `t` out through it, `s` across it. */
const SIDE: Readonly<Record<Exclude<DoorSide, "nose" | "stern">, { t: P2; s: P2 }>> = {
  top: { t: [0, 1], s: [1, 0] },
  underside: { t: [0, -1], s: [-1, 0] },
  starboard: { t: [1, 0], s: [0, -1] },
  "port-side": { t: [-1, 0], s: [0, 1] },
};
const inEnd = (s: DoorSide): s is "nose" | "stern" => s === "nose" || s === "stern";
const dot2 = (a: Readonly<P2>, b: Readonly<P2>) => a[0] * b[0] + a[1] * b[1];
const at2 = (f: { t: P2; s: P2 }, t: number, s: number): P2 => [f.t[0] * t + f.s[0] * s, f.t[1] * t + f.s[1] * s];

/** What of a convex outline lies where `n` · p <= d. */
function clip(poly: readonly P2[], n: P2, d: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const [a, b] = [poly[i]!, poly[(i + 1) % poly.length]!];
    const [u, v] = [dot2(n, a) - d, dot2(n, b) - d];
    if (u <= 1e-9) out.push(a);
    if ((u < -1e-9 && v > 1e-9) || (u > 1e-9 && v < -1e-9)) out.push([a[0] + ((b[0] - a[0]) * u) / (u - v), a[1] + ((b[1] - a[1]) * u) / (u - v)]);
  }
  return out;
}
const area = (p: readonly P2[]) => p.reduce((a, q, i) => a + q[0] * p[(i + 1) % p.length]![1] - p[(i + 1) % p.length]![0] * q[1], 0) / 2;
const real = (p: readonly P2[]) => p.length > 2 && Math.abs(area(p)) > 1e-8;

/** Staves round a round hull: as many as keep it looking round at a ship's size. */
const STAVES = 40;
/** A wall's thickness as a share of the hull's radius, and the least and most it is, metres. */
const WALL = { share: 0.035, least: 0.05, most: 0.5 };
/** Left between a leaf and what it shuts against, metres, so that it can be seen to be a door. */
const GAP = 0.02;
/** The lowest a deck lies in a round hull, as a share of its inside radius. */
const DECK_LOW = 0.7;
/** How far leaves in a side swing, degrees: past square, clear of what comes in. */
const SWING = 120;

/** A part's outline round it, metres at its widest, and its width along it as shares. */
interface Body {
  ring: P2[];
  round: boolean;
  /** [share along, share of the full width] */
  along: [number, number][];
  /** From its middle line to a flat (its radius, where it is round). */
  half_m: number;
  wall_m: number;
}
function bodyOf(p: Part): Body {
  const s = p.shape;
  const box = s.hint === "box" || p.kind === "pod";
  const n = box ? 4 : s.sides && s.sides >= 3 ? s.sides : STAVES;
  const half_m = box ? (s.span_m ?? 2 * s.radius_m) / 2 : s.radius_m;
  const out = half_m / (n === STAVES ? 1 : Math.cos(Math.PI / n));
  const ring = Array.from({ length: n }, (_, k): P2 => {
    const a = (2 * Math.PI * k) / n - Math.PI / n;
    return [out * Math.cos(a), out * Math.sin(a)];
  });
  const along: [number, number][] = s.profile && s.profile.length > 1 && !box ? s.profile.map(([a, r]) => [a, r]) : [[0, 1], [1, 1]];
  return { ring, round: n === STAVES, along, half_m, wall_m: Math.min(half_m / 4, Math.max(WALL.least, Math.min(WALL.most, WALL.share * half_m))) };
}
/** How wide a body is at a share along it. */
function widthAt(along: readonly [number, number][], a: number): number {
  for (let i = 1; i < along.length; i++) {
    const [[a0, r0], [a1, r1]] = [along[i - 1]!, along[i]!];
    if (a <= a1) return a1 > a0 ? r0 + ((r1 - r0) * (a - a0)) / (a1 - a0) : r1;
  }
  return along.at(-1)![1];
}

/** The hull of a flat-sided part: the first of its bodies, where that is its own skin and runs all its length. */
function hullOf(s: PartShape): PartSolid | null {
  const b = s.solids?.[0];
  return b && !b.tone && b.stations[0]!.at < 1e-6 && b.stations.at(-1)!.at > 1 - 1e-6 && b.stations.every((x) => x.corners.length === b.stations[0]!.corners.length) ? b : null;
}
/** The sides a part can have its door in: a flat-sided hull's own outline is only its own at its ends. */
export const doorSides = (p: Part): readonly DoorSide[] => (p.shape.solids ? ["nose", "stern"] : ["nose", "stern", "top", "underside", "starboard", "port-side"]);

/** Whether a part can have a door: a body with room in it. */
export function takesDoor(p: Part): boolean {
  const s = p.shape;
  return ["bay", "habitat", "pod", "tank", "shell", "deck", "stage"].includes(p.kind) && ["lathe", "box"].includes(s.hint) && (!s.solids || hullOf(s) !== null) && s.look !== "room" && s.look !== "marking" && s.look !== "table" && !p.form;
}

/** The most a door in a side can be, metres: along the ship (or wide), and across. */
export function doorLimits(p: Part, side: DoorSide): { long_m: number; across_m: number } {
  const own = hullOf(p.shape);
  if (own) {
    const { at, w } = flatEnd(p, own, side === "nose" ? "nose" : "stern");
    const [ys, zs] = [at.map((c) => c[0]), at.map((c) => c[1])];
    return { long_m: Math.max(0.2, Math.max(...ys) - Math.min(...ys) - 2 * w), across_m: Math.max(0.2, Math.max(...zs) - Math.min(...zs) - 2 * w) };
  }
  const b = bodyOf(p);
  const L = p.shape.length_m;
  const flat = b.round ? 0.9 : 0.94;
  const end = inEnd(side) ? widthAt(b.along, side === "nose" ? 1 : 0) : 1;
  const wide = 2 * (b.half_m * end - b.wall_m) * flat;
  return { long_m: Math.max(0.2, inEnd(side) ? wide : L - 4 * b.wall_m), across_m: Math.max(0.2, wide) };
}
/** A door as it is made: no bigger than the wall it is in. */
export function doorAsBuilt(p: Part, d: BuiltDoor): BuiltDoor {
  const most = doorLimits(p, d.side);
  return { ...d, long_m: Math.min(most.long_m, Math.max(0.2, d.long_m)), across_m: Math.min(most.across_m, Math.max(0.2, d.across_m)) };
}
/** The door a part is given before anybody sizes it: most of an end, or most of a side. */
export function usualDoor(p: Part, side: DoorSide = p.shape.length_m > 3 * p.shape.radius_m ? "top" : "nose"): BuiltDoor {
  const most = doorLimits(p, side);
  const r = (x: number) => Math.round(x * 10) / 10;
  return { side, long_m: Math.max(0.2, r(0.9 * most.long_m)), across_m: Math.max(0.2, r((inEnd(side) ? 0.75 : 0.9) * most.across_m)), opens: "leaves" };
}

const LEAF = ".door-";
/** The part a leaf belongs to; null for what is no leaf. */
export const leafOf = (key: string): string | null => {
  const i = key.lastIndexOf(LEAF);
  return i > 0 && /^\d+$/.test(key.slice(i + LEAF.length)) ? key.slice(0, i) : null;
};

const prism = (from: number, to: number, corners: readonly P2[], L: number, R: number, more: Partial<PartSolid> = {}): PartSolid => ({ ...more, stations: [from, to].map((x) => ({ at: x / L, corners: corners.map(([y, z]): P2 => [y / R, z / R]) })) });

/** A leaf as its wall piece stands shut, and how it opens: about a line, or along one. Part metres, x from the stern. */
export interface Leaf {
  /** Prisms along x. */
  bits: { from: number; to: number; corners: P2[]; round?: { at: P2; r: number }; tone?: "trim" }[];
  hinge?: { axis: [number, number, number]; at: [number, number, number]; deg: number };
  /** Let down, or swung up, from a side wall about a line across it: the way out through that wall. */
  down?: P2;
  slide?: { axis: [number, number, number]; m: number };
}

/** A leaf turned or slid open: a turn about x keeps its prisms; one of a quarter about y or z is cut again along x. */
function opened(l: Leaf): Leaf["bits"] {
  if (l.slide) {
    const [x, y, z] = l.slide.axis.map((v) => v * l.slide!.m) as [number, number, number];
    return l.bits.map((b) => ({ from: b.from + x, to: b.to + x, corners: b.corners.map(([v, w]): P2 => [v + y, w + z]), ...(b.round ? { round: { at: [b.round.at[0] + y, b.round.at[1] + z] as P2, r: b.round.r } } : {}) }));
  }
  const { axis, at, deg } = l.hinge!;
  if (axis[0]) {
    const a = (deg * axis[0] * Math.PI) / 180;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const turn = ([y, z]: Readonly<P2>): P2 => [at[1] + (y - at[1]) * c - (z - at[2]) * s, at[2] + (y - at[1]) * s + (z - at[2]) * c];
    return l.bits.map((b) => ({ ...b, corners: b.corners.map(turn), ...(b.round ? { round: { at: turn(b.round.at), r: b.round.r } } : {}) }));
  }
  if (l.down) {
    // What ran along the ship now runs out from it, and what was its thickness lies along the ship.
    const t = l.down;
    const s: P2 = [-t[1], t[0]];
    const T = t[0] * at[1] + t[1] * at[2];
    const k = Math.sign(deg);
    return l.bits.map((b) => {
      const [ts, ss] = [b.corners.map((c) => dot2(c, t)), b.corners.map((c) => dot2(c, s))];
      const [t0, t1] = [T + k * (b.from - at[0]), T + k * (b.to - at[0])].sort((p, q) => p - q) as P2;
      const [x0, x1] = [at[0] + k * (T - Math.max(...ts)), at[0] + k * (T - Math.min(...ts))].sort((p, q) => p - q) as P2;
      const [s0, s1] = [Math.min(...ss), Math.max(...ss)];
      return { ...(b.tone ? { tone: b.tone } : {}), from: x0, to: x1, corners: ([[t0, s0], [t1, s0], [t1, s1], [t0, s1]] as P2[]).map(([a, c]): P2 => [t[0] * a + s[0] * c, t[1] * a + s[1] * c]) };
    });
  }
  // A plate in an end wall, swung a quarter round: what ran across it now runs along the ship.
  const k = axis[2] ? 0 : 1;
  const sign = Math.sign(deg) * (axis[1] + axis[2]) * (k === 0 ? 1 : -1);
  const out: Leaf["bits"] = [];
  for (const b of l.bits) {
    const own = b.corners.map((p) => p[k]!);
    const [lo, hi] = [Math.min(...own), Math.max(...own)];
    const n = 10;
    const span = (v: number): [number, number] => {
      const strip = clip(clip(b.corners, k ? [0, 1] : [1, 0], v + 1e-6), k ? [0, -1] : [-1, 0], -(v - 1e-6)).map((p) => p[1 - k]!);
      return strip.length ? [Math.min(...strip), Math.max(...strip)] : [0, 0];
    };
    // About +z by a quarter: (dx, dy) goes to (-dy, dx); about the other line, or the other way, by its sign.
    const [u0, u1] = [at[k + 1]! + sign * (b.from - at[0]), at[k + 1]! + sign * (b.to - at[0])].sort((p, q) => p - q) as [number, number];
    const cuts = Array.from({ length: n + 1 }, (_, i) => lo + ((hi - lo) * i) / n);
    for (let i = 0; i < n; i++) {
      const [v0, v1] = [cuts[i]!, cuts[i + 1]!];
      const [x0, x1] = [at[0] - sign * (v0 - at[k + 1]!), at[0] - sign * (v1 - at[k + 1]!)].sort((p, q) => p - q) as [number, number];
      const [w0, w1] = span((v0 + v1) / 2);
      if (!(w1 > w0)) continue;
      out.push({ from: x0, to: x1, corners: k === 0 ? [[u0, w0], [u1, w0], [u1, w1], [u0, w1]] : [[w0, u0], [w1, u0], [w1, u1], [w0, u1]] });
    }
  }
  return out;
}

/** A flat-sided hull's outline at an end, metres, and how thick its wall is. */
function flatEnd(p: Part, hull: PartSolid, end: "nose" | "stern"): { at: P2[]; w: number } {
  const at = hull.stations.at(end === "nose" ? -1 : 0)!.corners.map(([y, z]): P2 => [y * p.shape.radius_m, z * p.shape.radius_m]);
  const zs = at.map((c) => c[1]);
  const half = (Math.max(...zs) - Math.min(...zs)) / 2;
  return { at, w: Math.min(half / 4, Math.max(WALL.least, Math.min(WALL.most, 2 * WALL.share * half))) };
}

/** A flat-sided hull hollowed out behind a door in one of its ends. What else is on the part stays as it is. */
function dooredFlat(p: Part, hull: PartSolid, d: BuiltDoor): { shape: PartShape; leaves: Leaf[]; room: DoorRoom } {
  const { length_m: L, radius_m: R } = p.shape;
  const end = d.side === "nose" ? "nose" : "stern";
  const { w } = flatEnd(p, hull, end);
  const rings = hull.stations.map((s) => {
    const c = s.corners.map(([y, z]): P2 => [y * R, z * R]);
    const zs = c.map((q) => q[1]);
    const mid = (Math.max(...zs) + Math.min(...zs)) / 2;
    const k = 1 - w / ((Math.max(...zs) - Math.min(...zs)) / 2);
    return { x: s.at * L, out: c, in: c.map(([y, z]): P2 => [y * k, mid + (z - mid) * k]), mid };
  });
  const n = hull.stations[0]!.corners.length;
  const share = (c: readonly P2[]) => c.map(([y, z]): P2 => [y / R, z / R]);
  const solids: PartSolid[] = Array.from({ length: n }, (_, i): PartSolid => {
    const j = (i + 1) % n;
    return { stations: rings.map((r) => ({ at: r.x / L, corners: share([r.out[i]!, r.out[j]!, r.in[j]!, r.in[i]!]) })) };
  });
  const [face, back] = end === "nose" ? [rings.at(-1)!, rings[0]!] : [rings[0]!, rings.at(-1)!];
  const [x0, x1] = end === "nose" ? [L - w, L] : [0, w];
  solids.push(prism(end === "nose" ? 0 : L - w, end === "nose" ? w : L, back.in, L, R));
  const [hl, lo, hi] = [d.long_m / 2, face.mid - d.across_m / 2, face.mid + d.across_m / 2];
  const between = (q: readonly P2[], a: number, b: number) => clip(clip(q, [0, 1], b), [0, -1], -a);
  const mid = clip(clip(face.in, [1, 0], hl), [-1, 0], hl);
  for (const q of [clip(face.in, [1, 0], -hl), clip(face.in, [-1, 0], -hl), clip(mid, [0, 1], lo), clip(mid, [0, -1], -hi)]) if (real(q)) solids.push(prism(x0, x1, q, L, R));
  const hole = between(clip(clip(face.in, [1, 0], hl - GAP), [-1, 0], hl - GAP), lo + GAP, hi - GAP);
  const at = end === "nose" ? L : 0;
  const o = end === "nose" ? 1 : -1;
  const leaves: Leaf[] = [];
  if (d.opens === "ramp") leaves.push({ bits: [{ from: x0, to: x1, corners: hole }], hinge: { axis: [0, 1, 0], at: [at, 0, Math.min(...hole.map((c) => c[1])) - w], deg: (90 + (d.falls_deg ?? 0)) * o } });
  else
    for (const s of [-1, 1]) {
      const q = clip(hole, [-s, 0], -GAP / 2);
      const edge = Math.max(...q.map((c) => s * c[0]));
      if (d.opens === "slide") leaves.push({ bits: [{ from: at + (o > 0 ? GAP : -GAP - w), to: at + (o > 0 ? GAP + w : -GAP), corners: q }], slide: { axis: [0, s, 0], m: edge } });
      else leaves.push({ bits: [{ from: x0, to: x1, corners: q }], hinge: { axis: [0, 0, 1], at: [at, s * (edge + w), 0], deg: 90 * s * o } });
    }
  // A deck level with the sill, and the room over it as wide and tall as its smaller end.
  const size = (q: readonly P2[]) => Math.abs(area(q));
  const hall = rings.reduce((a, r) => (size(r.in) < size(a) ? r.in : a), rings[0]!.in);
  const under = between(hall, lo - w, lo);
  if (real(under)) solids.push(prism(w, L - w, under, L, R, { tone: "trim" }));
  solids.push(...p.shape.solids!.slice(1));
  const room: DoorRoom = { door: d, o: [o, 0, 0], u: [0, 1, 0], v: [0, 0, 1], open: { u: [-hl, hl], v: [lo, hi] }, face_m: at, floor_m: lo, hall: clip(hall, [0, -1], -lo), from_m: w, to_m: L - w };
  return { shape: { ...p.shape, solids }, leaves, room };
}

/** The part with its door cut and its inside hollow, and the leaves that shut it. */
export function doored(p: Part, given: BuiltDoor): { shape: PartShape; leaves: Leaf[]; room: DoorRoom } {
  const d = doorAsBuilt(p, given);
  const own = hullOf(p.shape);
  if (own) return dooredFlat(p, own, d);
  const b = bodyOf(p);
  const { length_m: L, radius_m: R } = p.shape;
  const w = b.wall_m;
  const inner = (b.half_m - w) / b.half_m;
  const scaled = (q: readonly P2[], k: number) => q.map(([y, z]): P2 => [y * k, z * k]);
  const solids: PartSolid[] = [];
  const n = b.ring.length;
  const staves = Array.from({ length: n }, (_, i): P2[] => {
    const [a, c] = [b.ring[i]!, b.ring[(i + 1) % n]!];
    return [a, c, [c[0] * inner, c[1] * inner], [a[0] * inner, a[1] * inner]];
  });
  const cuts = b.along.map(([a]) => a * L);
  /** A stave between two places along the part, following its outline. */
  const run = (q: readonly P2[], from: number, to: number) => {
    const xs = [from, ...cuts.filter((x) => x > from + 1e-6 && x < to - 1e-6), to];
    solids.push({ ...(b.round ? { round: { at: [0, 0] as P2, r: ((b.half_m - w / 2) * widthAt(b.along, from / L)) / R } } : {}), stations: xs.map((x) => ({ at: x / L, corners: scaled(q, widthAt(b.along, x / L) / R) })) });
  };
  const leaves: Leaf[] = [];
  const side = d.side;
  const standing = !inEnd(side) && d.floor === "stern";
  const [hl, ha] = [d.long_m / 2, d.across_m / 2];

  // The two end walls, each a plate across the inside; a door in one leaves what is round it.
  for (const end of ["stern", "nose"] as const) {
    const k = widthAt(b.along, end === "nose" ? 1 : 0);
    if (k <= 1e-3) continue;
    const plate = scaled(b.ring, k * inner);
    const [x0, x1] = end === "nose" ? [L - w, L] : [0, w];
    if (side !== end) {
      solids.push(prism(x0, x1, plate, L, R));
      continue;
    }
    const mid = clip(clip(plate, [1, 0], hl), [-1, 0], hl);
    for (const q of [clip(plate, [1, 0], -hl), clip(plate, [-1, 0], -hl), clip(mid, [0, 1], -ha), clip(mid, [0, -1], -ha)]) if (real(q)) solids.push(prism(x0, x1, q, L, R));
    const hole = clip(clip(mid, [0, 1], ha - GAP), [0, -1], ha - GAP);
    const face = end === "nose" ? L : 0;
    const o = end === "nose" ? 1 : -1;
    if (d.opens === "ramp" || d.opens === "up") {
      const q = clip(clip(hole, [1, 0], hl - GAP), [-1, 0], hl - GAP);
      const up = d.opens === "up" ? 1 : -1;
      const edge = Math.max(...q.map((c) => up * c[1])) * up;
      // About +y, z goes to +x by a positive turn.
      leaves.push({ bits: [{ from: x0, to: x1, corners: q }], hinge: { axis: [0, 1, 0], at: [face, 0, edge + up * w], deg: -90 * up * o } });
    } else
      for (const s of [-1, 1]) {
        const q = clip(clip(hole, [-s, 0], -GAP / 2), [s, 0], hl - GAP);
        if (!real(q)) continue;
        const edge = Math.max(...q.map((c) => s * c[0]));
        if (d.opens === "slide") leaves.push({ bits: [{ from: face + (o > 0 ? GAP : -GAP - w), to: face + (o > 0 ? GAP + w : -GAP), corners: q }], slide: { axis: [0, s, 0], m: edge } });
        // Hung a little outside its edge, so that open it stands clear of the way in.
        else leaves.push({ bits: [{ from: x0, to: x1, corners: q }], hinge: { axis: [0, 0, 1], at: [face, s * (edge + w), 0], deg: 90 * s * o } });
      }
  }

  if (inEnd(side)) for (const q of staves) run(q, 0, L);
  else {
    const f = SIDE[side];
    const [xa, xb] = standing ? [w, w + d.long_m] : [L / 2 - hl, L / 2 + hl];
    const xm = (xa + xb) / 2;
    const halves: { q: P2[]; s: number }[] = [];
    for (const q of staves) {
      const [out, low, high] = [clip(q, [-f.t[0], -f.t[1]], 0), clip(q, f.s, -ha), clip(q, [-f.s[0], -f.s[1]], -ha)];
      const mid = clip(clip(q, f.s, ha), [-f.s[0], -f.s[1]], ha);
      if (!real(out) || !real(mid)) {
        run(q, 0, L);
        continue;
      }
      for (const e of [low, high]) if (real(e)) run(e, 0, L);
      run(mid, 0, xa), run(mid, xb, L);
      for (const s of [-1, 1]) {
        const leaf = clip(clip(mid, [-s * f.s[0], -s * f.s[1]], -GAP / 2), [s * f.s[0], s * f.s[1]], ha - GAP);
        if (real(leaf)) halves.push({ q: leaf, s });
      }
    }
    // The widest place under the door: a leaf follows the hull where that is even, and is cut to it.
    const k = Math.min(...[xa, xm, xb, ...cuts.filter((x) => x > xa && x < xb)].map((x) => widthAt(b.along, x / L)));
    const of = (s: number) => halves.filter((x) => x.s === s).map((x) => scaled(x.q, k));
    const reach = (qs: readonly P2[][], s: number) => {
      const all = qs.flat();
      const e = Math.max(...all.map((c) => s * dot2(c, f.s)));
      return { e, t: Math.max(...all.filter((c) => s * dot2(c, f.s) > e - 1e-6).map((c) => dot2(c, f.t))) };
    };
    const bits = (qs: readonly P2[][], from = xa + GAP, to = xb - GAP, lift = 1) => qs.map((corners) => ({ from, to, corners, ...(b.round ? { round: { at: [0, 0] as P2, r: (b.half_m - w / 2) * k * lift } } : {}) }));
    if (standing && d.opens !== "leaves") {
      // Flat plates just outside the wall: one let down on the ground in front of it or swung up over the way in, or two that go straight aside.
      const T = Math.max(...[...of(-1), ...of(1)].flat().map((c) => dot2(c, f.t))) + GAP;
      const plate = (s0: number, s1: number) => {
        const q = [at2(f, T, s0), at2(f, T, s1), at2(f, T + w, s1), at2(f, T + w, s0)];
        return [{ from: xa + GAP, to: xb - GAP, corners: area(q) < 0 ? q.reverse() : q }];
      };
      if (d.opens === "ramp") leaves.push({ bits: plate(-ha, ha), hinge: { axis: [0, -f.t[1], f.t[0]], at: [xa - w, ...at2(f, T + w, 0)], deg: 90 }, down: f.t });
      else if (d.opens === "up") leaves.push({ bits: plate(-ha, ha), hinge: { axis: [0, -f.t[1], f.t[0]], at: [xb + w, ...at2(f, T + w, 0)], deg: -90 }, down: f.t });
      else for (const s of [-1, 1]) leaves.push({ bits: plate(...([s * GAP / 2, s * ha].sort((x, y) => x - y) as P2)), slide: { axis: [0, s * f.s[0], s * f.s[1]], m: ha } });
    } else if (d.opens === "slide") {
      // Along the hull, just outside it.
      const lift = 1 + (w + GAP) / (b.half_m * k);
      const all = [...of(-1), ...of(1)].map((q) => scaled(q, lift));
      for (const s of [-1, 1]) leaves.push({ bits: bits(all, s < 0 ? xa + GAP : xm + GAP / 2, s < 0 ? xm - GAP / 2 : xb - GAP, lift), slide: { axis: [s, 0, 0], m: hl } });
    } else {
      /** Hung at its edge on the side `s`; a turn about +x takes y to z. */
      const hung = (qs: P2[][], s: number, deg: number) => {
        const { e, t } = reach(qs, s);
        const at = at2(f, t, s * e);
        const way = Math.sign(f.s[0] * f.t[1] - f.s[1] * f.t[0]) * -s;
        leaves.push({ bits: bits(qs), hinge: { axis: [1, 0, 0], at: [0, at[0], at[1]], deg: deg * way } });
      };
      if (d.opens === "ramp" || d.opens === "up") {
        // At its lower edge in a side wall, so that it comes down as a way in, or at its upper one; in the top or the underside, at one side.
        const s = side === "starboard" || side === "port-side" ? (f.s[1] < 0 ? 1 : -1) : 1;
        hung([...of(-1), ...of(1)], d.opens === "up" ? -s : s, SWING);
      } else for (const s of [-1, 1]) hung(of(s), s, SWING);
    }
  }

  // The room behind it, with a deck to stand on where the way in is level.
  const least = Math.min(...b.along.filter(([a]) => a > 0.01 && a < 0.99).map(([, r]) => r), widthAt(b.along, 0.02), widthAt(b.along, 0.98));
  const hall = scaled(b.ring, inner * least);
  const top = b.half_m * least * inner;
  const level = !standing && side !== "top" && side !== "underside";
  const deck_m = level ? -Math.min(ha, b.round ? DECK_LOW * top : top - GAP) : null;
  if (deck_m !== null) {
    const under = clip(clip(hall, [0, 1], deck_m), [0, -1], -(deck_m - w));
    if (real(under)) solids.push(prism(w, L - w, under, L, R, { tone: "trim" }));
  }
  const t: P2 = inEnd(side) ? [0, 0] : SIDE[side].t;
  const o: V3 = [side === "nose" ? 1 : side === "stern" ? -1 : 0, t[0], t[1]];
  // Across the opening, and up it: what its two sizes are measured along.
  const [u, v]: [V3, V3] = standing ? [[0, Math.abs(t[1]), Math.abs(t[0])], [1, 0, 0]] : [inEnd(side) ? [0, 1, 0] : [1, 0, 0], level ? [0, 0, 1] : [0, 1, 0]];
  const [mid, half]: [number, number] = inEnd(side) ? [0, hl] : [L / 2, hl];
  const room: DoorRoom = {
    door: d,
    o,
    u,
    v,
    open: standing ? { u: [-ha, ha], v: [w, w + d.long_m] } : { u: [mid - half, mid + half], v: [deck_m ?? -ha, ha] },
    face_m: side === "nose" ? L : side === "stern" ? 0 : b.half_m * least,
    floor_m: standing ? w : deck_m,
    hall: deck_m === null ? hall : clip(hall, [0, -1], -deck_m),
    from_m: w,
    to_m: L - w,
  };
  const { profile: _p, sides: _s, look: _l, ...rest } = p.shape;
  return { shape: { ...rest, solids }, leaves, room };
}

/** The room behind a door, in the part's own metres (x from its stern): its section across the ship, and from where to where. */
export interface DoorRoom {
  door: BuiltDoor;
  hall: P2[];
  from_m: number;
  to_m: number;
  /** Out through the door, across it and up it, in the part's own directions; how far out its face is. */
  o: V3;
  u: V3;
  v: V3;
  face_m: number;
  /** The clear way in, along `u` and `v`. */
  open: { u: [number, number]; v: [number, number] };
  /** Where the floor is along `v`; null where what is held is held clear of the walls. */
  floor_m: number | null;
}

/** A part with a door laid out: the part itself hollow, and its leaves as parts clipped to it, as they are built (open unless `shut`). */
export function layDoor(q: PlacedPart, door: BuiltDoor, shut: boolean): { part: Part; leaves: PlacedPart[]; room: DoorRoom } {
  const { shape, leaves, room } = doored(q.part, door);
  // Cut again along the ship only at a quarter turn: a ramp that goes on past level is always built shut, and its state opens it.
  return { part: { ...q.part, shape }, leaves: hangLeaves(q, leaves, shut || !!door.falls_deg), room };
}

/** Leaves as parts of their own on the part they close, standing open or shut, and moved by the ship's states. */
export function hangLeaves(q: PlacedPart, leaves: readonly Leaf[], shut: boolean): PlacedPart[] {
  const { length_m: L, radius_m: R } = q.part.shape;
  return leaves.map((l, i): PlacedPart => {
      const bits = shut ? l.bits : opened(l);
      const [lo, hi] = [Math.min(...bits.map((b) => b.from)), Math.max(...bits.map((b) => b.to))];
      const long = hi - lo;
      const how = l.hinge ?? { axis: l.slide!.axis, at: [0, 0, 0] as [number, number, number], deg: l.slide!.m };
      const built: BuiltPart = { key: `${q.key}${LEAF}${i + 1}`, part: q.built.part, on: q.key, place: "bay", unlit: true, ...(q.built.paint ? { paint: q.built.paint } : {}) };
      const part: Part = {
        id: `${q.part.id}${LEAF}leaf`,
        name: `door of the ${q.part.name}`,
        kind: "shell",
        alone: false,
        figures: {},
        points: [],
        shape: { hint: "box", length_m: long, radius_m: R, solids: bits.map((b) => prism(b.from - lo, b.to - lo, b.corners, long, R, b.round ? { round: { at: [b.round.at[0] / R, b.round.at[1] / R], r: b.round.r / R } } : b.tone ? { tone: b.tone } : {})) },
        scale: { law: "fixed", stretch: false, widen: false, src: "geometry" },
        motion: { kind: l.hinge ? "hinge" : "slide", axis: how.axis, ...(l.hinge ? { at: [how.at[0] - lo, how.at[1], how.at[2]] as [number, number, number] } : {}), poses: shut ? { shut: 0, open: how.deg } : { open: 0, shut: -how.deg } },
      };
      const m = q.m;
      const dx = lo + long / 2 - L / 2;
      const c = q.c;
      return { key: built.key, part, x0: q.x0 + lo, y: q.y, z: q.z, roll_deg: 0, built, ...(c && m ? { c: [c[0] + m[0] * dx, c[1] + m[1] * dx, c[2] + m[2] * dx] as [number, number, number], m, x0: q.x0 } : {}) };
  });
}

/** Whether a door, or a garage's gate, stands shut as its part is built: a door is open and a gate shut until somebody says otherwise. */
export const builtShut = (b: Pick<BuiltPart, "door" | "shut">): boolean => !!b.door?.falls_deg || (b.shut ?? !b.door);

/** How long a door is given to open or shut, seconds, until a design says otherwise on its States tab. */
export const DOOR_S = 60;
const SHUT = "doors-shut";
const OPEN = "doors-open";
/** The ship's states once parts have a door: one more, like the state shown but with the doors shut, and a timed change each way. A ship with no states gets both. */
export function doorStates(states: readonly ShipState[], keys: readonly string[], shown: string | null): { states: ShipState[]; shown: string } {
  const all: ShipState[] = states.length ? states.map((s) => ({ ...s })) : [{ id: OPEN, name: "Doors open" }];
  const like = all.find((s) => s.id === shown && s.id !== SHUT) ?? all.find((s) => s.id !== SHUT) ?? all[0]!;
  if (!all.some((s) => s.id === SHUT)) {
    const i = all.indexOf(like);
    all[i] = { ...like, to: [...(like.to ?? []), { state: SHUT, s: DOOR_S }] };
    all.push({ ...like, id: SHUT, name: "Doors shut", to: [{ state: like.id, s: DOOR_S }] });
  }
  return { states: all.map((s) => ({ ...s, poses: { ...s.poses, ...Object.fromEntries(keys.map((k) => [k, s.id === SHUT ? "shut" : "open"])) } })), shown: like.id };
}
/** The states once parts have no door any more; the ones made for doors go with the last of them, unless they hold something else by now. */
export function withoutDoors(states: readonly ShipState[], keys: readonly string[], left: boolean): ShipState[] {
  const all = states.map((s) => {
    const poses = Object.fromEntries(Object.entries(s.poses ?? {}).filter(([k]) => !keys.includes(k)));
    const { poses: _, ...rest } = s;
    return Object.keys(poses).length ? { ...rest, poses } : rest;
  });
  if (left) return all;
  const bare = (s: ShipState) => !s.poses && !s.mounts && !s.sections && !s.spin;
  if (all.every((s) => bare(s) && (s.id === SHUT || s.id === OPEN))) return [];
  const [shut, twin] = [all.find((s) => s.id === SHUT), all.find((s) => s.to?.some((t) => t.state === SHUT))];
  const same = (s: ShipState) => JSON.stringify([s.poses, s.mounts, s.sections, s.spin]);
  if (!shut || !twin || same(shut) !== same(twin)) return all;
  return all.filter((s) => s !== shut).map((s) => ((to) => ({ ...s, ...(s.to ? { to } : {}) }))(s.to?.filter((t) => t.state !== SHUT) ?? []));
}
