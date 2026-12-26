// A ship's states as a picture (YD19's drawn half; Shipyard design section 21 points 7 and 8, render engine design 24.3
// and 25): where every part of a build stands in a named state, and on the way from one state to another. A part let go
// moves clear and is gone; a part let out stands off on its cables; a part that folds turns about its hinge or slides
// along its line; a spinning ship turns about its centre of mass at its true rate. Moves only: the parts' shapes stay
// as they are built, so a change is a handful of matrices a frame. No figure is worked out here: masses, the centre
// two halves turn about and the felt gravity are the kernel's (`ship_sums` states).
import { Matrix4, Vector3 } from "three";
import type { ShipState } from "../../ui-contract/src/index.ts";
import { frameOf, partToBuild, type PlacedPart } from "./ship-build.ts";

/** What of the kernel's spin row the picture needs: where two halves on one cable turn about. */
export interface SpinAbout {
  mount: string;
  near_m: number;
  far_m: number;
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
  /** Turning: revolutions a minute about an axis through a point of the build's frame. Null: still. */
  spin: { rpm: number; axis: [number, number, number]; centre: [number, number, number] } | null;
}

/** The parts clipped, directly or through others, to `root`, with `root` first. */
export function hangingOff(placed: readonly PlacedPart[], root: string): string[] {
  const out = [root];
  for (let i = 0; i < out.length; i++) for (const q of placed) if (q.built.on === out[i] && !out.includes(q.key)) out.push(q.key);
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
  const id = s?.poses?.[q.key];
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

/** The parts a state has let go, each with everything clipped to it. */
const letGo = (placed: readonly PlacedPart[], s: ShipState | null): Set<string> => {
  const out = new Set<string>();
  for (const [k, m] of Object.entries(s?.mounts ?? {})) if (m === "released") for (const x of hangingOff(placed, k)) out.add(x);
  return out;
};

/**
 * Where every part stands `k` of the way (0 to 1) from state `a` to state `b`. A null state is the ship as built.
 * `about` gives the kernel's centre for a state's spin, by state id.
 */
export function shipPose(placed: readonly PlacedPart[], a: ShipState | null, b: ShipState | null, k: number, about: Readonly<Record<string, SpinAbout | null | undefined>> = {}): ShipPose {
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
  const turning = (s: ShipState | null) => (s?.spin && s.spin.rpm > 0 ? s : null);
  // Winding up or down, the ship turns about the one line: the spinning state's (the later one's, between two).
  const s = turning(b) ?? turning(a);
  const rpm = mix(turning(a)?.spin!.rpm ?? 0, turning(b)?.spin!.rpm ?? 0, e);
  const spin = s && rpm > 0 ? { rpm, axis: axisOf(placed, s), centre: centreOf(placed, s, about[s.id], moved) } : null;
  return { moved, gone, leaving, cables, spin };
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
export function turnOf(spin: ShipPose["spin"], turns: number): Matrix4 {
  if (!spin) return new Matrix4();
  const [x, y, z] = spin.centre;
  return new Matrix4()
    .makeTranslation(x, y, z)
    .multiply(new Matrix4().makeRotationAxis(new Vector3(...spin.axis), turns * 2 * Math.PI))
    .multiply(new Matrix4().makeTranslation(-x, -y, -z));
}

/** The fastest a turn is drawn, rpm: beyond it a picture at sixty frames a second would show a false slow turn. */
export const MAX_DRAWN_RPM = 60;

/** Turns made by `t_s` seconds into a change that winds `from` rpm to `to` over `over_s`, the rate easing as `ease`. */
function windTurns(from: number, to: number, over_s: number, k: number): number {
  // The integral of the eased rate: from + (to - from)(3x^2 - 2x^3), from 0 to k.
  return (over_s / 60) * (from * k + (to - from) * (k ** 3 - k ** 4 / 2));
}

/** What the picture draws this frame. */
export interface ShipFrame {
  pose: ShipPose;
  turn: Matrix4;
  /** The two poses the camera frames between, and how far it is from the first to the second. */
  fit: [ShipPose, ShipPose, number];
  /** Still changing state. */
  changing: boolean;
  /** Another frame is wanted: changing or spinning. */
  moving: boolean;
}

/**
 * A ship standing in a state and changing between them, on the picture's clock (milliseconds). It holds no timer: the
 * view asks for the frame at a time. `still` (a postcard, reduced motion) draws the end of any change, not turning.
 */
export class ShipStand {
  readonly #placed: readonly PlacedPart[];
  readonly #states: ReadonlyMap<string, ShipState>;
  readonly #about: Readonly<Record<string, SpinAbout | null | undefined>>;
  readonly #ends = new Map<string, ShipPose>();
  #from: string | null = null;
  #to: string | null;
  #t0 = 0;
  #over = 0;
  /** Turns already made when the change (or the steady spin) began, and the last frame's. */
  #turns0 = 0;
  #turns = 0;

  constructor(placed: readonly PlacedPart[], states: readonly ShipState[], state: string | null, about: Readonly<Record<string, SpinAbout | null | undefined>> = {}) {
    this.#placed = placed;
    this.#states = new Map(states.map((s) => [s.id, s]));
    this.#about = about;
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
    if (!p) this.#ends.set(k, (p = shipPose(this.#placed, this.#of(id), this.#of(id), 1, this.#about)));
    return p;
  }
  #rpm(id: string | null): number {
    return Math.min(MAX_DRAWN_RPM, this.#of(id)?.spin?.rpm ?? 0);
  }

  /** Change to another state over `over_ms` from `now`. A change under way is finished first. */
  go(to: string | null, now: number, over_ms: number): void {
    this.#turns0 = this.#turns % 1;
    this.#from = this.#to;
    this.#to = to;
    this.#t0 = now;
    this.#over = Math.max(0, over_ms);
  }

  at(now: number, still = false): ShipFrame {
    const b = this.#end(this.#to);
    if (still) return { pose: b, turn: new Matrix4(), fit: [b, b, 1], changing: false, moving: false };
    const t = Math.max(0, now - this.#t0);
    const k = this.#over > 0 ? Math.min(1, t / this.#over) : 1;
    const [r0, r1] = [this.#rpm(this.#from), this.#rpm(this.#to)];
    const changed = this.#from !== this.#to && this.#over > 0;
    let turns = this.#turns0;
    if (changed) {
      let wound = windTurns(r0, r1, this.#over / 1000, k);
      const all = windTurns(r0, r1, this.#over / 1000, 1);
      // A ship that comes to rest does so the way up it was built: the winding down is stretched to end on a whole turn.
      if (r1 === 0 && all > 0) wound *= (Math.max(1, Math.round(this.#turns0 + all)) - this.#turns0) / all;
      turns += wound;
    }
    if (k >= 1 && r1 > 0) turns += ((t - this.#over) / 60000) * r1;
    this.#turns = turns;
    if (!changed || k >= 1) return { pose: b, turn: turnOf(b.spin, turns), fit: [b, b, 1], changing: false, moving: r1 > 0 };
    const pose = shipPose(this.#placed, this.#of(this.#from), this.#of(this.#to), k, this.#about);
    return { pose, turn: turnOf(pose.spin, turns), fit: [this.#end(this.#from), b, ease(k)], changing: true, moving: true };
  }

  /** Part way through a change that the campaign's clock is timing (`k` from 0 to 1), held there. */
  partWay(from: string | null, to: string | null, k: number): ShipFrame {
    const pose = shipPose(this.#placed, this.#of(from), this.#of(to), k, this.#about);
    return { pose, turn: new Matrix4(), fit: [this.#end(from), this.#end(to), ease(k)], changing: k < 1, moving: false };
  }
}
