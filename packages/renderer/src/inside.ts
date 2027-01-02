// A craft held inside another, behind a door (doors.ts): whether it goes through the opening and has room behind it is
// measured from its own build as it stands, never from a figure typed for either. It never refuses: what is too deep
// stands part of the way out, and what is too big for the door is told so and held outside as any other craft is.
import { Matrix4, Vector3 } from "three";
import { skinOf, type DockPlace } from "./berth.ts";
import { builtShut, leafOf, type DoorRoom, type DoorSide } from "./doors.ts";
import { partToBuild, type PlacedPart } from "./ship-build.ts";
import type { SpaceModel } from "./space-built.ts";
import { cross, dot, unit, type Berth, type V3 } from "./space-stand.ts";

/** A door on a build with room behind it: where a craft can be held inside. */
export interface DoorPlace extends DockPlace {
  /** The part it is in. */
  key: string;
  side: DoorSide;
  shut: boolean;
  /** It opens by itself for a craft that comes. */
  visitors: boolean;
  /** The clear way in, metres: wide (along the ship, in a side) and high (or across). */
  clear_m: [number, number];
  /** The room behind it, in the part's own metres. */
  room: DoorRoom;
}

const WORDS: Readonly<Record<DoorSide, string>> = { nose: "door forward", stern: "door aft", top: "door on top", underside: "door underneath", starboard: "door to starboard", "port-side": "door to port" };
const add = (a: Readonly<V3>, b: Readonly<V3>, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const neg = (a: Readonly<V3>): V3 => [-a[0], -a[1], -a[2]];

/** A point and a way of a part's own, in the build as its state has it. */
function outOfPart(m: SpaceModel, q: PlacedPart): { at: (p: Readonly<V3>) => V3; way: (d: Readonly<V3>) => V3 } {
  const to = m.pose?.moved.get(q.key);
  const at = (p: Readonly<V3>): V3 => {
    const b = partToBuild(q, p);
    return to ? (new Vector3(...b).applyMatrix4(to).toArray() as V3) : b;
  };
  const o = at([0, 0, 0]);
  return { at, way: (d) => unit(add(at(d), o, -1)) };
}

const same = (a: Matrix4 | undefined, b: Matrix4 | undefined) => {
  const [x, y] = [a ?? new Matrix4(), b ?? new Matrix4()];
  return x.elements.every((v, i) => Math.abs(v - y.elements[i]!) < 1e-6);
};

/** Every door on a build that a craft could be held behind. One in a section that turns by itself is not offered. */
export function doorPlaces(m: SpaceModel): DoorPlace[] {
  const out = m.placed.flatMap((q): DoorPlace[] => {
    const room = q.behind;
    if (!room || m.pose?.turnsWith.has(q.key)) return [];
    const { o, u, v, open } = room;
    const { at, way } = outOfPart(m, q);
    const size = (e: readonly [number, number]) => e[1] - e[0];
    const middle = add(add([o[0] * room.face_m * o[0], o[1] * room.face_m, o[2] * room.face_m], u, (open.u[0] + open.u[1]) / 2), v, (open.v[0] + open.v[1]) / 2);
    const leaf = m.placed.find((x) => leafOf(x.key) === q.key);
    const moved = !!leaf && !same(m.pose?.moved.get(leaf.key), m.pose?.moved.get(q.key));
    const name = q.part.name;
    return [{ id: `${q.key}-door`.toLowerCase().replace(/[^a-z0-9_-]/g, "_"), label: q.built.door ? `Inside: ${name}, ${WORDS[room.door.side]}` : `Inside: ${name}`, at: at(middle), facing: way(o), place: "inside", key: q.key, side: room.door.side, visitors: q.built.visitors !== false, shut: builtShut(q.built) !== moved, clear_m: [size(open.u), size(open.v)], room }];
  });
  const twice = new Set(out.map((d) => d.label).filter((l, i, a) => a.indexOf(l) !== i));
  for (const d of out) if (twice.has(d.label)) d.label += `, ${Math.round(d.at[0])} m along`;
  return out;
}

/** Left clear between a craft and the walls and the door's edges, metres. */
const CLEAR = 0.05;
/** Clear between two craft in one room, as a share of the size of the one that comes in. */
const APART = 0.1;

/** The ways round a craft can stand in a room, by its nose. */
export type InWay = "out" | "in" | "along" | "back";
export const IN_WAYS: Readonly<Record<InWay, string>> = { out: "Nose to the door", in: "Nose away from the door", along: "Sideways to the door", back: "Sideways, the other way" };

export interface Inside {
  berth: Berth;
  way: InWay;
  /** `in`: all of it is behind the door. `part`: it goes through the door but stands out of it. `no`: it does not go through. */
  fits: "in" | "part" | "no";
  /** How far it stands out of the door, metres. */
  out_m: number;
  /** What it needs clear to go through this way round, metres: wide (along the ship, in a side) and high (or across). */
  wants_m: [number, number];
  /** Every spot it could stand in is taken. */
  full: boolean;
}
/** One that is in the room already: its build and its berth on this carrier. */
export interface Within {
  model: SpaceModel;
  berth: Berth;
}

export interface Plane {
  n: V3;
  d: number;
}
const box = (tri: ArrayLike<number>, put: (p: V3) => V3): [V3, V3] => {
  const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let i = 0; i < tri.length; i += 3) {
    const p = put([tri[i]!, tri[i + 1]!, tri[i + 2]!]);
    for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k]!, p[k]!)), (hi[k] = Math.max(hi[k]!, p[k]!));
  }
  return [lo, hi];
};

/** A room and its opening as the flats each lies behind, in the part's own metres; `rim` is what goes round the opening besides its four edges. */
export function flatsOf(room: DoorRoom): { walls: Plane[]; rim: Plane[]; face: number } {
  const { o } = room;
  const walls: Plane[] = [{ n: [1, 0, 0], d: room.to_m }, { n: [-1, 0, 0], d: -room.from_m }];
  room.hall.forEach((a, i) => {
    const b = room.hall[(i + 1) % room.hall.length]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-6) return;
    const n: V3 = [0, (b[1] - a[1]) / l, -(b[0] - a[0]) / l];
    walls.push({ n, d: n[1] * a[0] + n[2] * a[1] });
  });
  // In an end the opening is cut to the round of the hull too. Its face is counted along its own way out.
  return { walls, rim: o[0] ? walls.slice(2) : [], face: o[0] < 0 ? 0 : room.face_m };
}

/** Where `held` stands behind a door of `carrier`: the way round asked for, or the first that fits best, clear of what is `within`. */
export function insideOf(carrier: SpaceModel, at: DoorPlace, held: SpaceModel, within: readonly Within[] = [], asked: InWay | null = null, skin: ArrayLike<number> = skinOf(held).tri): Inside {
  const q = carrier.placed.find((x) => x.key === at.key)!;
  const { room } = at;
  const { o, u, v, open } = room;
  const level = room.floor_m !== null;
  const { walls, rim, face } = flatsOf(room);
  const mid = (open.u[0] + open.u[1]) / 2;
  const hole: Plane[] = [{ n: u, d: open.u[1] }, { n: neg(u), d: -open.u[0] }, { n: v, d: open.v[1] }, { n: neg(v), d: -open.v[0] }, ...rim];
  const others = within.map((w) => {
    const z = cross(w.berth.x, w.berth.y);
    const inPart = intoPart(carrier, q);
    return box(skinOf(w.model).tri, (p) => {
      const r = p.map((x, i) => x - w.model.centre_m[i]!) as V3;
      return inPart([0, 1, 2].map((i) => carrier.centre_m[i]! + w.berth.at_m[i]! + w.berth.x[i]! * r[0] + w.berth.y[i]! * r[1] + z[i]! * r[2]) as V3);
    });
  });

  // On its deck a craft stands upright; through the top or the underside it goes level, else on end.
  const up: V3 = level ? v : [0, 0, 1];
  const ways: [InWay, V3, V3][] = level
    ? [["out", o, up], ["in", neg(o), up], ["along", u, up], ["back", neg(u), up]]
    : [["along", [1, 0, 0], up], ["back", [-1, 0, 0], up], ["out", o, [-1, 0, 0]], ["in", neg(o), [1, 0, 0]]];

  const tries = ways.filter(([w]) => !asked || w === asked).map(([way, x, z]) => {
    const y = cross(z, x);
    const turned = (p: Readonly<V3>): V3 => [0, 1, 2].map((i) => x[i]! * p[0] + y[i]! * p[1] + z[i]! * p[2]) as V3;
    const pts = new Float64Array(skin.length);
    for (let i = 0; i < skin.length; i += 3) pts.set(turned([skin[i]! - held.centre_m[0], skin[i + 1]! - held.centre_m[1], skin[i + 2]! - held.centre_m[2]]), i);
    const reach = (n: Readonly<V3>) => {
      let h = -Infinity;
      for (let i = 0; i < pts.length; i += 3) h = Math.max(h, n[0] * pts[i]! + n[1] * pts[i + 1]! + n[2] * pts[i + 2]!);
      return h;
    };
    const [wide, high, deep] = [u, v, o].map((d) => reach(d) + reach(neg(d))) as [number, number, number];
    /** How far a plane is passed with its middle at `t`, or nothing. */
    const over = (planes: readonly { n: V3; d: number; h: number }[], t: Readonly<V3>) => Math.max(0, ...planes.map((p) => dot(p.n, t) + p.h - p.d));
    const measured = (ps: readonly Plane[], clear: number) => ps.map((p) => ({ ...p, h: reach(p.n) + (level && dot(p.n, v) < -0.999 ? 0 : clear) }));
    const [H, W] = [measured(hole, CLEAR), measured(walls, CLEAR)];
    // On the deck, or in the middle of the opening.
    const t_v = level ? room.floor_m! + reach(neg(v)) : (reach(neg(v)) - reach(v)) / 2;
    const t_u = mid + (reach(neg(u)) - reach(u)) / 2;
    const base = add(add([0, 0, 0], u, t_u), v, t_v);
    const through = over(H, base);
    const across = W.filter((p) => Math.abs(dot(p.n, o)) < 1e-6);
    const depth = W.filter((p) => Math.abs(dot(p.n, o)) >= 1e-6);
    /** How far in and out along the door's way it can stand at one place across. */
    const between = (b: Readonly<V3>): [number, number] => {
      let [lo, hi] = [-Infinity, Infinity];
      for (const p of depth) {
        const k = dot(p.n, o);
        const s = (p.d - p.h - dot(p.n, b)) / k;
        if (k > 0) hi = Math.min(hi, s);
        else lo = Math.max(lo, s);
      }
      return [lo, hi];
    };
    // Every spot across the door it can go straight in to, and as many deep as there is room for.
    const step = [wide * (1 + APART), deep * (1 + APART)] as const;
    const spots: { t: V3; out: number }[] = [];
    const each = Math.max(1, Math.floor((open.u[1] - open.u[0] - 2 * CLEAR + wide * APART) / step[0]));
    for (let i = 0; i < Math.min(each, 24); i++) {
      const b = add(base, u, (i - (each - 1) / 2) * step[0]);
      if (over(H, b) > 1e-6 && through <= 1e-6) continue;
      const beside = over(across, b);
      const [lo, hi] = between(b);
      if (beside > 1e-6 || hi < lo) {
        const t = add(b, o, lo);
        spots.push({ t, out: Math.max(0, dot(t, o) + reach(o) - face) });
        continue;
      }
      const n = Math.max(1, Math.floor((hi - lo) / step[1]) + 1);
      for (let k = 0; k < Math.min(n, 24); k++) spots.push({ t: add(b, o, n === 1 ? (lo + hi) / 2 : lo + ((hi - lo) * k) / (n - 1)), out: 0 });
    }
    const free = spots.find((s) => {
      const [a, b] = box(pts, (p) => add(p, s.t));
      return !others.some(([lo, hi]) => [0, 1, 2].every((i) => a[i]! < hi[i]! - 1e-6 && b[i]! > lo[i]! + 1e-6));
    });
    const s = free ?? spots[0] ?? { t: base, out: deep };
    return { way, x, y, t: s.t, out_m: s.out, full: !free, through, wants_m: [wide + 2 * CLEAR, high + (level ? 1 : 2) * CLEAR] as [number, number] };
  });
  const rank = (t: (typeof tries)[number]) => (t.through > 1e-6 ? 2e6 + t.through : (t.full ? 1e6 : 0) + (t.out_m > 1e-6 ? 1e3 + t.out_m : 0));
  const best = tries.reduce((a, b) => (rank(b) < rank(a) - 1e-6 ? b : a));
  const { at: put, way } = outOfPart(carrier, q);
  const r = (p: Readonly<V3>): V3 => p.map((c) => Math.round(c * 1e9) / 1e9 + 0) as V3;
  return {
    berth: { at_m: r(add(put(best.t), carrier.centre_m, -1)), x: r(way(best.x)), y: r(way(best.y)), out: r(way(o)) },
    way: best.way,
    fits: best.through > 1e-6 ? "no" : best.out_m > 1e-6 ? "part" : "in",
    out_m: best.out_m,
    wants_m: best.wants_m,
    full: best.full,
  };
}

/** A point of the build as its state has it, in a part's own metres (x from its stern). */
function intoPart(m: SpaceModel, q: PlacedPart): (p: Readonly<V3>) => V3 {
  const { at, way } = outOfPart(m, q);
  const zero = at([0, 0, 0]);
  const [x, y, z] = [way([1, 0, 0]), way([0, 1, 0]), way([0, 0, 1])];
  return (p) => ((d) => [dot(d, x), dot(d, y), dot(d, z)] as V3)(add(p, zero, -1));
}

/** The place's own name for the next craft in a room: a room holds as many as it has spots for, each at a name of its own. */
export function insidePort(at: DoorPlace, taken: (id: string) => boolean): string {
  let n = 1;
  while (taken(`${at.id}-${n}`)) n++;
  return `${at.id}-${n}`;
}

/** The door a craft held at `port` stands behind, if it was put inside by one (`insidePort`). */
export const doorOfPort = (places: readonly DoorPlace[], port: string | null | undefined): DoorPlace | undefined =>
  places.find((p) => port?.startsWith(`${p.id}-`) && /^\d+$/.test(port.slice(p.id.length + 1)));

/** How far a craft at this berth goes before all of it is out of the door, metres: never less, by the ball round it. */
export function wayClear(carrier: SpaceModel, door: DoorPlace, held: SpaceModel, berth: Pick<Berth, "at_m">): number {
  const face = dot(add(door.at, carrier.centre_m, -1), door.facing);
  return Math.max(0, face - dot(berth.at_m, door.facing)) + held.radius_m;
}
