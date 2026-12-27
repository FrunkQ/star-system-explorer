// Where one ship sits on another (AT1): the kernel holds that a craft is carried and at which place; this measures, from
// the two builds, where exactly that is. placeCompound (compound-layout.ts) lays ships side by side along one axis for
// the plans; a real door may face any way, so here the two doors are put face to face and the ship turned to suit.
//
// A build offers its doors first, then its nose, stern, top, underside and sides. The held one is brought in along the
// way the carrier's place faces until its door meets the other, or until the two hulls would touch, whichever is first.
import { Matrix4, Vector3 } from "three";
import { formOf, formPieces } from "./part-form.ts";
import { buildPieces, freePoints, partToBuild, type BuildRecipe } from "./ship-build.ts";
import { shipMesh } from "./ship-mesh.ts";
import type { SpaceModel } from "./space-built.ts";
import { dot, squared, turnedBy, unit, type Berth, type Triad, type V3 } from "./space-stand.ts";
import type { MountPlace } from "./compound-layout.ts";

/** A place on a build where another can be held, in the build's own frame (x from its stern), metres. */
export interface DockPlace {
  id: string;
  label: string;
  at: V3;
  /** Which way it faces, out of the build. */
  facing: V3;
  /** A real door, with its width; without one the hulls just touch. */
  door_m?: number;
  /** The kernel's word for where on the carrier this is. */
  place: MountPlace;
}

interface Skin {
  /** Triangles' corners, nine numbers each. */
  tri: Float64Array;
}
const skins = new WeakMap<SpaceModel, Skin>();
function skinOf(m: SpaceModel): Skin {
  let s = skins.get(m);
  if (!s) {
    const all: number[] = [];
    // Its parts where its state has them: those that have not moved together, each that has by itself.
    const by = new Map<Matrix4 | undefined, ReturnType<typeof buildPieces>>();
    // A part with a form of its own is measured as it is drawn, so a probe goes into the tunnel made for it.
    const formed = m.placed.flatMap((q) => ((f) => (f ? [{ q, f }] : []))(formOf(q.part)));
    const own = new Set(formed.map(({ q }) => q.key));
    for (const p of buildPieces(m.placed)) {
      if (own.has(p.part ?? "")) continue;
      const to = m.pose?.moved.get(p.part ?? "");
      by.set(to, [...(by.get(to) ?? []), p]);
    }
    const v = new Vector3();
    for (const [to, pieces] of by)
      for (const b of Object.values(shipMesh({ pieces }, { segments: 12, panel_m: 1 }).surfaces))
        for (const i of b?.indices ?? []) {
          v.set(b!.positions[3 * i]!, b!.positions[3 * i + 1]!, b!.positions[3 * i + 2]!);
          if (to) v.applyMatrix4(to);
          all.push(v.x, v.y, v.z);
        }
    for (const { q, f } of formed) {
      const to = m.pose?.moved.get(q.key);
      for (const { geometry } of formPieces(f, q.part.shape, 12)) {
        const at = geometry.attributes.position!;
        for (let k = 0; k < (geometry.index?.count ?? at.count); k++) {
          const i = geometry.index ? geometry.index.getX(k) : k;
          v.set(...partToBuild(q, [at.getX(i) + q.part.shape.length_m / 2, at.getY(i), at.getZ(i)]));
          if (to) v.applyMatrix4(to);
          all.push(v.x, v.y, v.z);
        }
        geometry.dispose();
      }
    }
    skins.set(m, (s = { tri: Float64Array.from(all) }));
  }
  return s;
}

const SIDES: readonly [string, string, V3, MountPlace][] = [
  ["nose", "Nose", [1, 0, 0], "front"],
  ["stern", "Stern", [-1, 0, 0], "behind"],
  ["top", "Top", [0, 0, 1], "outside"],
  ["underside", "Underside", [0, 0, -1], "outside"],
  ["starboard", "Starboard side", [0, 1, 0], "outside"],
  ["port-side", "Port side", [0, -1, 0], "outside"],
];
const where = (f: Readonly<V3>): string => {
  const best = SIDES.reduce((a, s) => (dot(s[2], f) > dot(a[2], f) + 1e-9 ? s : a));
  return { nose: "facing forward", stern: "facing aft", top: "on top", underside: "underneath", starboard: "to starboard", "port-side": "to port" }[best[0]]!;
};

export function dockPlaces(m: SpaceModel): DockPlace[] {
  const recipe = { parts: m.placed.map((q) => q.built) } as unknown as BuildRecipe;
  const door = new Map(m.placed.filter((q) => q.part.shape.look === "port").map((q) => [q.key, q]));
  const doors = freePoints(recipe, m.placed)
    .filter((f) => !f.flip && f.facing && door.has(f.key) && (f.lines ?? []).includes("people"))
    .map((f): DockPlace => {
      const name = door.get(f.key)!.part.name;
      const to = m.pose?.moved.get(f.key);
      const at = to ? (new Vector3(...f.at).applyMatrix4(to).toArray() as V3) : f.at;
      const facing = to ? (new Vector3(...f.facing!).transformDirection(to).toArray() as V3) : unit(f.facing!);
      return { id: `${f.key}-${f.point ?? f.place}`.toLowerCase().replace(/[^a-z0-9_-]/g, "_"), label: `${name[0]!.toUpperCase()}${name.slice(1)}, ${where(facing)}`, at, facing, door_m: f.size_m, place: "outside" };
    });
  // Two doors that read the same are told apart by how far along they are.
  const twice = new Set(doors.map((d) => d.label).filter((l, i, a) => a.indexOf(l) !== i));
  for (const d of doors) if (twice.has(d.label)) d.label += `, ${Math.round(d.at[0])} m along`;
  // The box round it as it stands: a turning one's middle is what it turns about, not the middle of its size.
  const [lo, hi]: V3[] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  skinOf(m).tri.forEach((x, i) => ((lo![i % 3] = Math.min(lo![i % 3]!, x)), (hi![i % 3] = Math.max(hi![i % 3]!, x))));
  const sides = SIDES.map(([id, label, f, place]): DockPlace => ({ id, label, facing: f, place, at: f.map((x, i) => (lo![i]! + hi![i]!) / 2 + (x * (hi![i]! - lo![i]!)) / 2) as V3 }));
  return [...doors, ...sides];
}

/** The place a build holds or is held by unless another is chosen: its first door, or its back, as a craft that lands on its belly is carried. */
export const usualPlace = (places: readonly DockPlace[]): DockPlace => places.find((p) => p.door_m) ?? places.find((p) => p.id === "top")!;

/** Three square directions with `first` leading and the build's forward (or its up, where that is forward) across it. */
const facingFrame = (first: Readonly<V3>): Triad => squared(first, Math.abs(first[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1])!;

/** The cells across the smaller of the two, when their hulls are tried against each other. */
const CELLS = 160;

/** How far the outermost of `s` stands along `f[0]` in each cell across it (`sign` -1: the innermost). */
function heights(s: Skin, put: (p: V3) => V3, f: Triad, cell: number, sign: 1 | -1): Map<number, number> {
  const out = new Map<number, number>();
  const mark = (u: number, v: number, h: number) => {
    const k = Math.floor(u / cell) * 65536 + Math.floor(v / cell);
    const had = out.get(k);
    if (had === undefined || h * sign > had * sign) out.set(k, h);
  };
  const c: V3[] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < s.tri.length; i += 9) {
    for (let j = 0; j < 3; j++) {
      const p = put([s.tri[i + 3 * j]!, s.tri[i + 3 * j + 1]!, s.tri[i + 3 * j + 2]!]);
      c[j] = [dot(p, f[1]), dot(p, f[2]), dot(p, f[0])];
    }
    const [a, b, d] = c as [V3, V3, V3];
    // Its edges, so a panel seen edge on still counts, then its face.
    for (const [p, q] of [[a, b], [b, d], [d, a]] as const) {
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])) / cell));
      for (let k = 0; k <= n; k++) mark(p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n, p[2] + ((q[2] - p[2]) * k) / n);
    }
    const area = (b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-9) continue;
    for (let u = (Math.floor(Math.min(a[0], b[0], d[0]) / cell) + 0.5) * cell; u < Math.max(a[0], b[0], d[0]); u += cell)
      for (let v = (Math.floor(Math.min(a[1], b[1], d[1]) / cell) + 0.5) * cell; v < Math.max(a[1], b[1], d[1]); v += cell) {
        const w1 = ((u - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (v - a[1])) / area;
        const w2 = ((b[0] - a[0]) * (v - a[1]) - (u - a[0]) * (b[1] - a[1])) / area;
        if (w1 >= 0 && w2 >= 0 && w1 + w2 <= 1) mark(u, v, a[2] + w1 * (b[2] - a[2]) + w2 * (d[2] - a[2]));
      }
  }
  return out;
}

export interface Berthed {
  berth: Berth;
  /** How far a door stands off the one it should meet, because the hulls touch first, metres. */
  gap_m: number;
}

/** `held` at its place `by`, on `carrier`'s place `at`; `turn_deg` turns it about the way that place faces. */
export function berthOf(carrier: SpaceModel, at: DockPlace, held: SpaceModel, by: DockPlace, turn_deg = 0): Berthed {
  const out = unit(at.facing);
  const F = facingFrame(out);
  const G = facingFrame([-by.facing[0], -by.facing[1], -by.facing[2]]);
  // Its own way in becomes the carrier's way out, and the directions across the two are lined up, noses the same way.
  const [c, s] = [Math.cos((turn_deg * Math.PI) / 180), Math.sin((turn_deg * Math.PI) / 180)];
  const T: Triad = [F[0], [0, 1, 2].map((i) => F[1][i]! * c + F[2][i]! * s) as V3, [0, 1, 2].map((i) => F[2][i]! * c - F[1][i]! * s) as V3];
  const turned = (p: Readonly<V3>): V3 => turnedBy(T, [dot(G[0], p), dot(G[1], p), dot(G[2], p)]);
  const put = (p: Readonly<V3>): V3 => {
    const q = turned([p[0] - by.at[0], p[1] - by.at[1], p[2] - by.at[2]]);
    return [q[0] + at.at[0], q[1] + at.at[1], q[2] + at.at[2]];
  };
  const cell = Math.max(0.05, Math.min(carrier.radius_m, held.radius_m) / (CELLS / 2));
  const hull = heights(skinOf(carrier), (p) => p, F, cell, 1);
  let off = -Infinity;
  for (const [k, low] of heights(skinOf(held), put, F, cell, -1)) {
    const high = hull.get(k);
    if (high !== undefined) off = Math.max(off, high - low);
  }
  const doors = !!at.door_m && !!by.door_m;
  if (!Number.isFinite(off) || (doors && off < 0)) off = 0;
  const mid = put(held.centre_m);
  const n = (v: Readonly<V3>): V3 => v.map((x) => Math.round(x * 1e9) / 1e9 + 0) as V3;
  const cm = carrier.centre_m;
  return {
    berth: { at_m: n([mid[0] + out[0] * off - cm[0], mid[1] + out[1] * off - cm[1], mid[2] + out[2] * off - cm[2]]), x: n(turned([1, 0, 0])), y: n(turned([0, 1, 0])), out: n(out) },
    gap_m: doors ? off : 0,
  };
}

const usual = new WeakMap<SpaceModel, WeakMap<SpaceModel, Berth>>();
/** Where a craft whose berth was never measured is drawn: at the usual places. */
export function usualBerth(carrier: SpaceModel, held: SpaceModel): Berth {
  const by = usual.get(carrier) ?? new WeakMap<SpaceModel, Berth>();
  usual.set(carrier, by);
  let b = by.get(held);
  if (!b) by.set(held, (b = berthOf(carrier, usualPlace(dockPlaces(carrier)), held, usualPlace(dockPlaces(held))).berth));
  return b;
}
