// Which way a craft in space points, and where one held by another is (AT1). The facts are the kernel's
// (crates/sse-trigger/src/stand.rs); the turns here are the same as its own, so a craft let go starts where it was drawn.
import { pairNow, type HeldLine } from "./pair.ts";
export type V3 = [number, number, number];
/** A build's x, y and z as directions in another frame. */
export type Triad = [V3, V3, V3];

/** `construct.heading`: which way its x and y point, in the frame it holds to. */
export interface Heading {
  /** orbit: out from its world, along its flight, its orbit's pole. star: to the star first. sky: the system's own axes. */
  of: "orbit" | "star" | "sky";
  x: V3;
  y: V3;
  /** It goes round a line of its own, turns a second (AT2: let go while it turned with another); x and y are as it stood when read. */
  turn?: { hz: number; axis: V3; from_hz?: number; over_s?: number } | undefined;
}
/** `mount.berth`: its middle from its carrier's middle, its x and y, and the way it leaves, in the carrier's frame. */
export interface Berth {
  at_m: V3;
  x: V3;
  y: V3;
  out: V3;
}

/** `held.come` as `ships_at` gives it (AT3): the rest of its way in to its berth. In its carrier's frame, before `turns` about `axis` is put on. */
export interface HeldCome {
  motion: readonly { after_s: number; at_m: V3; x: V3; y: V3; turns: number; hz: number }[];
  /** The line its carrier turns about, which it takes up on the way. */
  axis: V3;
  left_s: number;
  /** What the two will turn about once it is there, from its carrier, when they will. */
  about_m?: V3;
}

export const dot = (a: Readonly<V3>, b: Readonly<V3>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const plus = (a: Readonly<V3>, b: Readonly<V3>): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const cross = (a: Readonly<V3>, b: Readonly<V3>): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: Readonly<V3>): V3 => {
  const k = 1 / (Math.hypot(...a) || 1);
  return [a[0] * k, a[1] * k, a[2] * k];
};
/** A direction or a place given in the frame `t`, in the one `t` is given in. */
export const turnedBy = (t: Readonly<Triad>, p: Readonly<V3>): V3 => [0, 1, 2].map((i) => t[0][i]! * p[0] + t[1][i]! * p[1] + t[2][i]! * p[2]) as V3;

/** `p` turned about the unit way `k` by whole turns, right-handed. */
export function turnedAbout(k: Readonly<V3>, turns: number, p: Readonly<V3>): V3 {
  const a = (turns - Math.floor(turns)) * 2 * Math.PI;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const x = cross(k, p);
  const along = dot(k, p) * (1 - c);
  return [p[0] * c + x[0] * s + k[0] * along, p[1] * c + x[1] * s + k[1] * along, p[2] * c + x[2] * s + k[2] * along];
}

/** How far round one goes in `dt` seconds that comes to its rate at an even pace over `over_s`. */
function roundIn(t: NonNullable<Heading["turn"]>, dt: number): number {
  const over = t.over_s ?? 0;
  const up = Math.min(dt, over);
  const now = t.from_hz ?? 0;
  return (up > 0 ? (now + (now + ((t.hz - now) * up) / over)) / 2 : 0) * Math.max(0, up) + t.hz * (dt - Math.max(0, up));
}

/** From x and y, y made square to x; null where they are no two directions. */
export function squared(x: Readonly<V3>, y: Readonly<V3>): Triad | null {
  const a = unit(x);
  const b = unit(y);
  const k = dot(a, b);
  const q: V3 = [b[0] - k * a[0], b[1] - k * a[1], b[2] - k * a[2]];
  if (!(dot(a, a) > 0.5) || !(dot(q, q) > 1e-12)) return null;
  const c = unit(q);
  return [a, c, cross(a, c)];
}

/** The frame a heading is held in (sse-nav `heading_frame`): `r` and `v` about its world, `sun` the way to the star. */
function frameOf(of: Heading["of"], r: Readonly<V3>, v: Readonly<V3>, sun: Readonly<V3>): Triad | null {
  if (of === "sky") return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  if (of === "star") {
    const x = unit(sun);
    const side = cross([0, 0, 1], x);
    const y: V3 = Math.hypot(...side) > 0 ? unit(side) : [0, 1, 0];
    return [x, y, cross(x, y)];
  }
  const h = cross(r, v);
  if (!(Math.hypot(...h) > 0)) return null;
  const [x, z] = [unit(r), unit(h)];
  return [x, cross(z, x), z];
}

/** The build's axes under a heading, or null where it says nothing; `turns` how far round it has gone since it was read. */
export function headed(h: Heading, r: Readonly<V3>, v: Readonly<V3>, sun: Readonly<V3>, turns = 0): Triad | null {
  const still = squared(h.x, h.y);
  const k = still && h.turn ? unit(turnedBy(still, h.turn.axis)) : null;
  const own = k ? (still!.map((a) => turnedAbout(k, turns, a)) as Triad) : still;
  const f = frameOf(h.of, r, v, sun);
  return own && f ? (own.map((a) => turnedBy(f, a)) as Triad) : null;
}

/** Where a held craft is and how it is turned, from how its carrier stands. */
export function berthed(on: { r_m: Readonly<V3>; axes: Readonly<Triad> }, b: Berth): { r_m: V3; axes: Triad } {
  const p = turnedBy(on.axes, b.at_m);
  const own = squared(b.x, b.y) ?? [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  return { r_m: [on.r_m[0] + p[0], on.r_m[1] + p[1], on.r_m[2] + p[2]], axes: own.map((a) => turnedBy(on.axes, a)) as Triad };
}

/** One coming in, as its berth would have it `after_s` on from when its way was read; null once it is there. */
export function comingNow(c: HeldCome, after_s: number): Berth | null {
  const rows = c.motion;
  if (after_s >= c.left_s || !rows.length) return null;
  let i = 0;
  while (i + 2 < rows.length && rows[i + 1]!.after_s <= after_s) i++;
  const a = rows[i]!;
  const b = rows[i + 1] ?? a;
  const h = b.after_s - a.after_s;
  const k = h > 0 ? Math.min(1, Math.max(0, (after_s - a.after_s) / h)) : 0;
  const mix = (p: Readonly<V3>, q: Readonly<V3>) => p.map((x, n) => x + (q[n]! - x) * k) as V3;
  // How far round: a curve through both rows at both their rates.
  const turns = a.turns + (b.turns - a.turns) * k * k * (3 - 2 * k) + h * k * (1 - k) * (a.hz * (1 - k) - b.hz * k);
  const turn = (p: Readonly<V3>) => turnedAbout(unit(c.axis), turns, p);
  return { at_m: turn(mix(a.at_m, b.at_m)), x: turn(mix(a.x, b.x)), y: turn(mix(a.y, b.y)), out: c.axis };
}

/** A craft to be stood: what the kernel says of it. */
export interface Standing {
  id: string;
  near: { r_m: V3; v_m_s: V3 };
  /** Where no world is near, what its headings are told by instead: the way out to it and the way it goes. */
  way?: { r: V3; v: V3 } | undefined;
  /** The way to its star. */
  sun: V3;
  heading?: Heading | undefined;
  held?: { on: string; berth: Berth | null; line?: HeldLine | undefined; come?: HeldCome | undefined } | undefined;
  /** How long after it was read this moment is, seconds. */
  after_s?: number | undefined;
}

/** Where one stands: its middle, its axes, and for the held one of a pair the line's ends and what the two turn about, all from its world. */
export interface Stands {
  r_m: V3;
  axes: Triad;
  line?: { ends: [V3, V3]; about: V3; hz: number };
  /** For one still on its way in: the carrier, and what the two will turn about. */
  joins?: { on: string; about: V3 };
}

/**
 * Each craft's middle and axes. `free` says how one with no heading hangs; `berth`, where one is held whose berth was
 * never measured (null: at its carrier's middle). `turns` says how far round one going at `hz` is drawn, where the clock
 * runs too fast for how far it really is to be followed by eye.
 */
export function stood<C extends Standing>(crafts: readonly C[], free: (c: C) => Triad, berth: (carrier: C, held: C) => Berth | null, turns: (hz: number) => number | undefined = () => undefined): Map<string, Stands> {
  const by = new Map(crafts.map((c) => [c.id, c]));
  // Each carrier with one of its held on a line: they swing about their shared centre of mass, the carrier too.
  const swings = new Map<string, C>();
  for (const c of crafts) if (c.held?.line && by.has(c.held.on) && !swings.has(c.held.on)) swings.set(c.held.on, c);
  const out = new Map<string, Stands>();
  const alone = (c: C): Stands => ({ r_m: c.near.r_m, axes: (c.heading && headed(c.heading, c.way?.r ?? c.near.r_m, c.way?.v ?? c.near.v_m_s, c.sun, c.heading.turn ? (turns(c.heading.turn.hz) ?? roundIn(c.heading.turn, c.after_s ?? 0)) : 0)) || free(c) });
  const stand = (c: C, above: readonly string[]): Stands => {
    const had = out.get(c.id);
    if (had) return had;
    const on = c.held && !above.includes(c.held.on) ? by.get(c.held.on) : undefined;
    let s: Stands | null = null;
    const other = swings.get(c.id) ?? (on && swings.get(on.id) === c ? c : undefined);
    const line = other?.held?.line;
    const now = line && !(on && on.held) ? pairNow(line, c.after_s ?? 0, turns(line.motion[0]?.hz ?? 0)) : null;
    if (now) {
      const root = alone(on && other === c ? on : c);
      const from = (p: Readonly<V3>): V3 => plus(root.r_m, turnedBy(root.axes, p));
      const mine = other === c ? now.held : now.on;
      s = { r_m: from(mine.at_m), axes: mine.axes.map((a) => turnedBy(root.axes, a)) as Triad };
      if (other === c) s.line = { ends: [from(now.ends[0]), from(now.ends[1])], about: from(now.centre_m), hz: now.hz };
    } else if (on) {
      const b = (c.held!.come && comingNow(c.held!.come, c.after_s ?? 0)) || (c.held!.berth ?? berth(on, c));
      const root = b && stand(on, [...above, c.id]);
      if (root) s = berthed(root, b);
      const about = c.held!.come?.about_m;
      if (s && root && about && (c.after_s ?? 0) < c.held!.come!.left_s) s.joins = { on: on.id, about: plus(root.r_m, turnedBy(root.axes, about)) };
    }
    s ??= alone(c);
    out.set(c.id, s);
    return s;
  };
  for (const c of crafts) stand(c, []);
  return out;
}

const eq = (a: Readonly<V3>, b: Readonly<V3>) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-6;
/** The headings a craft can be told to hold, each with its words. */
export const HEADINGS: readonly { id: string; label: string; heading: Heading }[] = [
  { id: "flight", label: "Nose along its flight", heading: { of: "orbit", x: [0, 1, 0], y: [0, 0, 1] } },
  { id: "world", label: "Nose to the world", heading: { of: "orbit", x: [-1, 0, 0], y: [0, 0, 1] } },
  { id: "away", label: "Nose away from the world", heading: { of: "orbit", x: [1, 0, 0], y: [0, 0, 1] } },
  { id: "star", label: "Nose to the star", heading: { of: "star", x: [1, 0, 0], y: [0, 1, 0] } },
];
/** Which of them a heading is, or null for one of its own (a craft let go keeps the way it was turned). */
export const headingId = (h: Heading): string | null => (h.turn ? undefined : HEADINGS.find((k) => k.heading.of === h.of && eq(unit(h.x), k.heading.x) && eq(unit(h.y), k.heading.y)))?.id ?? null;
