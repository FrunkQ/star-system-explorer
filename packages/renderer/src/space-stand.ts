// Which way a craft in space points, and where one held by another is (AT1). The facts are the kernel's
// (crates/sse-trigger/src/stand.rs); the turns here are the same as its own, so a craft let go starts where it was drawn.
export type V3 = [number, number, number];
/** A build's x, y and z as directions in another frame. */
export type Triad = [V3, V3, V3];

/** `construct.heading`: which way its x and y point, in the frame it holds to. */
export interface Heading {
  /** orbit: out from its world, along its flight, its orbit's pole. star: to the star first. sky: the system's own axes. */
  of: "orbit" | "star" | "sky";
  x: V3;
  y: V3;
}
/** `mount.berth`: its middle from its carrier's middle, its x and y, and the way it leaves, in the carrier's frame. */
export interface Berth {
  at_m: V3;
  x: V3;
  y: V3;
  out: V3;
}

export const dot = (a: Readonly<V3>, b: Readonly<V3>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Readonly<V3>, b: Readonly<V3>): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: Readonly<V3>): V3 => {
  const k = 1 / (Math.hypot(...a) || 1);
  return [a[0] * k, a[1] * k, a[2] * k];
};
/** A direction or a place given in the frame `t`, in the one `t` is given in. */
export const turnedBy = (t: Readonly<Triad>, p: Readonly<V3>): V3 => [0, 1, 2].map((i) => t[0][i]! * p[0] + t[1][i]! * p[1] + t[2][i]! * p[2]) as V3;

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

/** The build's axes under a heading, or null where it says nothing. */
export function headed(h: Heading, r: Readonly<V3>, v: Readonly<V3>, sun: Readonly<V3>): Triad | null {
  const own = squared(h.x, h.y);
  const f = frameOf(h.of, r, v, sun);
  return own && f ? (own.map((a) => turnedBy(f, a)) as Triad) : null;
}

/** Where a held craft is and how it is turned, from how its carrier stands. */
export function berthed(on: { r_m: Readonly<V3>; axes: Readonly<Triad> }, b: Berth): { r_m: V3; axes: Triad } {
  const p = turnedBy(on.axes, b.at_m);
  const own = squared(b.x, b.y) ?? [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  return { r_m: [on.r_m[0] + p[0], on.r_m[1] + p[1], on.r_m[2] + p[2]], axes: own.map((a) => turnedBy(on.axes, a)) as Triad };
}

/** A craft to be stood: what the kernel says of it. */
export interface Standing {
  id: string;
  near: { r_m: V3; v_m_s: V3 };
  /** The way to its star. */
  sun: V3;
  heading?: Heading | undefined;
  held?: { on: string; berth: Berth | null } | undefined;
}

/**
 * Each craft's middle and axes. `free` says how one with no heading hangs; `berth`, where one is held whose berth was
 * never measured (null: at its carrier's middle).
 */
export function stood<C extends Standing>(crafts: readonly C[], free: (c: C) => Triad, berth: (carrier: C, held: C) => Berth | null): Map<string, { r_m: V3; axes: Triad }> {
  const by = new Map(crafts.map((c) => [c.id, c]));
  const out = new Map<string, { r_m: V3; axes: Triad }>();
  const stand = (c: C, above: readonly string[]): { r_m: V3; axes: Triad } => {
    const had = out.get(c.id);
    if (had) return had;
    const on = c.held && !above.includes(c.held.on) ? by.get(c.held.on) : undefined;
    let s: { r_m: V3; axes: Triad } | null = null;
    if (on) {
      const b = c.held!.berth ?? berth(on, c);
      if (b) s = berthed(stand(on, [...above, c.id]), b);
    }
    s ??= { r_m: c.near.r_m, axes: (c.heading && headed(c.heading, c.near.r_m, c.near.v_m_s, c.sun)) || free(c) };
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
export const headingId = (h: Heading): string | null => HEADINGS.find((k) => k.heading.of === h.of && eq(unit(h.x), k.heading.x) && eq(unit(h.y), k.heading.y))?.id ?? null;
