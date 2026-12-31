// A ship's states as a picture (YD19's drawn half; Shipyard design section 21 points 7 and 8, render engine design 24.3
// and 25): where every part of a build stands in a named state, and on the way from one state to another. A part let go
// moves clear and is gone; a part let out stands off on its cables; a part that folds turns about its hinge or slides
// along its line; a spinning ship turns about its centre of mass at its true rate. Moves only: the parts' shapes stay
// as they are built, so a change is a handful of matrices a frame. No figure is worked out here: masses, the centre
// two halves turn about and the felt gravity are the kernel's (`ship_sums` states).
import { Box3, Matrix4, Vector3 } from "three";
import { turns as doesTurn, type ShipSection, type ShipSpin, type ShipState, type ShipStateSums } from "../../ui-contract/src/index.ts";
import { leafOf } from "./doors.ts";
import { buildPieces, frameOf, partToBuild, type PlacedPart } from "./ship-build.ts";
import { shipMesh } from "./ship-mesh.ts";

/** What of the kernel's spin row the picture needs: where two halves on one cable turn about. */
export interface SpinAbout {
  mount: string;
  near_m: number;
  far_m: number;
}

/** What the kernel's sums of a state say of its turns: a rate set by gravity is its to work out. */
export interface StateTurns {
  about?: SpinAbout | null | undefined;
  rpm?: number | null;
  /** By the section's name (`sectionId`). */
  sections?: Readonly<Record<string, number | null>>;
}
export type TurnsByState = Readonly<Record<string, StateTurns | undefined>>;
export const turnsSummed = (rows: readonly Pick<ShipStateSums, "id" | "spin" | "sections">[] | undefined): TurnsByState =>
  Object.fromEntries((rows ?? []).map((x) => [x.id, { about: x.spin?.about, rpm: x.spin?.rpm ?? null, sections: Object.fromEntries((x.sections ?? []).map((y) => [sectionId(y), y.rpm])) }]));

/** A turn: revolutions a minute about an axis through a point of the build's frame. */
export interface Turn {
  rpm: number;
  axis: [number, number, number];
  centre: [number, number, number];
}
/** Some of the parts turning on the rest. */
export interface TurningSection extends Turn {
  id: string;
  /** The section this one is itself carried round by, by its place in the list. */
  within: number | null;
}

/** A cable from the part that lets out to the part let out, in the build's frame. */
export interface Cable {
  from: [number, number, number];
  to: [number, number, number];
  radius_m: number;
}

/** Every part's place in a state (or between two). */
export interface ShipPose {
  /** How each part has moved from where it is built, by its key; a part not listed has not moved. */
  moved: ReadonlyMap<string, Matrix4>;
  /** Parts let go and clear of the ship. */
  gone: ReadonlySet<string>;
  /** Parts on their way out (or back): they take no part in framing. */
  leaving: ReadonlySet<string>;
  cables: readonly Cable[];
  /** The whole ship turning. Null: still. */
  spin: Turn | null;
  /** Sections turning on it, and which of them each part goes round with (a part not listed stays). */
  sections: readonly TurningSection[];
  turnsWith: ReadonlyMap<string, number>;
}

/** The parts clipped, directly or through others, to `root`, with `root` first. */
export function hangingOff(placed: readonly PlacedPart[], root: string): string[] {
  const out = [root];
  for (let i = 0; i < out.length; i++) for (const q of placed) if (q.built.on === out[i] && !out.includes(q.key)) out.push(q.key);
  return out;
}

/** What a section is known by from one state to the next: its parts. */
export const sectionId = (s: Pick<ShipSection, "parts">): string => [...s.parts].sort().join(" ");

const inLine = (q: PlacedPart) => ["front", "behind"].includes(q.built.place ?? "front");
/**
 * The parts that turn when `root` does, itself first: what is clipped to it, directly or through others. A part in the
 * ship's own line turns with what is on its sides and not with the hull that goes on from its ends, which runs in
 * bearings there (the kernel's `states::carried`, the same rule).
 */
export function carriedBy(placed: readonly PlacedPart[], root: string): string[] {
  const q = placed.find((x) => x.key === root);
  const line = !!q && (q.built.on === undefined || inLine(q));
  return [root, ...placed.filter((x) => x.built.on === root && !(line && inLine(x))).flatMap((x) => hangingOff(placed, x.key))];
}
/** The section each part turns with: of two that carry it, the one it is clipped nearer to. */
export function turningWith(placed: readonly PlacedPart[], sections: readonly ShipSection[]): Map<string, number> {
  const near = new Map<string, number>();
  const out = new Map<string, number>();
  sections.forEach((s, i) => {
    for (const root of s.parts) {
      const all = carriedBy(placed, root);
      for (const k of all) if (all.length < (near.get(k) ?? Infinity)) near.set(k, all.length), out.set(k, i);
    }
  });
  return out;
}

const RAD = Math.PI / 180;
/** Slow at both ends, as a real mechanism starts and stops. */
export const ease = (k: number): number => {
  const x = Math.min(1, Math.max(0, k));
  return x * x * (3 - 2 * x);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** A part's own axes in the build's frame as a rotation: x along it, y the way it reaches out from the hull. */
function partAxes(q: PlacedPart): Matrix4 {
  const { m } = frameOf(q);
  const own = new Matrix4().set(m[0], m[3], m[6], 0, m[1], m[4], m[7], 0, m[2], m[5], m[8], 0, 0, 0, 0, 1);
  // On a hull a part's clock says which way it faces: +y turned onto (sin c, cos c) in (y, z), as builder-shapes.ts draws it.
  const flat = q.part.shape.hint === "panel" || q.part.kind === "solar" || q.part.kind === "radiator" || q.part.kind === "wing" || q.part.kind === "dish";
  return flat || q.built.place === "hull" ? own.multiply(new Matrix4().makeRotationX((90 - q.roll_deg) * RAD)) : own;
}

/** Which way a clipped part leaves the part it is on. */
export function wayOut(q: PlacedPart, on: PlacedPart | undefined): Vector3 {
  if (!on) return new Vector3(1, 0, 0);
  const m = frameOf(on).m;
  const along = new Vector3(m[0], m[1], m[2]);
  const place = q.built.place ?? "front";
  if (place === "front") return along;
  if (place === "behind") return along.negate();
  if (place === "bay") return new Vector3(m[6], m[7], m[8]);
  const c = frameOf(q).c;
  if (place === "port") {
    const p = on.part.points.find((x) => x.id === q.point);
    if (p) return new Vector3(m[0] * p.facing[0] + m[3] * p.facing[1] + m[6] * p.facing[2], m[1] * p.facing[0] + m[4] * p.facing[1] + m[7] * p.facing[2], m[2] * p.facing[0] + m[5] * p.facing[1] + m[8] * p.facing[2]).normalize();
  }
  // On the hull: straight out from the carrier's axis.
  const oc = frameOf(on).c;
  const d = new Vector3(c[0] - oc[0], c[1] - oc[1], c[2] - oc[2]);
  d.addScaledVector(along, -d.dot(along));
  if (d.lengthSq() < 1e-9) {
    const clock = (q.built.clock_deg ?? 0) * RAD;
    d.set(0, Math.sin(clock), Math.cos(clock));
  }
  return d.normalize();
}

/** The size of a build: the length of the box round its parts' centres and reach. */
function sizeOf(placed: readonly PlacedPart[]): number {
  const lo = new Vector3(Infinity, Infinity, Infinity);
  const hi = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const q of placed) {
    const c = new Vector3(...frameOf(q).c);
    const r = Math.max(q.part.shape.length_m / 2, q.part.shape.radius_m, q.part.shape.span_m ?? 0);
    lo.min(c.clone().subScalar(r));
    hi.max(c.addScalar(r));
  }
  return placed.length ? Math.max(1, hi.distanceTo(lo)) : 1;
}

/** One state's settings for one part. */
const outOf = (s: ShipState | null, key: string): number => {
  const m = s?.mounts?.[key];
  return m && typeof m === "object" ? m.let_out_m : 0;
};
const freeIn = (s: ShipState | null, key: string): number => (s?.mounts?.[key] === "released" ? 1 : 0);
const poseIn = (s: ShipState | null, q: PlacedPart): number => {
  // A door's leaves go by what the state says of the part it is in.
  const id = s?.poses?.[leafOf(q.key) ?? q.key];
  return id === undefined ? 0 : (q.part.motion?.poses[id] ?? 0);
};

/** The axis a state turns about: its own, across the cable for two halves let out on one, else along the ship. */
function axisOf(placed: readonly PlacedPart[], s: ShipState): [number, number, number] {
  const a = s.spin?.axis;
  if (a) {
    const n = Math.hypot(...a) || 1;
    return [a[0] / n, a[1] / n, a[2] / n];
  }
  const out = Object.keys(s.mounts ?? {}).filter((k) => outOf(s, k) > 0);
  if (out.length !== 1) return [1, 0, 0];
  const q = placed.find((x) => x.key === out[0]);
  if (!q) return [1, 0, 0];
  const d = wayOut(q, placed.find((x) => x.key === q.built.on));
  // Square to the cable, and as near upright as that allows, so the turn is seen from the side.
  const up = Math.abs(d.z) > 0.9 ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1);
  up.addScaledVector(d, -up.dot(d)).normalize();
  return [up.x, up.y, up.z];
}

/** The middle of some parts, each weighed by the size of its body: where a side of the ship is, for the picture. */
function middle(parts: readonly PlacedPart[], moved: ReadonlyMap<string, Matrix4>): Vector3 {
  const sum = new Vector3();
  let w = 0;
  for (const q of parts) {
    const c = new Vector3(...frameOf(q).c);
    const m = moved.get(q.key);
    if (m) c.applyMatrix4(m);
    const v = Math.max(1e-6, q.part.shape.length_m * q.part.shape.radius_m ** 2);
    sum.addScaledVector(c, v);
    w += v;
  }
  return w > 0 ? sum.divideScalar(w) : sum;
}

/** Where a state's spin turns about: the kernel's centre of mass between two halves on a cable, else the ship's own axis. */
function centreOf(placed: readonly PlacedPart[], s: ShipState, about: SpinAbout | null | undefined, moved: ReadonlyMap<string, Matrix4>): [number, number, number] {
  const lost = letGo(placed, s);
  const here = placed.filter((q) => !lost.has(q.key));
  const out = Object.keys(s.mounts ?? {}).filter((k) => outOf(s, k) > 0);
  if (out.length === 1) {
    const far = new Set(hangingOff(placed, out[0]!));
    const a = middle(here.filter((q) => !far.has(q.key)), moved);
    const b = middle(here.filter((q) => far.has(q.key)), moved);
    const total = about ? about.near_m + about.far_m : 0;
    const share = about && total > 0 ? about.near_m / total : 0.5;
    return a.lerp(b, share).toArray() as [number, number, number];
  }
  // Turning as one body: about the line the parts are built on, so a ring or a hull turns true.
  const c = middle(here, moved);
  return [c.x, 0, 0];
}

/** The line a section turns about: that of the part its first is clipped to, or its own where it is clipped to none. */
function lineOf(by: ReadonlyMap<string, PlacedPart>, s: ShipSection, moved: ReadonlyMap<string, Matrix4>): Pick<Turn, "axis" | "centre"> | null {
  const root = by.get(s.parts[0] ?? "");
  if (!root) return null;
  const on = by.get(root.built.on ?? "") ?? root;
  const { c, m } = frameOf(on);
  const own = s.spin.axis;
  const axis = own ? new Vector3(...own) : new Vector3(m[0], m[1], m[2]);
  const centre = new Vector3(...c);
  const to = moved.get(on.key);
  if (to) centre.applyMatrix4(to), axis.transformDirection(to);
  return { axis: axis.normalize().toArray() as [number, number, number], centre: centre.toArray() as [number, number, number] };
}

/** The way a section of these parts turns about when it is told no other, in the build's frame. */
export const sectionAxis = (placed: readonly PlacedPart[], parts: readonly string[]): [number, number, number] => lineOf(new Map(placed.map((q) => [q.key, q])), { parts: [...parts], spin: {} }, new Map())?.axis ?? [1, 0, 0];

/** A spin's rate: its own, or the kernel's where it is set by gravity (none until its sums are in). */
const rateOf = (s: ShipSpin | undefined, summed: number | null | undefined): number => (!s ? 0 : s.felt_g !== undefined ? (summed ?? 0) : (s.rpm ?? 0));

/**
 * How far out a part's floor is from a line, metres. One off the line has its floor on the side away from it, and is
 * measured straight out through its middle: the far corners of a long room are further from the line than its floor is.
 * One the line runs through (a drum, a ring) has it all the way round.
 */
function floorFrom(placed: readonly PlacedPart[], key: string, line: Pick<Turn, "axis" | "centre">, moved: ReadonlyMap<string, Matrix4>): number {
  const q = placed.find((x) => x.key === key)!;
  const [k, c, v] = [new Vector3(...line.axis), new Vector3(...line.centre), new Vector3()];
  const to = moved.get(key);
  const across = (p: Vector3) => {
    if (to) p.applyMatrix4(to);
    p.sub(c);
    return p.addScaledVector(k, -p.dot(k));
  };
  const off = across(new Vector3(...frameOf(q).c));
  const out = off.length() > q.part.shape.radius_m ? off.normalize() : null;
  let far = 0;
  for (const b of Object.values(shipMesh({ pieces: buildPieces([q]) }, { segments: 24, panel_m: 1 }).surfaces))
    for (let i = 0; i + 2 < (b?.positions.length ?? 0); i += 3) {
      across(v.set(b!.positions[i]!, b!.positions[i + 1]!, b!.positions[i + 2]!));
      far = Math.max(far, out ? v.dot(out) : v.length());
    }
  return far;
}

/**
 * The states with each turning crew room's floor measured on the build, so the kernel can say what is felt there and
 * what rate a wanted gravity takes. A radius the design states is left as it is, and so are two halves on one cable,
 * whose distances are the kernel's own. With no crew room aboard, what turns is measured itself.
 */
export function withFloors(states: readonly ShipState[], placed: readonly PlacedPart[]): ShipState[] {
  const by = new Map(placed.map((q) => [q.key, q]));
  return states.map((s) => {
    if (!doesTurn(s.spin) && !s.sections?.length) return s;
    const { moved } = shipPose(placed, s, s, 1);
    const lost = letGo(placed, s);
    const with_ = turningWith(placed, s.sections ?? []);
    const measured = (spin: ShipSpin, keys: string[], line: Pick<Turn, "axis" | "centre"> | null): ShipSpin => {
      const { floors_m: _, ...own } = spin;
      if (own.radius_m !== undefined || !line) return own;
      const here = keys.filter((k) => !lost.has(k));
      const rooms = here.filter((k) => by.get(k)!.part.kind === "habitat");
      const all = (rooms.length ? rooms : here).map((k) => [k, Math.round(floorFrom(placed, k, line, moved) * 1000) / 1000] as const);
      const floors = rooms.length ? all : [...all].sort((a, b) => b[1] - a[1]).slice(0, 1);
      return floors.length ? { ...own, floors_m: Object.fromEntries(floors) } : own;
    };
    const cable = Object.keys(s.mounts ?? {}).filter((k) => outOf(s, k) > 0).length === 1;
    const keys = placed.map((q) => q.key);
    return {
      ...s,
      ...(s.spin ? { spin: cable ? s.spin : measured(s.spin, keys.filter((k) => !with_.has(k)), { axis: axisOf(placed, s), centre: centreOf(placed, s, null, moved) }) } : {}),
      ...(s.sections ? { sections: s.sections.map((x, i) => ({ ...x, spin: measured(x.spin, keys.filter((k) => with_.get(k) === i), lineOf(by, x, moved)) })) } : {}),
    };
  });
}

/** The parts a state has let go, each with everything clipped to it. */
const letGo = (placed: readonly PlacedPart[], s: ShipState | null): Set<string> => {
  const out = new Set<string>();
  for (const [k, m] of Object.entries(s?.mounts ?? {})) if (m === "released") for (const x of hangingOff(placed, k)) out.add(x);
  return out;
};

/**
 * Where every part stands `k` of the way (0 to 1) from state `a` to state `b`. A null state is the ship as built.
 * `summed` is what the kernel's sums say of each state's turns, by state id.
 */
export function shipPose(placed: readonly PlacedPart[], a: ShipState | null, b: ShipState | null, k: number, summed: TurnsByState = {}): ShipPose {
  const e = ease(k);
  const by = new Map(placed.map((q) => [q.key, q]));
  const moved = new Map<string, Matrix4>();
  const gone = new Set<string>();
  const leaving = new Set<string>();
  const cables: Cable[] = [];
  const far = 2 * sizeOf(placed);
  const free = new Map<string, number>();
  for (const q of placed) {
    const on = q.built.on === undefined ? undefined : by.get(q.built.on);
    const base = on ? moved.get(on.key) : undefined;
    let mine: Matrix4 | null = null;
    // Folded or slid by its own motion, about its own line.
    const how = q.part.motion;
    const pose = how ? mix(poseIn(a, q), poseIn(b, q), e) : 0;
    if (how && pose !== 0) {
      const axes = partAxes(q);
      const axis = new Vector3(...how.axis).normalize().transformDirection(axes);
      if (how.kind === "hinge") {
        const at = how.at ?? [0, 0, 0];
        // The hinge line's place: from the part's centre, in its own axes (x counted from its stern).
        const p = new Vector3(at[0] - q.part.shape.length_m / 2, at[1], at[2]).applyMatrix4(axes).add(new Vector3(...frameOf(q).c));
        mine = new Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new Matrix4().makeRotationAxis(axis, pose * RAD)).multiply(new Matrix4().makeTranslation(-p.x, -p.y, -p.z));
      } else mine = new Matrix4().makeTranslation(axis.x * pose, axis.y * pose, axis.z * pose);
    }
    // Let out, or let go: straight off the part it is on.
    const len = mix(outOf(a, q.key), outOf(b, q.key), e);
    const f = mix(freeIn(a, q.key), freeIn(b, q.key), k * k);
    if (len > 0 || f > 0) {
      const d = wayOut(q, on).multiplyScalar(len + f * far);
      const t = new Matrix4().makeTranslation(d.x, d.y, d.z);
      mine = mine ? t.multiply(mine) : t;
    }
    const all = mine ? (base ? base.clone().multiply(mine) : mine) : base;
    if (all) moved.set(q.key, all);
    free.set(q.key, Math.max(f, on ? (free.get(on.key) ?? 0) : 0));
    const f1 = free.get(q.key)!;
    if (f1 >= 1) gone.add(q.key);
    else if (f1 > 0) leaving.add(q.key);
    if (len > 0 && on && f1 === 0) cables.push(...cablesOf(q, on, moved));
  }
  const rate = (s: ShipState | null) => rateOf(s?.spin, s ? summed[s.id]?.rpm : null);
  // Winding up or down, the ship turns about the one line: the spinning state's (the later one's, between two).
  const s = rate(b) !== 0 ? b : rate(a) !== 0 ? a : null;
  const rpm = mix(rate(a), rate(b), e);
  const spin = s && rpm !== 0 ? { rpm, axis: axisOf(placed, s), centre: centreOf(placed, s, summed[s.id]?.about, moved) } : null;
  // The sections of both, each winding from its rate in one to its rate in the other.
  const all = [...(b?.sections ?? []), ...(a === b ? [] : (a?.sections ?? []).filter((x) => !b?.sections?.some((y) => sectionId(x) === sectionId(y))))];
  const turnsWith = turningWith(placed, all);
  const sections = all.map((x): TurningSection => {
    const id = sectionId(x);
    const line = lineOf(by, x, moved);
    const on = by.get(x.parts[0]!)?.built.on;
    return { id, rpm: mix(sectionRate(a, id, summed), sectionRate(b, id, summed), e), axis: line?.axis ?? [1, 0, 0], centre: line?.centre ?? [0, 0, 0], within: (on !== undefined ? turnsWith.get(on) : undefined) ?? null };
  });
  return { moved, gone, leaving, cables, spin, sections, turnsWith };
}
const sectionRate = (s: ShipState | null, id: string, summed: TurnsByState): number => rateOf(s?.sections?.find((x) => sectionId(x) === id)?.spin, s ? summed[s.id]?.sections?.[id] : null);

/** Where each section of a pose has turned to after `turns` of its own, carried round by the one it is on. */
export function sectionTurns(pose: ShipPose, turns: (s: TurningSection) => number): Matrix4[] {
  const out: Matrix4[] = [];
  const of = (i: number, deep: number): Matrix4 => {
    const s = pose.sections[i]!;
    const own = turnOf(s, turns(s));
    return (out[i] ??= s.within !== null && s.within !== i && deep < pose.sections.length ? of(s.within, deep + 1).clone().multiply(own) : own);
  };
  pose.sections.forEach((_, i) => of(i, 0));
  return out;
}
/** The turns a section has made in `t_s` seconds at its steady rate, no faster than a picture can show. */
export const steadyTurns = (s: Turn, t_s: number): number => (drawnRpm(s.rpm) / 60) * t_s;

/** The room a part takes up as it goes round with its section: a box round the whole sweep. */
export function swept(box: Box3, pose: ShipPose, key: string): Box3 {
  let i = pose.turnsWith.get(key) ?? null;
  for (let n = 0; i !== null && n < pose.sections.length; n++) {
    const { axis, centre, within } = pose.sections[i]!;
    const [k, c] = [new Vector3(...axis), new Vector3(...centre)];
    let [lo, hi, out] = [Infinity, -Infinity, 0];
    for (let j = 0; j < 8; j++) {
      const v = new Vector3(j & 1 ? box.max.x : box.min.x, j & 2 ? box.max.y : box.min.y, j & 4 ? box.max.z : box.min.z).sub(c);
      const along = v.dot(k);
      [lo, hi, out] = [Math.min(lo, along), Math.max(hi, along), Math.max(out, v.addScaledVector(k, -along).length())];
    }
    const wide = new Vector3(...axis.map((x) => out * Math.sqrt(Math.max(0, 1 - x * x))));
    const [a, b] = [c.clone().addScaledVector(k, lo), c.clone().addScaledVector(k, hi)];
    box = new Box3().setFromPoints([a.clone().sub(wide), a.add(wide), b.clone().sub(wide), b.add(wide)]);
    i = within;
  }
  return box;
}

/** Four cables between the faces that were joined. */
function cablesOf(q: PlacedPart, on: PlacedPart, moved: ReadonlyMap<string, Matrix4>): Cable[] {
  const d = wayOut(q, on);
  const place = q.built.place ?? "front";
  const L = on.part.shape.length_m;
  // Where the joint is on the carrier: its end, its hull under the part, or the part's own place in a bay or at a port.
  const c = new Vector3(...frameOf(q).c);
  const joint = place === "front" ? new Vector3(...partToBuild(on, [L, 0, 0])) : place === "behind" ? new Vector3(...partToBuild(on, [0, 0, 0])) : c;
  const r = Math.min(on.part.shape.radius_m, q.part.shape.radius_m) * 0.7;
  const side = (Math.abs(d.z) > 0.9 ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1)).cross(d).normalize();
  const up = side.clone().cross(d).normalize();
  const mOn = moved.get(on.key);
  const mQ = moved.get(q.key);
  return [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([u, v]) => {
    const p = joint.clone().addScaledVector(side, u! * r * Math.SQRT1_2).addScaledVector(up, v! * r * Math.SQRT1_2);
    const from = p.clone();
    const to = p.clone();
    if (mOn) from.applyMatrix4(mOn);
    if (mQ) to.applyMatrix4(mQ);
    return { from: from.toArray() as [number, number, number], to: to.toArray() as [number, number, number], radius_m: Math.max(0.02, r * 0.03) };
  });
}

/** The ship turned by `turns` about its spin's axis and centre, as a matrix (identity when it does not spin). */
export function turnOf(spin: Turn | null, turns: number): Matrix4 {
  if (!spin) return new Matrix4();
  const [x, y, z] = spin.centre;
  return new Matrix4()
    .makeTranslation(x, y, z)
    .multiply(new Matrix4().makeRotationAxis(new Vector3(...spin.axis), turns * 2 * Math.PI))
    .multiply(new Matrix4().makeTranslation(-x, -y, -z));
}

/** The fastest a turn is drawn, rpm: beyond it a picture at sixty frames a second would show a false slow turn. */
export const MAX_DRAWN_RPM = 60;
const drawnRpm = (rpm: number) => Math.max(-MAX_DRAWN_RPM, Math.min(MAX_DRAWN_RPM, rpm));

/** Turns made by `t_s` seconds into a change that winds `from` rpm to `to` over `over_s`, the rate easing as `ease`. */
function windTurns(from: number, to: number, over_s: number, k: number): number {
  // The integral of the eased rate: from + (to - from)(3x^2 - 2x^3), from 0 to k.
  return (over_s / 60) * (from * k + (to - from) * (k ** 3 - k ** 4 / 2));
}

/** What the picture draws this frame. */
export interface ShipFrame {
  pose: ShipPose;
  /** The whole ship's turn. */
  turn: Matrix4;
  /** Where a part is this frame, from where it is built: its state's move, its section's turn and the ship's. */
  at: (key: string, out?: Matrix4) => Matrix4;
  /** The two poses the camera frames between, and how far it is from the first to the second. */
  fit: [ShipPose, ShipPose, number];
  /** Still changing state. */
  changing: boolean;
  /** Another frame is wanted: changing or spinning. */
  moving: boolean;
}

const placedBy = (pose: ShipPose, turn: Matrix4, chain: readonly Matrix4[]): ShipFrame["at"] => {
  return (key, out = new Matrix4()) => {
    out.copy(turn);
    const c = chain[pose.turnsWith.get(key) ?? -1];
    if (c) out.multiply(c);
    const m = pose.moved.get(key);
    return m ? out.multiply(m) : out;
  };
};

/** Turns made since it was last at rest or last changed: those already made then, and now. */
interface Wound {
  before: number;
  now: number;
}

/**
 * A ship standing in a state and changing between them, on the picture's clock (milliseconds). It holds no timer: the
 * view asks for the frame at a time. `still` (a postcard, reduced motion) draws the end of any change, not turning.
 */
export class ShipStand {
  readonly #placed: readonly PlacedPart[];
  readonly #states: ReadonlyMap<string, ShipState>;
  readonly #summed: TurnsByState;
  readonly #ends = new Map<string, ShipPose>();
  #from: string | null = null;
  #to: string | null;
  #t0 = 0;
  #over = 0;
  /** The whole ship's turns, under "", and each section's. */
  readonly #wound = new Map<string, Wound>();

  constructor(placed: readonly PlacedPart[], states: readonly ShipState[], state: string | null, summed: TurnsByState = {}) {
    this.#placed = placed;
    this.#states = new Map(states.map((s) => [s.id, s]));
    this.#summed = summed;
    this.#from = this.#to = state;
  }

  get state(): string | null {
    return this.#to;
  }

  #of(id: string | null): ShipState | null {
    return id === null ? null : (this.#states.get(id) ?? null);
  }
  #end(id: string | null): ShipPose {
    const k = id ?? "";
    let p = this.#ends.get(k);
    if (!p) this.#ends.set(k, (p = shipPose(this.#placed, this.#of(id), this.#of(id), 1, this.#summed)));
    return p;
  }
  /** The rate of the whole ship ("") or of a section in a state. */
  #rpm(id: string | null, which: string): number {
    const s = this.#of(id);
    return drawnRpm(which ? sectionRate(s, which, this.#summed) : rateOf(s?.spin, s ? this.#summed[s.id]?.rpm : null));
  }
  /** Its turns at `t` ms into the change (`k` of the way), and whether it is still going round. */
  #turned(which: string, t: number, k: number, changed: boolean): { turns: number; going: boolean } {
    const w = this.#wound.get(which) ?? { before: 0, now: 0 };
    this.#wound.set(which, w);
    const [r0, r1] = [this.#rpm(this.#from, which), this.#rpm(this.#to, which)];
    let turns = w.before;
    if (changed) {
      let wound = windTurns(r0, r1, this.#over / 1000, k);
      const all = windTurns(r0, r1, this.#over / 1000, 1);
      // What comes to rest does so the way up it was built: the winding down is stretched to end on a whole turn.
      if (r1 === 0 && all !== 0) wound *= (Math.sign(all) * Math.max(1, Math.round(Math.abs(w.before + all))) - w.before) / all;
      turns += wound;
    }
    if (k >= 1) turns += ((t - this.#over) / 60000) * r1;
    w.now = turns;
    return { turns, going: r1 !== 0 };
  }

  /** Change to another state over `over_ms` from `now`. A change under way is finished first. */
  go(to: string | null, now: number, over_ms: number): void {
    for (const w of this.#wound.values()) w.before = w.now % 1;
    this.#from = this.#to;
    this.#to = to;
    this.#t0 = now;
    this.#over = Math.max(0, over_ms);
  }

  at(now: number, still = false): ShipFrame {
    const b = this.#end(this.#to);
    if (still) return { pose: b, turn: new Matrix4(), at: placedBy(b, new Matrix4(), []), fit: [b, b, 1], changing: false, moving: false };
    const t = Math.max(0, now - this.#t0);
    const k = this.#over > 0 ? Math.min(1, t / this.#over) : 1;
    const changed = this.#from !== this.#to && this.#over > 0;
    const changing = changed && k < 1;
    const pose = changing ? shipPose(this.#placed, this.#of(this.#from), this.#of(this.#to), k, this.#summed) : b;
    const whole = this.#turned("", t, k, changed);
    let going = whole.going;
    const turn = turnOf(pose.spin, whole.turns);
    const chain = sectionTurns(pose, (s) => {
      const x = this.#turned(s.id, t, k, changed);
      going ||= x.going;
      return x.turns;
    });
    return { pose, turn, at: placedBy(pose, turn, chain), fit: changing ? [this.#end(this.#from), b, ease(k)] : [b, b, 1], changing, moving: changing || going };
  }

  /** Part way through a change that the campaign's clock is timing (`k` from 0 to 1), held there. */
  partWay(from: string | null, to: string | null, k: number): ShipFrame {
    const pose = shipPose(this.#placed, this.#of(from), this.#of(to), k, this.#summed);
    return { pose, turn: new Matrix4(), at: placedBy(pose, new Matrix4(), []), fit: [this.#end(from), this.#end(to), ease(k)], changing: k < 1, moving: false };
  }
}
