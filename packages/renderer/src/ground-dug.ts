// Hollows people dig under the ground: tunnels, chambers and shafts, and with them wider caves, caves joined to one
// another and caves opened to the sky. The record keeps each as a groundwork with `under` (its line, width, floor and
// height); the natural caves are never changed. Each is drawn as a solid like a cave's own passages (ground-solids.ts)
// and then joined to every hollow it meets (ground-hollows.ts).
//
// What is ours and not measured: the light that comes through from one hollow into another falls off with the straight
// distance from where they meet (fudge register DG2-light-between-hollows).
import type { GroundShape } from "../../ui-contract/src/index.ts";
import { boxesMeet, boxOf, carved, welded, hollowOf, type Hollow, type HollowMesh, type P3 } from "./ground-hollows.ts";
import { DARKEST, finished, follow, openingView, passageSolid, type GroundSolid, type LooseAt, type PassageRec, type Piece, type Roughness } from "./ground-solids.ts";
import type { WallBeds } from "./ground-record.ts";
import { placeHash, seedOf } from "./place-noise.ts";
import { curveDrop } from "./surface-patch.ts";

/** A hollow as it lies at the site: the points of its line in the site's frame with its floor's height at each, m. */
export interface DugHollow {
  id: string;
  points: readonly { x: number; y: number; floor_m: number }[];
  half_m: number;
  high_m: number;
  /** Open to the sky: a shaft. */
  open: boolean;
  /** The rock layers its walls show (a natural cave's); absent: the ground's rock, all one. */
  beds?: WallBeds;
  /** Where others open into it: a wall keeps its true line there, so the two meet edge to edge. */
  doors?: readonly Door[];
}

/** A way between two hollows: about a point, within `r` of it, from `z0` up to `z1`. */
export interface Door {
  x: number;
  y: number;
  r: number;
  z0: number;
  z1: number;
}

/** The ground the caves are cut in (see `caveSolids`). */
export interface CaveGround {
  groundZ: (x: number, y: number) => number;
  rockAt: (x: number, y: number) => [number, number, number];
  radius_m: number;
  loose?: LooseAt;
  rough?: Roughness;
}

/** The hollows among a world's groundworks that lie within `reach_m` of the site; `local` turns degrees into the site's frame. */
export function hollowsAmong(shapes: readonly { id: string; shape: GroundShape }[], local: (lat: number, lon: number) => readonly [number, number], reach_m: number): DugHollow[] {
  return shapes.flatMap(({ id, shape: s }) => {
    if (!s.under || !("to_m" in s.change)) return [];
    const to = s.change.to_m;
    const points = s.line.map(([la, lo], i) => {
      const [x, y] = local(la, lo);
      return { x, y, floor_m: to[i] ?? to[0]! };
    });
    if (!points.some((p) => Math.hypot(p.x, p.y) < reach_m)) return [];
    return [{ id, points, half_m: s.half_width_m, high_m: s.under.high_m, open: !!s.under.open }];
  });
}

/** The rock taken out of a hollow, m³: its cross-section along its line, or a room's or a shaft's own shape. */
export function hollowVolume(h: DugHollow, groundZ: (x: number, y: number) => number): number {
  // The arch's area as a share of width × height, and the same arch turned round as a share of its cylinder.
  const area = DOME.slice(1).reduce((a, [c, z], i) => a + ((DOME[i]![0] + c) / 2) * (z - DOME[i]![1]), 0);
  const turned = DOME.slice(1).reduce((a, [c, z], i) => a + ((DOME[i]![0] ** 2 + DOME[i]![0] * c + c * c) / 3) * (z - DOME[i]![1]), 0);
  const p = h.points[0]!;
  if (h.points.length === 1) return Math.PI * h.half_m ** 2 * (h.open ? Math.max(0, groundZ(p.x, p.y) - p.floor_m) : turned * h.high_m);
  let v = 0;
  h.points.slice(1).forEach((b, i) => {
    const a = h.points[i]!;
    v += Math.hypot(b.x - a.x, b.y - a.y, b.floor_m - a.floor_m) * area * 2 * h.half_m * h.high_m;
  });
  return v;
}

/** One side of a passage's arch, foot to crown: (out from the middle, up) as shares of the half-width and the height. */
const DOME: readonly (readonly [number, number])[] = [
  [1, 0],
  [1, 0.6],
  [0.7, 0.92],
  [0, 1],
];
/** A room's height at a share of its half-width out from the middle, as a share of its height. */
export function domeAt(c: number): number {
  const k = Math.max(1, DOME.findIndex(([w]) => w <= c));
  const [[c0, z0], [c1, z1]] = [DOME[k - 1]!, DOME[k]!];
  return c0 === c1 ? z1 : z0 + ((z1 - z0) * (c0 - c)) / (c0 - c1);
}
/** The daylight in a cave hundreds of metres down: none, and less than the longest exposure would show as a blue wall. */
const LIGHTLESS = 1e-10;
/** How far down a natural shaft the sun can reach, in half-widths. */
const SUN_DOWN = 5;
/** A pit's own shape: straight walls nearly to the top, and a roof closed over it. */
const PIT: readonly (readonly [number, number])[] = [
  [1, 0],
  [1, 0.94],
  [0.6, 0.985],
  [0, 1],
];
/** A room this many times as high as its half-width is a pit. */
const PIT_TALL = 2;
/** How far a cave's wall bulges out of round, as a share of its half-width. */
const FLUTE = 0.14;
/** A shaft is drawn as a cut this long with two round ends, m. */
const SHAFT_LONG = 0.02;
/** Strips a round floor is cut into for the walk. */
const DISC = 12;

/** The floor of a round room for the walk: strips across it, each as wide as the circle is at its narrower end. */
function disc(x: number, y: number, r: number, floor: number, h: number, open: boolean): Piece[] {
  return Array.from({ length: DISC }, (_, i): Piece => {
    const [a, b] = [-1 + (2 * i) / DISC, -1 + (2 * (i + 1)) / DISC];
    const m = Math.max(Math.abs(a), Math.abs(b));
    // The end strips reach half way to the wall, so no floor is missing there.
    const half = r * Math.sqrt(1 - (m >= 1 ? (1 - 1 / DISC) ** 2 : m * m));
    return { ax: x + a * r, ay: y, bx: x + b * r, by: y, half, fa: floor, fb: floor, h, open };
  });
}

/** How much of its own unevenness a wall has at a place: none at a door, all of it a little way off. */
function free(h: DugHollow, x: number, y: number, z: number): number {
  let f = 1;
  for (const d of h.doors ?? []) {
    const off = Math.max(Math.hypot(x - d.x, y - d.y) - d.r, d.z0 - z, z - d.z1);
    f = Math.min(f, Math.max(0, off / Math.max(1, 0.8 * d.r)));
  }
  return f;
}

/** A round room under the ground: a flat floor and the passage's own arch turned about its middle, or a pit's straight walls. */
function chamber(h: DugHollow, g: CaveGround): GroundSolid {
  const { x, y, floor_m } = h.points[0]!;
  const r = h.half_m;
  const shape = h.beds && h.high_m > PIT_TALL * r ? PIT : DOME;
  // Sides about 3 m long, no fewer than 20 and no more than 72.
  const N = Math.max(20, Math.min(72, Math.ceil((2 * Math.PI * r) / 3)));
  const rock = g.rockAt(x, y);
  const [pos, alb, cav, side, gnd, pin, idx]: [number[], number[], number[], number[], number[], number[], number[]] = [[], [], [], [], [], [], []];
  const vert = (px: number, py: number, z: number, out: readonly [number, number], tint?: readonly [number, number, number]) => {
    const ground = g.groundZ(px, py);
    pos.push(px, py, z - curveDrop(Math.hypot(px, py), g.radius_m));
    alb.push(...(tint ? rock.map((v, k) => Math.min(1, v * tint[k]!)) : rock));
    cav.push(Math.hypot(px - x, py - y), r, 0, h.beds ? LIGHTLESS : DARKEST);
    side.push(out[0], out[1], 2);
    gnd.push(ground);
    pin.push(follow(z, ground, floor_m));
    return pos.length / 3 - 1;
  };
  const turn = Array.from({ length: N }, (_, i) => [Math.cos((2 * Math.PI * i) / N), Math.sin((2 * Math.PI * i) / N)] as const);
  // A natural wall is never quite round: it bulges out (never in, so what it is joined to always reaches it).
  const swell = turn.map((_, i) => {
    if (!h.beds) return 1;
    const at = (k: number, n: number) => placeHash(seedOf(h.id), ((k % n) + n) % n, n) / 2 ** 32;
    const wave = (n: number) => {
      const t = (i / N) * n;
      const [k, f] = [Math.floor(t), t - Math.floor(t)];
      const s = f * f * (3 - 2 * f);
      return at(k, n) * (1 - s) + at(k + 1, n) * s;
    };
    return 1 + (shape === PIT ? FLUTE : 2 * FLUTE) * (0.65 * wave(5) + 0.35 * wave(13));
  });
  const dark = h.beds?.tint(x, y, floor_m);
  /** A point of the wall, `out` of the way to its true line, standing back `back`, less so at a door. */
  const wall = (i: number, out: number, z: number, back: number, up = 0, tint?: readonly [number, number, number]) => {
    const t = turn[i]!;
    const f = free(h, x + t[0] * r * out, y + t[1] * r * out, z);
    const d = r * out * (1 + (swell[i]! - 1) * f) + back * f;
    return vert(x + t[0] * d, y + t[1] * d, z + up * f, t, tint);
  };
  const ring = (c: number, z: number) => turn.map((_, i) => wall(i, c, z, 0, 0, dark));
  // The floor in rings, so light that comes in at one side falls off across it.
  const FLOOR = 4;
  const rows = Array.from({ length: FLOOR - 1 }, (_, i) => ring((i + 1) / FLOOR, floor_m));
  /** How far out the wall stands at a share of its height. */
  const outAt = (u: number) => {
    const k = Math.max(1, shape.findIndex(([, z]) => z >= u));
    const [[c0, z0], [c1, z1]] = [shape[k - 1]!, shape[k]!];
    return c0 + ((c1 - c0) * (u - z0)) / (z1 - z0);
  };
  if (h.beds) {
    // Every bed has its own foot and head, so it keeps one colour and stands out or back as a whole; it slopes as the
    // rock's layers do, and runs out at the floor or the roof.
    const [lx, ly] = h.beds.lean;
    const tilt = Math.min(0.9 * h.high_m, Math.hypot(lx, ly) * r * (1 + 2 * FLUTE));
    const beds = h.beds.edges(x, y, floor_m - tilt, floor_m + h.high_m + tilt);
    const top = floor_m + h.high_m * shape[shape.length - 2]![1];
    const bed = (z0: number, b: { back: number; tint: readonly [number, number, number] }) =>
      turn.map((t, i) => {
        const z = Math.max(floor_m, Math.min(top, z0 - Math.max(-tilt, Math.min(tilt, r * (t[0] * lx + t[1] * ly)))));
        const out = outAt((z - floor_m) / h.high_m);
        return wall(i, out, z, b.back * Math.min(1, out * 1.2), 0, b.tint);
      });
    beds.forEach((b, i) => {
      const end = beds[i + 1]?.z ?? top + tilt;
      // A roof curves within a bed: a thick one is drawn in steps.
      const steps = shape === PIT ? 1 : Math.max(1, Math.ceil((end - b.z) / (0.12 * h.high_m)));
      for (let k = 0; k <= steps; k++) rows.push(bed(b.z + ((end - b.z) * k) / steps, b));
    });
    // The roof's flat crown in rings, a little uneven, in the colours of the beds it cuts.
    const rim = shape[shape.length - 2]!;
    for (const q of [1, 0.75, 0.5, 0.25]) {
      const z = floor_m + h.high_m * (1 - (1 - rim[1]) * q);
      rows.push(turn.map((t, i) => wall(i, rim[0] * q, z, 0, q < 1 ? 0.05 * r * (placeHash(seedOf(h.id), i >> 1, Math.round(q * 4)) / 2 ** 32) : 0, h.beds!.tint(x + t[0] * r * rim[0] * q, y + t[1] * r * rim[0] * q, z))));
    }
  } else rows.push(...shape.slice(0, -1).map(([c, u]) => ring(c, floor_m + u * h.high_m)));
  const crownTint = h.beds?.tint(x, y, floor_m + h.high_m);
  const [low, crown] = [vert(x, y, floor_m, [1, 0], dark), vert(x, y, floor_m + h.high_m, [1, 0], crownTint)];
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    idx.push(low, rows[0]![i]!, rows[0]![j]!);
    // Going out over the floor, up the wall and in over the roof, the faces keep one winding: toward the middle.
    for (let k = 0; k + 1 < rows.length; k++) idx.push(rows[k]![i]!, rows[k + 1]![i]!, rows[k + 1]![j]!, rows[k]![i]!, rows[k + 1]![j]!, rows[k]![j]!);
    const last = rows[rows.length - 1]!;
    idx.push(last[i]!, crown, last[j]!);
  }
  const whole = idx.length ? faced(pos, idx) : idx;
  let voids: Hollow[] | null = null;
  const at = (i: number, [c, u]: readonly [number, number]): P3 => [x + turn[i % N]![0] * r * c, y + turn[i % N]![1] * r * c, floor_m + u * h.high_m];
  const positions = new Float32Array(pos);
  return finished({
    id: h.id,
    kind: "chamber",
    dug: true,
    line: [{ x, y, floor_m, half_m: r, high_m: h.high_m }],
    holes: [],
    pieces: disc(x, y, r, floor_m, h.high_m, false),
    hollows: () => (voids ??= [hollowOf([{ ring: turn.map((_, i) => at(i, shape[0]!)) }, ...turn.flatMap((_, i) => shape.slice(1).map((b, k) => ({ ring: [at(i, shape[k]!), at(i + 1, shape[k]!), at(i + 1, b), at(i, b)] })))])]),
    mesh: { key: `solid:${h.id}`, positions, albedo: new Float32Array(alb), chart: new Float32Array(alb.length).fill(0.35), kernel_z: Float32Array.from({ length: pos.length / 3 }, (_, i) => pos[i * 3 + 2]!), cave: new Float32Array(cav), caveSide: new Float32Array(side), indices: new Uint32Array(whole), layer: 0, ground: new Float32Array(gnd), pin: new Float32Array(pin) },
  });
}

/** Only the triangles that have an area: beds that run out at a floor leave none. */
function faced(pos: readonly number[], idx: readonly number[]): number[] {
  const out: number[] = [];
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t]! * 3, idx[t + 1]! * 3, idx[t + 2]! * 3];
    const [u, v] = [[0, 1, 2].map((k) => pos[b + k]! - pos[a + k]!), [0, 1, 2].map((k) => pos[c + k]! - pos[a + k]!)];
    if (Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) > 1e-6) out.push(idx[t]!, idx[t + 1]!, idx[t + 2]!);
  }
  return out;
}

/** Steps along a natural passage, as a share of its half-width, and up its wall. */
const WAY = { step: 1.1, least_m: 1.5, up: [0, 0.12, 0.24, 0.36, 0.48, 0.6, 0.76, 0.92, 1] } as const;
/**
 * A natural passage: an uneven arch along its line, with a channel in its floor where its stream ran. Its ends are open:
 * each lies inside the room or passage it leads to.
 */
function wander(h: DugHollow, g: CaveGround): GroundSolid {
  const [w, high] = [h.half_m, h.high_m];
  const seed = seedOf(h.id);
  const P = h.points;
  const dirs = P.slice(1).map((b, i) => {
    const l = Math.hypot(b.x - P[i]!.x, b.y - P[i]!.y) || 1;
    return [(b.x - P[i]!.x) / l, (b.y - P[i]!.y) / l] as const;
  });
  // Across at each of the line's points: square to the line, or to the middle of a turn.
  const across = P.map((_, i) => {
    const [a, b] = [dirs[Math.max(0, i - 1)]!, dirs[Math.min(dirs.length - 1, i)]!];
    const [x, y] = [a[0] + b[0], a[1] + b[1]];
    const k = 2 / Math.max(0.5, x * x + y * y);
    return [-y * k, x * k] as const;
  });
  type Cut = { x: number; y: number; z: number; ax: number; ay: number };
  const cuts: Cut[] = [];
  P.slice(1).forEach((b, i) => {
    const a = P[i]!;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / Math.max(WAY.least_m, WAY.step * w)));
    for (let k = i ? 1 : 0; k <= n; k++) {
      const t = k / n;
      const m = (p: number, q: number) => p + t * (q - p);
      cuts.push({ x: m(a.x, b.x), y: m(a.y, b.y), z: m(a.floor_m, b.floor_m), ax: m(across[i]![0], across[i + 1]![0]), ay: m(across[i]![1], across[i + 1]![1]) });
    }
  });
  const arch = (u: number) => {
    const k = Math.max(1, DOME.findIndex(([, z]) => z >= u));
    const [[c0, z0], [c1, z1]] = [DOME[k - 1]!, DOME[k]!];
    return c0 + ((c1 - c0) * (u - z0)) / (z1 - z0);
  };
  // Round the section: floor from left to right, up the right wall, over the roof, down the left.
  const floor = [-0.55, -0.25, 0.25, 0.55];
  const round: [number, number][] = [...floor.map((s): [number, number] => [s, 0]), ...WAY.up.map((u): [number, number] => [arch(u), u]), ...[...WAY.up].reverse().slice(1).map((u): [number, number] => [-arch(u), u])];
  const M = round.length;
  const [pos, alb, cav, side, gnd, pin, idx]: [number[], number[], number[], number[], number[], number[], number[]] = [[], [], [], [], [], [], []];
  cuts.forEach((c, n) => {
    const rock = g.rockAt(c.x, c.y);
    round.forEach(([s, u], k) => {
      const q = placeHash(seed, n, k) / 2 ** 32;
      const near = placeHash(seed, n >> 1, k >> 1, 9) / 2 ** 32;
      // Always outward: what it is joined to must reach it.
      const f = free(h, c.x, c.y, c.z);
      const swell = u > 0 || Math.abs(s) >= 1 ? 1 + f * (0.16 * q + 0.22 * near) : 1;
      const z0 = u > 0 ? c.z + u * high * (1 + f * (0.08 * q + 0.12 * near * u)) : Math.abs(s) < 0.3 ? c.z - f * Math.min(0.35, 0.08 * w) * (0.6 + 0.4 * q) : c.z - f * 0.03 * q;
      const [x, y] = [c.x + c.ax * s * w * swell, c.y + c.ay * s * w * swell];
      const ground = g.groundZ(x, y);
      pos.push(x, y, z0 - curveDrop(Math.hypot(x, y), g.radius_m));
      const t = h.beds?.tint(x, y, z0);
      alb.push(...(t ? rock.map((v, i) => Math.min(1, v * t[i]!)) : rock));
      cav.push(0, w, 0, LIGHTLESS);
      side.push(c.ax * Math.sign(s), c.ay * Math.sign(s), 2);
      gnd.push(ground);
      pin.push(follow(z0, ground, c.z));
    });
  });
  for (let n = 0; n + 1 < cuts.length; n++)
    for (let k = 0; k < M; k++) {
      const [a, b] = [n * M + k, n * M + ((k + 1) % M)];
      idx.push(a, a + M, b, b, a + M, b + M);
    }
  const at = (i: number, s: number, u: number): P3 => [P[i]!.x + across[i]![0] * s * w, P[i]!.y + across[i]![1] * s * w, P[i]!.floor_m + u * high];
  const ring: [number, number][] = [...DOME.map(([c, u]): [number, number] => [c, u]), ...DOME.slice(0, -1).reverse().map(([c, u]): [number, number] => [-c, u])];
  let voids: Hollow[] | null = null;
  const positions = new Float32Array(pos);
  return finished({
    id: h.id,
    kind: "tunnel",
    dug: true,
    line: P.map((p) => ({ x: p.x, y: p.y, floor_m: p.floor_m, half_m: w, high_m: high })),
    holes: [],
    pieces: P.slice(1).map((b, i): Piece => ({ ax: P[i]!.x, ay: P[i]!.y, bx: b.x, by: b.y, half: w, fa: P[i]!.floor_m, fb: b.floor_m, h: high, open: false })),
    // The ends are seams: what lies beyond one is another part's to open.
    hollows: () =>
      (voids ??= P.slice(1).map((_, i) =>
        hollowOf([{ ring: ring.map(([s, u]) => at(i, s, u)), seam: i > 0 }, { ring: ring.map(([s, u]) => at(i + 1, s, u)), seam: i + 2 < P.length }, ...ring.map(([s, u], k) => {
          const [s1, u1] = ring[(k + 1) % ring.length]!;
          return { ring: [at(i, s, u), at(i, s1, u1), at(i + 1, s1, u1), at(i + 1, s, u)] };
        })]),
      )),
    mesh: { key: `solid:${h.id}`, positions, albedo: new Float32Array(alb), chart: new Float32Array(alb.length).fill(0.35), kernel_z: Float32Array.from({ length: pos.length / 3 }, (_, i) => pos[i * 3 + 2]!), cave: new Float32Array(cav), caveSide: new Float32Array(side), indices: new Uint32Array(idx), layer: 0, ground: new Float32Array(gnd), pin: new Float32Array(pin) },
  });
}

/** A passage's rock in the colours of the beds it runs through. */
function bedded(s: GroundSolid | null, h: DugHollow, g: CaveGround): GroundSolid | null {
  if (!s || !h.beds) return s;
  const { positions: p, albedo } = s.mesh;
  const own = albedo.slice();
  for (let i = 0; i < p.length; i += 3) {
    const t = h.beds.tint(p[i]!, p[i + 1]!, p[i + 2]! + curveDrop(Math.hypot(p[i]!, p[i + 1]!), g.radius_m));
    for (let k = 0; k < 3; k++) own[i + k] = Math.min(1, own[i + k]! * t[k]!);
  }
  return finished({ ...s, mesh: { ...s.mesh, albedo: own } });
}

/** How much of the sky is seen from the middle of a round shaft's cross-section, `d` metres down it (a disc's view factor). */
export function shaftSky(d: number, r: number): number {
  return (r * r) / (r * r + d * d);
}

/** A shaft: a round cut from the ground straight down to its floor, its loose top slumped back round it. */
function shaft(h: DugHollow, g: CaveGround): GroundSolid | null {
  const { x, y, floor_m } = h.points[0]!;
  const r = h.half_m;
  const top = g.groundZ(x, y);
  const node = (dx: number) => ({ x_m: x + dx, y_m: y, ground_m: g.groundZ(x + dx, y), floor_m });
  const rec: PassageRec = { id: h.id, kind: "shaft", nodes: [node(-SHAFT_LONG / 2), node(SHAFT_LONG / 2)], segments: [{ from: 0, to: 1, width_m: 2 * r, height_m: Math.max(0.5, Math.min(h.high_m, top - floor_m)), roofed: false }] };
  const s = passageSolid(rec, g.groundZ, g.rockAt, g.radius_m, g.loose, g.rough, true);
  if (!s) return null;
  const cave = s.mesh.cave;
  for (let i = 0; i < cave.length / 4; i++) {
    const z = s.mesh.positions[i * 3 + 2]! + curveDrop(Math.hypot(s.mesh.positions[i * 3]!, s.mesh.positions[i * 3 + 1]!), g.radius_m);
    cave[i * 4 + 3] = shaftSky(Math.max(0, top - z), r);
  }
  const out = finished({ ...s, line: [{ x, y, floor_m, half_m: r, high_m: Math.max(1, top - floor_m) }], pieces: disc(x, y, r, floor_m, Math.max(1, top - floor_m), true) });
  // Far down a natural shaft the sun never comes: only one almost overhead would reach there, and the shadow picture,
  // drawn from above for a hill's shade, let a low one through.
  const under = h.beds && out.open?.under;
  if (under) for (let i = 0; i < under.length / 2; i++) if (top - out.open!.positions[i * 3 + 2]! > SUN_DOWN * r) under[i * 2] = 0;
  return out;
}

/** A tunnel: a passage along a line, open where its roof is too thin to stand (a ramp down from the ground). */
function tunnel(h: DugHollow, g: CaveGround): GroundSolid | null {
  const nodes = h.points.map((p) => ({ x_m: p.x, y_m: p.y, ground_m: g.groundZ(p.x, p.y), floor_m: p.floor_m }));
  const segments = h.points.slice(1).map((_, i) => ({ from: i, to: i + 1, width_m: 2 * h.half_m, height_m: h.high_m, roofed: true }));
  return passageSolid({ id: h.id, kind: "tunnel", nodes, segments }, g.groundZ, g.rockAt, g.radius_m, g.loose, g.rough, true);
}

/** One dug hollow as a solid. A room whose roof would be too thin to stand is an open pit. */
export function dugSolid(h: DugHollow, g: CaveGround): GroundSolid | null {
  const p = h.points[0]!;
  if (h.points.length > 1) return h.beds ? wander(h, g) : tunnel(h, g);
  const over = g.groundZ(p.x, p.y) - p.floor_m;
  if (!(over > 0)) return null;
  return h.open || over - h.high_m < Math.max(0.3, 0.1 * h.high_m) ? bedded(shaft(h, g), h, g) : chamber(h, g);
}

/** Where two solids open into one another, at most this many places a pair. */
const DOORS = 8;

/**
 * The caves with everything dug under the ground joined to them: a natural passage that no dug hollow meets is handed
 * back untouched. Two hollows that meet lose the rock between them and share their light.
 */
export function withHollows(natural: readonly GroundSolid[], dug: readonly DugHollow[], g: CaveGround): GroundSolid[] {
  const made = dug.flatMap((h) => dugSolid(h, g) ?? []);
  if (!made.length) return [...natural];
  const all = [...natural, ...made];
  const boxes = all.map((s) => boxOf(s.mesh.positions, g.radius_m));
  const meshes: (HollowMesh & { key: string; layer: number })[] = all.map((s) => s.mesh);
  const cuts = all.map(() => [] as { hollow: Hollow; over: boolean }[]);
  const doors: { a: number; b: number; at: P3; half: number; high: number }[] = [];
  for (let b = natural.length; b < all.length; b++)
    for (let a = 0; a < b; a++) {
      if (!boxesMeet(boxes[a]!, boxes[b]!)) continue;
      const near = (k: number, box: Hollow["box"]) => (all[k]!.hollows?.() ?? []).filter((h) => boxesMeet(h.box, box));
      const [ha, hb] = [near(a, boxes[b]!), near(b, boxes[a]!)];
      const both = ha.flatMap((p) => hb.filter((q) => boxesMeet(p.box, q.box)).map((q) => [p.box, q.box] as const));
      if (!both.length) continue;
      cuts[a]!.push(...hb.map((hollow) => ({ hollow, over: true })));
      cuts[b]!.push(...ha.map((hollow) => ({ hollow, over: false })));
      const step = Math.max(1, Math.ceil(both.length / DOORS));
      for (let i = 0; i < both.length; i += step) {
        const [p, q] = both[i]!;
        const lo = [0, 1, 2].map((k) => Math.max(p[k]!, q[k]!));
        const hi = [3, 4, 5].map((k) => Math.min(p[k]!, q[k]!));
        doors.push({ a, b, at: [(lo[0]! + hi[0]!) / 2, (lo[1]! + hi[1]!) / 2, (lo[2]! + hi[2]!) / 2], half: Math.max(0.25, Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!) / 2), high: Math.max(0.5, hi[2]! - lo[2]!) });
      }
    }
  // Light goes through each opening from the brighter side to the darker, and on through the next one.
  const lit = new Set<number>();
  const shareAt = (k: number, at: P3) => {
    const [m, c] = [meshes[k]!.positions, meshes[k]!.cave];
    let [best, share] = [Infinity, DARKEST];
    for (let i = 0; i < m.length; i += 3) {
      const d = (m[i]! - at[0]) ** 2 + (m[i + 1]! - at[1]) ** 2 + (m[i + 2]! - at[2]) ** 2;
      if (d < best) ((best = d), (share = c[(i / 3) * 4 + 3]!));
    }
    return share;
  };
  for (let pass = 0; pass < Math.min(4, made.length + 1); pass++)
    for (const { a, b, at, half, high } of doors) {
      const [la, lb] = [shareAt(a, at), shareAt(b, at)];
      const [k, l] = la > lb ? [b, la] : [a, lb];
      if (Math.max(la, lb) < 1.2 * Math.max(DARKEST, Math.min(la, lb))) continue;
      if (!lit.has(k)) (lit.add(k), (meshes[k] = { ...meshes[k]!, cave: meshes[k]!.cave.slice() }));
      const { positions: p, cave, caveSide } = meshes[k]!;
      for (let i = 0; i < p.length / 3; i++) {
        if (caveSide[i * 3 + 2] !== 2) continue;
        // From the opening's edge.
        const d = Math.max(0, Math.hypot(p[i * 3]! - at[0], p[i * 3 + 1]! - at[1], p[i * 3 + 2]! - at[2]) - half);
        cave[i * 4 + 3] = Math.max(cave[i * 4 + 3]!, l * Math.min(1, 2 * openingView(d, half, high)));
      }
    }
  return all.map((s, k) => {
    const cut = cuts[k]!.length ? carved(meshes[k]!, cuts[k]!, g.radius_m) : null;
    if (!cut && !lit.has(k)) return s;
    return finished({ ...s, mesh: cut ? welded({ ...meshes[k]!, ...cut }) : meshes[k]! });
  });
}
