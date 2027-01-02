// V3 gap item 14, stage 3: the 3D model, built once from the same layout the side and top views draw, so the model
// and the plans always agree. Generation is a one-off and may be heavy; the result is a handful of plain triangle
// buffers (one per surface kind) that any device draws cheaply. Texture coordinates run in metres over `panel_m` (the
// views pass 1, so they are plain metres, as the material library reads them), so panels are the same real size on a
// 30 m courier and a 5 km torch. Pure data here; three.js only in
// gpu-ship.ts.
import { rockLength, rockMesh, type RockShape } from "./mined-rock.ts";
import { ringPoints, type PortMark } from "./compound-layout.ts";
import type { Piece, ShipLayout, SystemKind } from "./ship-design.ts";

/** Surface kinds: each gets one buffer and one material from the style's `skin`. */
export type Surface = "hull" | "tanks" | "radiators" | "spine" | "drive" | "shield";

export const SURFACE_OF: Record<SystemKind, Surface | null> = {
  sensors: "hull",
  crew: "hull",
  cargo: "hull",
  tanks: "tanks",
  radiators: "radiators",
  drive: "drive",
  spine: "spine",
  plume: null,
  shield: "shield",
  wings: "hull",
  legs: "spine",
  chute: "hull",
  scoop: "drive",
  bay: "hull",
  tether: "spine",
  port: "drive",
};

export interface SurfaceBuffers {
  positions: Float32Array;
  normals: Float32Array;
  /** Metres along and around, over the style's panel size. */
  uvs: Float32Array;
  indices: Uint32Array;
}

export interface ShipMesh {
  surfaces: Partial<Record<Surface, SurfaceBuffers>>;
  triangles: number;
  /** [min, max] corners in metres, x along the ship from the stern. */
  bounds: [[number, number, number], [number, number, number]];
  /** The same for the modules alone (no radiators, no spine), for closing in on the ship itself. */
  hull_bounds: [[number, number, number], [number, number, number]];
  /** The modules without the drive either, for an aerobraking pass, where the shield end is what matters. */
  front_bounds: [[number, number, number], [number, number, number]];
}

class Builder {
  p: number[] = [];
  n: number[] = [];
  uv: number[] = [];
  i: number[] = [];
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number): number {
    this.p.push(x, y, z);
    this.n.push(nx, ny, nz);
    this.uv.push(u, v);
    return this.p.length / 3 - 1;
  }
  done(): SurfaceBuffers {
    return { positions: new Float32Array(this.p), normals: new Float32Array(this.n), uvs: new Float32Array(this.uv), indices: new Uint32Array(this.i) };
  }
}

/** The corner angles round a flat-sided body (Piece.sides) and how far out its corners sit for a radius to its flats:
 * a flat centred facing +y (angle 0), so a box shows a face to the side and one up. */
function flats(n: number): { at: (s: number) => number; out: number } {
  return { at: (s) => (2 * Math.PI * s) / n - Math.PI / n, out: 1 / Math.cos(Math.PI / n) };
}

/** A flat-sided frustum (Piece.sides): each face its own two triangles with its own normal, so the flats read as flat.
 * `put` turns (along, across, up) into the model's frame and `turn` does the same for a normal. */
function flatSides(b: Builder, n: number, t0: number, t1: number, r0: number, r1: number, dir: number, put: (t: number, u: number, w: number) => [number, number, number], turn: (t: number, u: number, w: number) => [number, number, number], panel: number): void {
  const f = flats(n);
  const len = Math.abs(t1 - t0);
  const slope = (r0 - r1) / Math.max(len, 1e-9);
  const k = 1 / Math.sqrt(1 + slope * slope);
  const vert = (q: [number, number, number], nn: [number, number, number], uu: number, vv: number) => b.vert(q[0], q[1], q[2], nn[0], nn[1], nn[2], uu, vv);
  for (let s = 0; s < n; s++) {
    const a = f.at(s);
    const c = f.at(s + 1);
    const m = (a + c) / 2;
    const nn = turn(dir * slope * k, Math.cos(m) * k, Math.sin(m) * k);
    const side = 2 * Math.max(r0, r1) * Math.tan(Math.PI / n);
    const v0 = vert(put(t0, r0 * f.out * Math.cos(a), r0 * f.out * Math.sin(a)), nn, 0, (s * side) / panel);
    const v1 = vert(put(t1, r1 * f.out * Math.cos(a), r1 * f.out * Math.sin(a)), nn, len / panel, (s * side) / panel);
    const v2 = vert(put(t0, r0 * f.out * Math.cos(c), r0 * f.out * Math.sin(c)), nn, 0, ((s + 1) * side) / panel);
    const v3 = vert(put(t1, r1 * f.out * Math.cos(c), r1 * f.out * Math.sin(c)), nn, len / panel, ((s + 1) * side) / panel);
    dir > 0 ? b.i.push(v0, v2, v1, v1, v2, v3) : b.i.push(v0, v1, v2, v1, v3, v2);
  }
  for (const [t, r, sgn] of [[t0, r0, -dir], [t1, r1, dir]] as const) {
    if (r <= 0) continue;
    const nn = turn(sgn, 0, 0);
    const centre = vert(put(t, 0, 0), nn, 0, 0);
    const ring: number[] = [];
    for (let s = 0; s <= n; s++) {
      const a = f.at(s);
      ring.push(vert(put(t, r * f.out * Math.cos(a), r * f.out * Math.sin(a)), nn, (r * Math.cos(a)) / panel, (r * Math.sin(a)) / panel));
    }
    for (let s = 0; s < n; s++) sgn > 0 ? b.i.push(centre, ring[s]!, ring[s + 1]!) : b.i.push(centre, ring[s + 1]!, ring[s]!);
  }
}

/** A hollow body's inside wall, as a share of its outside's width. */
const INSIDE = 0.985;

/** A body between two outlines (Piece.prism), each wall flat with its own normal, closed at both ends unless it is hollow. */
function prismBody(b: Builder, p: Piece, o: NonNullable<Piece["prism"]>, panel: number): void {
  const n = o.foot.length;
  const at = (x: number, q: readonly number[]): [number, number, number] => [x, p.y + q[0]!, p.z + q[1]!];
  // Walls that meet at less than this turn are one curve, so light runs over the corner; heaped soil has no true corner.
  const crease = Math.cos(((p.tone === "soil" ? 80 : 26) * Math.PI) / 180);
  const walls = o.foot.map((_, i) => {
    const [a, c] = [at(p.x0, o.foot[i]!), at(p.x0, o.foot[(i + 1) % n]!)];
    const [d, e] = [at(p.x1, o.head[i]!), at(p.x1, o.head[(i + 1) % n]!)];
    // Along the wall and up it; anticlockwise corners put along x up to the outside.
    const along = [0, c[1] + e[1] - a[1] - d[1], c[2] + e[2] - a[2] - d[2]];
    const up = [d[0] - a[0], (d[1] + e[1] - a[1] - c[1]) / 2, (d[2] + e[2] - a[2] - c[2]) / 2];
    const m = [along[1]! * up[2]! - along[2]! * up[1]!, along[2]! * up[0]! - along[0]! * up[2]!, along[0]! * up[1]! - along[1]! * up[0]!];
    const l = Math.hypot(m[0]!, m[1]!, m[2]!) || 1;
    return m.map((v) => v / l);
  });
  /** The way out at the corner between two walls, for the first of them. */
  const between = (m: readonly number[], w: readonly number[]) => {
    if (m[0]! * w[0]! + m[1]! * w[1]! + m[2]! * w[2]! < crease) return m;
    const s = m.map((v, k) => v + w[k]!);
    const l = Math.hypot(s[0]!, s[1]!, s[2]!) || 1;
    return s.map((v) => v / l);
  };
  let run = 0;
  for (let i = 0; i < n; i++) {
    const [a, c] = [at(p.x0, o.foot[i]!), at(p.x0, o.foot[(i + 1) % n]!)];
    const [d, e] = [at(p.x1, o.head[i]!), at(p.x1, o.head[(i + 1) % n]!)];
    const [m0, m1] = [between(walls[i]!, walls[(i + n - 1) % n]!), between(walls[i]!, walls[(i + 1) % n]!)];
    const wide = Math.hypot(c[1] - a[1], c[2] - a[2]);
    const k = (i + 1) % n;
    const vert = (q: [number, number, number], m: readonly number[], u: number, v: number) => b.vert(q[0], q[1], q[2], m[0]!, m[1]!, m[2]!, u / panel, v / panel);
    // A flat wall is laid out as it lies, or one that tapers has its two halves drawn out differently and a brushed metal
    // shines on one alone. Walls that are one curve, or facets of a skin that is, run on from each other.
    const w = walls[i]!;
    const side = Math.hypot(w[1]!, w[2]!);
    const round = !!o.skin || side < 1e-6 || m0 !== w || m1 !== w;
    type Lie = [number, number];
    const lie = (q: [number, number, number]): Lie => {
      const [y, z] = [q[1] - a[1], q[2] - a[2]];
      const out = (y * w[1]! + z * w[2]!) / side;
      return [(q[0] - a[0]) * side - out * w[0]!, run + (z * w[1]! - y * w[2]!) / side];
    };
    const [ua, uc, ue, ud]: [Lie, Lie, Lie, Lie] = round ? [[0, run], [0, run + wide], [p.x1 - p.x0, run + wide], [p.x1 - p.x0, run]] : [lie(a), lie(c), lie(e), lie(d)];
    const v = [vert(a, o.skin?.foot.from[i] ?? m0, ...ua), vert(c, o.skin?.foot.to[k] ?? m1, ...uc), vert(e, o.skin?.head.to[k] ?? m1, ...ue), vert(d, o.skin?.head.from[i] ?? m0, ...ud)];
    b.i.push(v[0]!, v[1]!, v[2]!, v[0]!, v[2]!, v[3]!);
    if (p.hollow) {
      const within = (q: [number, number, number]): [number, number, number] => [q[0], p.y + (q[1] - p.y) * INSIDE, p.z + (q[2] - p.z) * INSIDE];
      const back = (m: readonly number[]) => m.map((x) => -x);
      const w = [vert(within(a), back(m0), 0, run), vert(within(c), back(m1), 0, run + wide), vert(within(e), back(m1), p.x1 - p.x0, run + wide), vert(within(d), back(m0), p.x1 - p.x0, run)];
      b.i.push(w[0]!, w[2]!, w[1]!, w[0]!, w[3]!, w[2]!);
    }
    run += wide;
  }
  if (p.hollow) return;
  for (const [x, ring, nx] of [[p.x0, o.foot, -1], [p.x1, o.head, 1]] as const) {
    const ends = p.band ?? o.skin;
    if (ends && !(nx < 0 ? ends.lid0 : ends.lid1)) continue;
    const v = ring.map((q) => b.vert(x, p.y + q[0], p.z + q[1], nx, 0, 0, q[0] / panel, q[1] / panel));
    for (let i = 1; i < n - 1; i++) nx > 0 ? b.i.push(v[0]!, v[i]!, v[i + 1]!) : b.i.push(v[0]!, v[i + 1]!, v[i]!);
  }
}

/** Points round a rock for each side a round body gets. */
const ROCK_FINE = 7;
function rockBody(b: Builder, p: Piece, rock: RockShape, segments: number, panel: number): void {
  const m = rockMesh(rock, ROCK_FINE * segments);
  const [mid, k] = [(p.x0 + p.x1) / 2, (p.x1 - p.x0) / rockLength(rock)];
  for (let i = 0; i < m.positions.length / 3; i++) b.i.push(b.vert(mid + k * m.positions[3 * i]!, p.y + m.positions[3 * i + 1]!, p.z + m.positions[3 * i + 2]!, m.normals[3 * i]!, m.normals[3 * i + 1]!, m.normals[3 * i + 2]!, m.uvs[2 * i]! / panel, m.uvs[2 * i + 1]! / panel));
}

/** A rod thinner than this is never seen to be round, m. */
const THIN_M = 0.09;
/** Rings from the middle of a dish to its rim, and how thick its shell is for each metre of its radius. */
const BOWL = { rings: 5, thick: 0.02 } as const;
/** A round body about any line (Piece.aimed): a closed frustum, or a dish with an inside, a back and a rim. */
function aimedBody(b: Builder, p: Piece, a: NonNullable<Piece["aimed"]>, segments: number, panel: number): void {
  const d = a.dir;
  // Two ways across it, so that (d, u, v) turns as (x, y, z) does.
  const k = Math.hypot(d[0], d[1]);
  const u: [number, number, number] = k > 1e-6 ? [-d[1] / k, d[0] / k, 0] : [0, 1, 0];
  const v = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
  const mid = [(p.x0 + p.x1) / 2, p.y, p.z];
  const turn = (t: number, c: number, s: number) => [0, 1, 2].map((i) => t * d[i]! + c * u[i]! + s * v[i]!) as [number, number, number];
  /** A surface of revolution: [along, radius, slope of its way out along the line], `out` 1 or -1 for which side is seen. */
  const lathe = (ring: readonly (readonly [number, number, number])[], out: 1 | -1) => {
    const base = b.p.length / 3;
    for (const [t, r, lean] of ring)
      for (let s = 0; s <= segments; s++) {
        const w = (2 * Math.PI * s) / segments;
        const [c, n] = [Math.cos(w), Math.sin(w)];
        const q = turn(t, r * c, r * n);
        const l = Math.hypot(1, lean) || 1;
        const m = Number.isFinite(lean) ? turn((out * lean) / l, (out * c) / l, (out * n) / l) : turn(out * Math.sign(lean), 0, 0);
        b.vert(q[0] + mid[0]!, q[1] + mid[1]!, q[2] + mid[2]!, m[0], m[1], m[2], t / panel, (w * r) / panel);
      }
    for (let i = 0; i + 1 < ring.length; i++)
      for (let s = 0; s < segments; s++) {
        const [e, f] = [base + i * (segments + 1) + s, base + (i + 1) * (segments + 1) + s];
        out > 0 ? b.i.push(e, e + 1, f, f, e + 1, f + 1) : b.i.push(e, f, e + 1, f, f + 1, e + 1);
      }
  };
  if (!a.bowl) {
    const slope = (a.r0 - a.r1) / Math.max(a.to - a.from, 1e-9);
    lathe([[a.from, a.r0, slope], [a.to, a.r1, slope]], 1);
    lathe([[a.from, 0, -Infinity], [a.from, a.r0, -Infinity]], 1);
    return lathe([[a.to, a.r1, Infinity], [a.to, 0, Infinity]], 1);
  }
  const deep = a.to - a.from;
  const thick = BOWL.thick * a.r1;
  // A parabola: its slope grows evenly from none at its floor.
  const shell = Array.from({ length: BOWL.rings + 1 }, (_, i) => {
    const r = (a.r1 * i) / BOWL.rings;
    return [a.from + deep * (r / a.r1) ** 2, r, -(a.r1 ** 2) / (2 * deep * Math.max(r, 1e-6))] as const;
  });
  lathe(shell, -1);
  lathe(shell.map(([t, r, lean]) => [t - thick, r, lean] as const), 1);
  lathe([[a.to - thick, a.r1, 0], [a.to, a.r1, 0]], 1);
}

/** How far a big round wall drawn in flats may stray from its curve, m, and the most flats that buys. */
const ROUND = { off_m: 0.03, most: 72 } as const;
/** Sides for a round body: what the drawing asks for, and more for one so wide that its flats would show from beside it.
 * A coarse drawing (a small picture) stays coarse. */
export function sidesFor(asked: number, r_m: number): number {
  return asked < 24 || r_m <= 0 ? asked : Math.max(asked, Math.min(ROUND.most, Math.ceil(Math.PI / Math.sqrt((2 * ROUND.off_m) / r_m))));
}

/** A frustum about a line parallel to x through (y, z), radius r0 at x0 and r1 at x1, with flat ends. */
function body(b: Builder, p: Piece, all: number, panel: number): void {
  const round = p.band && p.band.round < 24 ? Math.min(all, p.band.round) : p.band ? Math.min(Math.max(all, 24), p.band.round) : all;
  const segments = p.rock ? round : sidesFor(all < 24 ? Math.min(all, round) : round, Math.max(p.r0, p.r1));
  if (p.rock) return rockBody(b, p, p.rock, segments, panel);
  if (p.prism) return prismBody(b, p, p.prism, panel);
  if (p.aimed) return aimedBody(b, p, p.aimed, Math.max(p.aimed.r0, p.aimed.r1) < THIN_M ? 5 : all < 24 ? all : sidesFor(p.aimed.bowl ? 40 : 16, Math.max(p.aimed.r0, p.aimed.r1)), panel);
  if (p.axis) return acrossBody(b, p, segments, panel);
  if (p.sides && p.sides >= 3) return flatSides(b, p.sides, p.x0, p.x1, p.r0, p.r1, 1, (t, u, w) => [t, p.y + u, p.z + w], (t, u, w) => [t, u, w], panel);
  const len = p.x1 - p.x0;
  // The side's normal tilts by the slope of the frustum.
  const slope = (p.r0 - p.r1) / Math.max(len, 1e-9);
  const [s0, s1] = p.band ? [p.band.slope0, p.band.slope1] : [slope, slope];
  const [k0, k1] = [1 / Math.sqrt(1 + s0 * s0), 1 / Math.sqrt(1 + s1 * s1)];
  const base = b.p.length / 3;
  const rMax = Math.max(p.r0, p.r1);
  for (let s = 0; s <= segments; s++) {
    const a = (2 * Math.PI * s) / segments;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const around = (a * rMax) / panel;
    b.vert(p.x0, p.y + p.r0 * c, p.z + p.r0 * sn, s0 * k0, c * k0, sn * k0, 0, around);
    b.vert(p.x1, p.y + p.r1 * c, p.z + p.r1 * sn, s1 * k1, c * k1, sn * k1, len / panel, around);
  }
  for (let s = 0; s < segments; s++) {
    const a = base + 2 * s;
    b.i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  // End caps (a radius of zero needs none).
  for (const [x, r, nx] of [[p.x0, p.r0, -1], [p.x1, p.r1, 1]] as const) {
    if (r <= 0 || (p.band && !(nx < 0 ? p.band.lid0 : p.band.lid1))) continue;
    const centre = b.vert(x, p.y, p.z, nx, 0, 0, 0, 0);
    const ring = b.p.length / 3;
    for (let s = 0; s <= segments; s++) {
      const a = (2 * Math.PI * s) / segments;
      b.vert(x, p.y + r * Math.cos(a), p.z + r * Math.sin(a), nx, 0, 0, (r * Math.cos(a)) / panel, (r * Math.sin(a)) / panel);
    }
    for (let s = 0; s < segments; s++) nx > 0 ? b.i.push(centre, ring + s, ring + s + 1) : b.i.push(centre, ring + s + 1, ring + s);
  }
}

/** A flat panel in the x-y plane, root from x0 to x1 at y, reaching `span` out with its tip swept back, `t` thick. */
function panelPiece(b: Builder, p: Piece, t: number, panel: number): void {
  if (p.axis && p.a0 !== undefined && p.a1 !== undefined) return acrossPanel(b, p, t, panel);
  if (p.flat) return flatPanel(b, p, t, panel);
  const s = p.span ?? 0;
  const sw = p.sweep ?? 0;
  const corners: [number, number][] = [[p.x0, p.y], [p.x1, p.y], [p.x1 - sw, p.y + s], [p.x0 - sw, p.y + s]];
  // A turned panel (CM7): offsets from its root line along the span and the face, turned by its roll.
  const a = ((p.roll_deg ?? 0) * Math.PI) / 180;
  const [ca, sa] = p.roll_deg ? [Math.cos(a), Math.sin(a)] : [1, 0];
  for (const face of [1, -1]) {
    const q = corners.map(([x, y]) => {
      if (!p.roll_deg) return b.vert(x, y, p.z + face * t, 0, 0, face, x / panel, y / panel);
      const u = y - p.y;
      const w = face * t;
      return b.vert(x, p.y + u * ca + w * sa, p.z - u * sa + w * ca, 0, face * sa, face * ca, x / panel, u / panel);
    });
    // Keep both faces wound outward whichever way the panel reaches.
    const flip = face * Math.sign(s || 1) < 0;
    flip ? b.i.push(q[0]!, q[2]!, q[1]!, q[0]!, q[3]!, q[2]!) : b.i.push(q[0]!, q[1]!, q[2]!, q[0]!, q[2]!, q[3]!);
  }
}

/** A panel lying flat across x (Piece.flat): its root line, `flat` long, runs across the span direction at (y, z),
 * reaching `span` along (cos roll, -sin roll) in (y, z), `t` thick along x. */
function flatPanel(b: Builder, p: Piece, t: number, panel: number): void {
  const xm = (p.x0 + p.x1) / 2;
  const s = p.span ?? 0;
  const half = (p.flat ?? 0) / 2;
  const a = ((p.roll_deg ?? 0) * Math.PI) / 180;
  const out = [Math.cos(a), -Math.sin(a)];
  const across = [Math.sin(a), Math.cos(a)];
  const at = (u: number, v: number): [number, number] => [p.y + u * across[0]! + v * out[0]!, p.z + u * across[1]! + v * out[1]!];
  const corners: [number, number][] = [[-half, 0], [half, 0], [half, s], [-half, s]];
  for (const face of [1, -1]) {
    const q = corners.map(([u, v]) => {
      const [y, z] = at(u, v);
      return b.vert(xm + face * t, y, z, face, 0, 0, u / panel, v / panel);
    });
    // (across, out, x) is left-handed, so the +x face winds the other way round.
    const flip = face * Math.sign(s || 1) > 0;
    flip ? b.i.push(q[0]!, q[2]!, q[1]!, q[0]!, q[3]!, q[2]!) : b.i.push(q[0]!, q[1]!, q[2]!, q[0]!, q[2]!, q[3]!);
  }
}

/** A panel face on to x (Piece.axis): root line from a0 to a1 along y or z, reaching `span` along the other, `t` thick
 * along x. */
function acrossPanel(b: Builder, p: Piece, t: number, panel: number): void {
  const xm = (p.x0 + p.x1) / 2;
  const s = p.span ?? 0;
  const root = p.axis === "y" ? p.z : p.y;
  // (along the root line, out along the reach) to (y, z).
  const at = (a: number, r: number): [number, number] => (p.axis === "y" ? [a, r] : [r, a]);
  const corners: [number, number][] = [[p.a0!, root], [p.a1!, root], [p.a1!, root + s], [p.a0!, root + s]];
  for (const face of [1, -1]) {
    const q = corners.map(([a, r]) => {
      const [y, z] = at(a, r);
      return b.vert(xm + face * t, y, z, face, 0, 0, a / panel, (r - root) / panel);
    });
    // Both faces wound outward whichever way it reaches and whichever axis carries it.
    const flip = face * Math.sign(s || 1) * Math.sign(p.a1! - p.a0! || 1) * (p.axis === "y" ? 1 : -1) < 0;
    flip ? b.i.push(q[0]!, q[2]!, q[1]!, q[0]!, q[3]!, q[2]!) : b.i.push(q[0]!, q[1]!, q[2]!, q[0]!, q[2]!, q[3]!);
  }
}

/** A frustum on the y or z axis (Piece.axis), from a0 (radius r0) to a1 (radius r1), with flat ends: the same
 * frustum as `body`, its coordinates turned so x, y, z become the axis and the two across it. */
function acrossBody(b: Builder, p: Piece, segments: number, panel: number): void {
  const a0 = p.a0 ?? 0;
  const a1 = p.a1 ?? 0;
  const xm = (p.x0 + p.x1) / 2;
  const dir = a1 >= a0 ? 1 : -1;
  const len = Math.abs(a1 - a0);
  const slope = (p.r0 - p.r1) / Math.max(len, 1e-9);
  const k = 1 / Math.sqrt(1 + slope * slope);
  // (t along the axis, u, w across it) to (x, y, z), kept right-handed.
  const put = (t: number, u: number, w: number): [number, number, number] => (p.axis === "y" ? [xm + w, t, p.z + u] : [xm + u, p.y + w, t]);
  const turn = (t: number, u: number, w: number): [number, number, number] => (p.axis === "y" ? [w, t, u] : [u, w, t]);
  const vert = (q: [number, number, number], n: [number, number, number], uu: number, vv: number) => b.vert(q[0], q[1], q[2], n[0], n[1], n[2], uu, vv);
  if (p.sides && p.sides >= 3) return flatSides(b, p.sides, a0, a1, p.r0, p.r1, dir, put, turn, panel);
  const base = b.p.length / 3;
  const rMax = Math.max(p.r0, p.r1);
  for (let s = 0; s <= segments; s++) {
    const a = (2 * Math.PI * s) / segments;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const around = (a * rMax) / panel;
    const n = turn(dir * slope * k, c * k, sn * k);
    vert(put(a0, p.r0 * c, p.r0 * sn), n, 0, around);
    vert(put(a1, p.r1 * c, p.r1 * sn), n, len / panel, around);
  }
  for (let s = 0; s < segments; s++) {
    const a = base + 2 * s;
    // Winding follows the direction along the axis, so the side faces out either way.
    dir > 0 ? b.i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) : b.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  for (const [t, r, sgn] of [[a0, p.r0, -dir], [a1, p.r1, dir]] as const) {
    if (r <= 0) continue;
    const centre = vert(put(t, 0, 0), turn(sgn, 0, 0), 0, 0);
    const ring: number[] = [];
    for (let s = 0; s <= segments; s++) {
      const a = (2 * Math.PI * s) / segments;
      ring.push(vert(put(t, r * Math.cos(a), r * Math.sin(a)), turn(sgn, 0, 0), (r * Math.cos(a)) / panel, (r * Math.sin(a)) / panel));
    }
    for (let s = 0; s < segments; s++) sgn > 0 ? b.i.push(centre, ring[s]!, ring[s + 1]!) : b.i.push(centre, ring[s + 1]!, ring[s]!);
  }
}

/** Build the model's buffers from a layout. `segments` round each body (a device tier sets it); `panel_m` is the
 * style's panel size. */
export function shipMesh(l: Pick<ShipLayout, "pieces">, o: { segments: number; panel_m: number }): ShipMesh {
  const builders = new Map<Surface, Builder>();
  const big = Math.max(...l.pieces.filter((p) => p.shape === "body").map((p) => Math.max(p.r0, p.r1)));
  const lo: [number, number, number] = [Infinity, Infinity, Infinity];
  const hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const hlo: [number, number, number] = [Infinity, Infinity, Infinity];
  const hhi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const flo: [number, number, number] = [Infinity, Infinity, Infinity];
  const fhi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const p of l.pieces) {
    const surface = SURFACE_OF[p.system];
    if (!surface) continue;
    const b = builders.get(surface) ?? (builders.set(surface, new Builder()), builders.get(surface)!);
    const start = b.p.length;
    if (p.shape === "body") body(b, p, o.segments, o.panel_m);
    else panelPiece(b, p, p.thick_m ?? Math.max(0.05, 0.01 * big), o.panel_m);
    for (let k = start; k < b.p.length; k += 3)
      for (let d = 0; d < 3; d++) {
        const v = b.p[k + d]!;
        (lo[d] = Math.min(lo[d]!, v)), (hi[d] = Math.max(hi[d]!, v));
        if (surface !== "radiators" && surface !== "spine") (hlo[d] = Math.min(hlo[d]!, v)), (hhi[d] = Math.max(hhi[d]!, v));
        if (surface !== "radiators" && surface !== "spine" && surface !== "drive") (flo[d] = Math.min(flo[d]!, v)), (fhi[d] = Math.max(fhi[d]!, v));
      }
  }
  const surfaces: Partial<Record<Surface, SurfaceBuffers>> = {};
  let triangles = 0;
  for (const [k, b] of builders) {
    surfaces[k] = b.done();
    triangles += b.i.length / 3;
  }
  return { surfaces, triangles, bounds: [lo, hi], hull_bounds: [hlo, hhi], front_bounds: [flo, fhi] };
}

/** A compound's model (CM7): its constructs' pieces as for one ship, plus each port as a thin ring tube on the
 * drive's metal, built from the same ring points the plans draw. */
export function compoundMesh(l: ShipLayout & { ports?: readonly PortMark[] }, o: { segments: number; panel_m: number }): ShipMesh {
  const m = shipMesh(l, o);
  if (!l.ports?.length) return m;
  const b = new Builder();
  const was = m.surfaces.drive;
  if (was) {
    b.p.push(...was.positions);
    b.n.push(...was.normals);
    b.uv.push(...was.uvs);
    b.i.push(...was.indices);
  }
  const before = b.i.length;
  const sides = 8;
  for (const port of l.ports) {
    const ring = ringPoints(port, Math.max(12, o.segments));
    const base = b.p.length / 3;
    const t = Math.max(port.thick_m, 1e-3) / 2;
    for (let k = 0; k <= ring.length; k++) {
      const c = ring[k % ring.length]!;
      // Out from the ring's centre, and its face's normal: the tube's cross-section lies in these two.
      const out = [c[0] - port.at[0], c[1] - port.at[1], c[2] - port.at[2]];
      const lo = Math.hypot(...out) || 1;
      const u = out.map((v) => v / lo);
      const w = port.normal;
      for (let s = 0; s <= sides; s++) {
        const a = (2 * Math.PI * s) / sides;
        const nx = Math.cos(a) * u[0]! + Math.sin(a) * w[0];
        const ny = Math.cos(a) * u[1]! + Math.sin(a) * w[1];
        const nz = Math.cos(a) * u[2]! + Math.sin(a) * w[2];
        b.vert(c[0] + t * nx, c[1] + t * ny, c[2] + t * nz, nx, ny, nz, (k * port.r_m) / o.panel_m, s / sides);
      }
    }
    for (let k = 0; k < ring.length; k++)
      for (let s = 0; s < sides; s++) {
        const a = base + k * (sides + 1) + s;
        const c = a + sides + 1;
        b.i.push(a, c, a + 1, a + 1, c, c + 1);
      }
  }
  m.surfaces.drive = b.done();
  return { ...m, triangles: m.triangles + (b.i.length - before) / 3 };
}

/** A skin's surface: a library material (materials/library.ts) and this style's colour, roughness and metal on it. */
export interface SurfaceLook {
  /** The library material it starts from (base-ships `built_materials`); plain paint when left out. */
  material?: string;
  albedo: [number, number, number];
  roughness: number;
  metalness: number;
}

/** base-ships style `skin`: per surface, a library material with a linear albedo, roughness and metalness, and the
 * panel look every surface carries (the library's panels at `panel_m`, shaded by `patchiness`, grime by `wear`). */
export interface SkinSpec {
  panel_m: number;
  /** How much panels differ in shade (0 to 1). */
  patchiness: number;
  /** Grime and scuffing (0 to 1). */
  wear: number;
  /** A style may leave out `shield`: it then takes the hull's look. */
  surfaces: Record<Exclude<Surface, "shield">, SurfaceLook> & { shield?: SurfaceLook };
}
