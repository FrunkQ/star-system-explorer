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
import { curveDrop } from "./surface-patch.ts";

/** A hollow as it lies at the site: the points of its line in the site's frame with its floor's height at each, m. */
export interface DugHollow {
  id: string;
  points: readonly { x: number; y: number; floor_m: number }[];
  half_m: number;
  high_m: number;
  /** Open to the sky: a shaft. */
  open: boolean;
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

/** A round room under the ground: a flat floor and the passage's own arch turned about its middle. */
function chamber(h: DugHollow, g: CaveGround): GroundSolid {
  const { x, y, floor_m } = h.points[0]!;
  const r = h.half_m;
  // Sides about 3 m long, no fewer than 20 and no more than 72.
  const N = Math.max(20, Math.min(72, Math.ceil((2 * Math.PI * r) / 3)));
  const rock = g.rockAt(x, y);
  const [pos, alb, cav, side, gnd, pin, idx]: [number[], number[], number[], number[], number[], number[], number[]] = [[], [], [], [], [], [], []];
  const vert = (px: number, py: number, z: number, out: readonly [number, number]) => {
    const ground = g.groundZ(px, py);
    pos.push(px, py, z - curveDrop(Math.hypot(px, py), g.radius_m));
    alb.push(...rock);
    cav.push(Math.hypot(px - x, py - y), r, 0, DARKEST);
    side.push(out[0], out[1], 2);
    gnd.push(ground);
    pin.push(follow(z, ground, floor_m));
    return pos.length / 3 - 1;
  };
  const turn = Array.from({ length: N }, (_, i) => [Math.cos((2 * Math.PI * i) / N), Math.sin((2 * Math.PI * i) / N)] as const);
  const ring = (c: number, u: number) => turn.map((t) => vert(x + t[0] * r * c, y + t[1] * r * c, floor_m + u * h.high_m, t));
  // The floor in rings, so light that comes in at one side falls off across it.
  const FLOOR = 4;
  const rows = [...Array.from({ length: FLOOR - 1 }, (_, i) => ring((i + 1) / FLOOR, 0)), ...DOME.slice(0, -1).map(([c, u]) => ring(c, u))];
  const [low, crown] = [vert(x, y, floor_m, [1, 0]), vert(x, y, floor_m + h.high_m, [1, 0])];
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    idx.push(low, rows[0]![i]!, rows[0]![j]!);
    // Going out over the floor, up the wall and in over the roof, the faces keep one winding: toward the middle.
    for (let k = 0; k + 1 < rows.length; k++) idx.push(rows[k]![i]!, rows[k + 1]![i]!, rows[k + 1]![j]!, rows[k]![i]!, rows[k + 1]![j]!, rows[k]![j]!);
    const last = rows[rows.length - 1]!;
    idx.push(last[i]!, crown, last[j]!);
  }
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
    hollows: () => (voids ??= [hollowOf([{ ring: turn.map((_, i) => at(i, DOME[0]!)) }, ...turn.flatMap((_, i) => DOME.slice(1).map((b, k) => ({ ring: [at(i, DOME[k]!), at(i + 1, DOME[k]!), at(i + 1, b), at(i, b)] })))])]),
    mesh: { key: `solid:${h.id}`, positions, albedo: new Float32Array(alb), chart: new Float32Array(alb.length).fill(0.35), kernel_z: Float32Array.from({ length: pos.length / 3 }, (_, i) => pos[i * 3 + 2]!), cave: new Float32Array(cav), caveSide: new Float32Array(side), indices: new Uint32Array(idx), layer: 0, ground: new Float32Array(gnd), pin: new Float32Array(pin) },
  });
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
  return finished({ ...s, line: [{ x, y, floor_m, half_m: r, high_m: Math.max(1, top - floor_m) }], pieces: disc(x, y, r, floor_m, Math.max(1, top - floor_m), true) });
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
  if (h.points.length > 1) return tunnel(h, g);
  const over = g.groundZ(p.x, p.y) - p.floor_m;
  if (!(over > 0)) return null;
  return h.open || over - h.high_m < Math.max(0.3, 0.1 * h.high_m) ? shaft(h, g) : chamber(h, g);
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
