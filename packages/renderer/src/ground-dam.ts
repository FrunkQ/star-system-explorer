// DM1: a dam and its lake as the ground picture draws them. The record keeps a dam as a wall filled up to its top
// (ui-contract groundworks.ts `damShape`); the kernel says what lake it holds (`read_dams`). The wall is drawn here as
// concrete, not in the baked ground, whose nodes are too far apart for a wall a few metres thick. It is a mesh in the
// form everything built on the ground is drawn in (ground-built.ts), standing on the drawn ground, so it takes the same
// light, shadow and lamps.
import { groundColours, curveDrop } from "./surface-patch.ts";
import { keyedShare, type DamLake, type LiquidOptics } from "../../ui-contract/src/index.ts";
import type { BuiltLamp, BuiltModel, BuiltStand } from "./ground-built.ts";
import { SMOOTH_AT } from "./ground-built.ts";
import { riverFroth, type RiverMesh } from "./ground-rivers.ts";

type V3 = [number, number, number];
type P2 = readonly [number, number];

/** How the wall is made: authored for the picture (fudge register, "DM1-dam-wall"). */
const DAM = {
  /** The downstream face leans out this much for each metre down: a bowed wall leans on its valley's sides and is thin. */
  lean: 0.22,
  /** The wall runs on into the ground at each end, this far at least, and on until the drawn ground closes over it, m. */
  into_m: 10,
  into_most_m: 80,
  under_m: 3,
  parapet_m: 1.1,
  parapet_thick_m: 0.4,
  /** Concrete is poured in blocks about this long and lifts this high, each a little lighter or darker, m. */
  block_m: 12,
  lift_m: 3,
  tint: 0.09,
  /** Lamp posts along the way: how far apart, how high, how bright. */
  lamp_every_m: 30,
  lamp_m: 4.5,
  lamp_lm: 6000,
  /** Openings under the top at the middle, for a full lake to run out by: how many, how wide and tall, m. */
  bays: 5,
  bay_m: [7, 4.5] as const,
  /** Bare concrete, the walkway worn a little lighter, and the dark of an opening, linear. */
  concrete: [0.3, 0.29, 0.27] as V3,
  way: [0.36, 0.35, 0.33] as V3,
  dark: [0.03, 0.032, 0.034] as V3,
} as const;

/** How far past one end of its line the wall runs before the drawn ground stands over its top on both sides, m. */
function into(end: P2, before: P2, half_m: number, crest_m: number, ground: WallGround): number {
  const l = Math.hypot(end[0] - before[0], end[1] - before[1]) || 1;
  const t: P2 = [(end[0] - before[0]) / l, (end[1] - before[1]) / l];
  const under = (d: number) => [1, -1].every((s) => !(ground(end[0] + t[0] * d - s * half_m * t[1], end[1] + t[1] * d + s * half_m * t[0]) < crest_m + 1));
  for (let d: number = DAM.into_m; d < DAM.into_most_m; d += 2) if (under(d)) return d;
  return DAM.into_most_m;
}

/** The wall's line walked at even steps, run on into the ground at both ends: where, and which way is along. */
function walk(line: readonly P2[], step: number, [from, to]: readonly [number, number]): { p: P2; t: P2; s: number }[] {
  const n = line.length;
  const way = (a: P2, b: P2): P2 => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  const [t0, t1] = [way(line[0]!, line[1]!), way(line[n - 2]!, line[n - 1]!)];
  const pts: P2[] = [[line[0]![0] - t0[0] * from, line[0]![1] - t0[1] * from], ...line, [line[n - 1]![0] + t1[0] * to, line[n - 1]![1] + t1[1] * to]];
  const at = [0];
  for (let i = 1; i < pts.length; i++) at.push(at[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  const all = at[at.length - 1]!;
  const m = Math.max(2, Math.ceil(all / step));
  // The direction turns smoothly along a bowed wall: the mean of the pieces either side of a point.
  const turn = pts.map((_, i) => (i === 0 ? way(pts[0]!, pts[1]!) : i === pts.length - 1 ? way(pts[i - 1]!, pts[i]!) : way(pts[i - 1]!, pts[i + 1]!)));
  return Array.from({ length: m + 1 }, (_, k) => {
    const s = (all * k) / m;
    let i = 0;
    while (i < at.length - 2 && at[i + 1]! < s) i++;
    const f = (s - at[i]!) / Math.max(1e-9, at[i + 1]! - at[i]!);
    const [a, b] = [pts[i]!, pts[i + 1]!];
    const t: P2 = way([0, 0], [turn[i]![0] + f * (turn[i + 1]![0] - turn[i]![0]), turn[i]![1] + f * (turn[i + 1]![1] - turn[i]![1])]);
    return { p: [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])], t, s };
  });
}

/** What a wall asks of the ground: its height at a point of the site's frame, m. */
export type WallGround = (x: number, y: number) => number;

/**
 * A dam's wall: `line` in the site's frame (m east, north), its top at `crest_m`, `half_m` half the way along its top,
 * `lake` the side its lake lies on (+1: left of the line). Its own frame is up, east, north from its first point's top.
 * `gone` says where along it the wall has given way.
 */
export function damModel(id: string, line: readonly P2[], crest_m: number, half_m: number, lake: 1 | -1, ground: WallGround, gone: (x: number, y: number) => boolean = () => false): BuiltModel {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const o = line[0]!;
  const ends = [into(line[0]!, line[1]!, half_m, crest_m, ground), into(line[line.length - 1]!, line[line.length - 2]!, half_m, crest_m, ground)] as const;
  const st = walk(line, DAM.block_m / 2, ends);
  /** A point `out` m downstream of the line and `h` m over the top. */
  const at = (q: (typeof st)[number], out: number, h: number): V3 => [h, q.p[0] - o[0] + lake * q.t[1] * out, q.p[1] - o[1] - lake * q.t[0] * out];
  const quad = (a: V3, b: V3, c: V3, d: V3, tone: V3) => {
    const [u, v] = [[0, 1, 2].map((k) => c[k]! - a[k]!), [0, 1, 2].map((k) => d[k]! - b[k]!)] as [V3, V3];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n);
    if (!(l > 1e-9)) return;
    const base = pos.length / 3;
    for (const p of [a, b, c, d]) (pos.push(...p), nor.push(n[0]! / l, n[1]! / l, n[2]! / l), col.push(...tone));
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const tinted = (key: string): V3 => {
    const k = 1 + DAM.tint * (2 * keyedShare(`${id}/${key}`) - 1);
    return DAM.concrete.map((c) => c * k) as V3;
  };
  /** How far down a face reaches the ground at a station, m (`lean` m out for each metre down). */
  const down = (q: (typeof st)[number], side: 1 | -1, lean: number) => {
    for (let d = 0; ; d += 1) {
      const p = at(q, side * (half_m + lean * d), 0);
      const g = ground(o[0] + p[1], o[1] + p[2]);
      if (!Number.isFinite(g) || crest_m - d <= g || d > 5000) return d + DAM.under_m;
    }
  };
  const lost = st.map((q) => gone(q.p[0], q.p[1]));
  /** Whether the piece of wall after station `i` still stands. */
  const stands = (i: number) => !lost[i] && !lost[i + 1];
  const faces = [
    { side: 1 as const, lean: DAM.lean },
    { side: -1 as const, lean: 0 },
  ];
  // Faces wind so their normals look out of the wall: which way round depends on the side the lake is.
  const facing = (flip: boolean, a: V3, b: V3, c: V3, d: V3, tone: V3) => (flip ? quad(a, b, c, d, tone) : quad(d, c, b, a, tone));
  for (const { side, lean } of faces) {
    const deep = st.map((q) => down(q, side, lean));
    for (let i = 0; i + 1 < st.length; i++) {
      if (!stands(i)) continue;
      const [a, b] = [st[i]!, st[i + 1]!];
      const most = Math.max(deep[i]!, deep[i + 1]!);
      for (let lift = 0; lift * DAM.lift_m < most; lift++) {
        const y = (d: number, k: number) => Math.min(d, k * DAM.lift_m);
        const f = (q: (typeof st)[number], d: number) => at(q, side * (half_m + lean * d), -d);
        facing((side === 1) !== (lake === 1), f(a, y(deep[i]!, lift)), f(b, y(deep[i + 1]!, lift)), f(b, y(deep[i + 1]!, lift + 1)), f(a, y(deep[i]!, lift + 1)), tinted(`${side}/${Math.floor(i / 2)}/${lift}`));
      }
    }
  }
  // The way along the top between two parapets.
  const [w, t, h] = [half_m, DAM.parapet_thick_m, DAM.parapet_m];
  for (let i = 0; i + 1 < st.length; i++) {
    if (!stands(i)) continue;
    const [a, b] = [st[i]!, st[i + 1]!];
    const strip = (o0: number, h0: number, o1: number, h1: number, tone: V3) => facing(lake !== 1, at(a, o0, h0), at(b, o0, h0), at(b, o1, h1), at(a, o1, h1), tone);
    strip(-w + t, 0, w - t, 0, DAM.way);
    for (const s of [1, -1]) {
      const tone = tinted(`top/${s}/${Math.floor(i / 2)}`);
      const [inner, outer] = [s * (w - t), s * w];
      strip(Math.min(inner, outer), h, Math.max(inner, outer), h, tone);
      if (s === 1) (strip(inner, 0, inner, h, tone), strip(outer, h, outer, 0, tone));
      else (strip(outer, 0, outer, h, tone), strip(inner, h, inner, 0, tone));
    }
  }
  // The broken ends either side of a gap.
  for (let i = 1; i + 1 < st.length; i++) {
    if (stands(i - 1) === stands(i)) continue;
    const q = st[i]!;
    const [a, b] = [down(q, 1, DAM.lean), down(q, -1, 0)];
    facing(stands(i) !== (lake === 1), at(q, -half_m, 0), at(q, half_m, 0), at(q, half_m + DAM.lean * a, -a), at(q, -half_m, -b), DAM.way);
  }
  // The openings a full lake runs out by, dark, a hand's breadth proud of the downstream face at the middle.
  const length = st[st.length - 1]!.s - ends[0] - ends[1];
  const mid = ends[0] + length / 2;
  const [bw, bh] = DAM.bay_m;
  const near = (s: number) => {
    const i = Math.min(st.length - 2, Math.max(0, Math.floor((s / st[st.length - 1]!.s) * (st.length - 1))));
    const [a, b] = [st[i]!, st[i + 1]!];
    const f = (s - a.s) / (b.s - a.s);
    return { p: [a.p[0] + f * (b.p[0] - a.p[0]), a.p[1] + f * (b.p[1] - a.p[1])] as P2, t: a.t, s };
  };
  if (length > 3 * DAM.bays * bw && !lost.includes(true))
    for (let k = 0; k < DAM.bays; k++) {
      const c = mid + (k - (DAM.bays - 1) / 2) * bw * 1.6;
      const [a, b] = [near(c - bw / 2), near(c + bw / 2)];
      const f = (q: { p: P2; t: P2; s: number }, d: number) => at(q, half_m + DAM.lean * d + 0.15, -d);
      facing(lake !== 1, f(a, 2), f(b, 2), f(b, 2 + bh), f(a, 2 + bh), DAM.dark);
    }
  // Lamps on posts along the lake side of the way.
  const lamps: BuiltLamp[] = [];
  const posts = Math.max(1, Math.round(length / DAM.lamp_every_m));
  for (let k = 0; k <= posts; k++) {
    const q = near(ends[0] + (length * k) / posts);
    if (gone(q.p[0], q.p[1])) continue;
    const foot = -w + t / 2;
    const c = at(q, foot, DAM.lamp_m);
    for (const [dx, dy] of [[0.08, 0], [0, 0.08]] as const) {
      const [a, b] = [at(q, foot + dx, h), at(q, foot - dx, h)];
      const s = (p: V3, up: number, k2: number): V3 => [up, p[1] + k2 * q.t[0] * dy, p[2] + k2 * q.t[1] * dy];
      quad(s(a, h, 1), s(b, h, -1), s(b, DAM.lamp_m, -1), s(a, DAM.lamp_m, 1), DAM.dark);
    }
    lamps.push({ at: c, aim: [-1, 0, 0], flux_lm: DAM.lamp_lm, beam_deg: 140 });
  }
  const bounds: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let i = 0; i < pos.length; i++) ((bounds[0][i % 3] = Math.min(bounds[0][i % 3]!, pos[i]!)), (bounds[1][i % 3] = Math.max(bounds[1][i % 3]!, pos[i]!)));
  return { positions: Float32Array.from(pos), normals: Float32Array.from(nor), colours: Float32Array.from(col), uvs: new Float32Array((pos.length / 3) * 2).fill(SMOOTH_AT), indices: Uint32Array.from(idx), bounds, mesh: { surfaces: {}, bounds } as unknown as BuiltModel["mesh"], doors: [], lamps };
}

/** How a dam's own frame (up, east, north from its first point's top) stands in the site's. */
export function damStand(line: readonly P2[], crest_m: number, radius_m: number): BuiltStand {
  const [x, y] = line[0]!;
  return { origin: [x, y, crest_m - curveDrop(Math.hypot(x, y), radius_m)], axes: [[0, 0, 1], [1, 0, 0], [0, 1, 0]], foundation_m: 0 };
}

/** A lake's cells as they lie in the site's frame: `toSite` takes metres east and north of the lake's own middle there. */
export interface LakeHere {
  lake: DamLake;
  toSite: (east: number, north: number) => P2;
  /** Back from the site's frame to the lake's sheet. */
  toLake: (x: number, y: number) => P2;
}

const cellsOf = (l: DamLake) => {
  const rows = new Map<number, [number, number][]>();
  for (const [j, a, b] of l.rows) (rows.get(j) ?? (rows.set(j, []), rows.get(j)!)).push([a, b]);
  return rows;
};
const held = new WeakMap<DamLake, Map<number, [number, number][]>>();
const wet = (l: DamLake, j: number, i: number): boolean => {
  const rows = held.get(l) ?? (held.set(l, cellsOf(l)), held.get(l)!);
  return !!rows.get(j)?.some(([a, b]) => i >= a && i <= b);
};

/** The lake's surface at a point of the site's frame, or NaN off it: within a cell of the kernel's, where the ground there lies under it. */
export function lakeAt(h: LakeHere, x: number, y: number, ground: number): number {
  const l = h.lake;
  if (!(ground < l.level_m)) return Number.NaN;
  const [e, n] = h.toLake(x, y);
  const [i, j] = [Math.round(e / l.cell_m), Math.round(n / l.cell_m)];
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (wet(l, j + dj, i + di)) return l.level_m;
  return Number.NaN;
}

/** A corner of the lake's sheet, brought back to the wall's line where it falls just past it; null further past. */
function upToWall(p: P2, wall: readonly P2[], side: 1 | -1, cell_m: number): P2 | null {
  let best = Infinity;
  let q: P2 = p;
  let past = false;
  for (let i = 0; i + 1 < wall.length; i++) {
    const [a, b] = [wall[i]!, wall[i + 1]!];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    const c: P2 = [a[0] + t * dx, a[1] + t * dy];
    const d = Math.hypot(p[0] - c[0], p[1] - c[1]);
    if (d < best) ((best = d), (q = c), (past = (dx * (p[1] - a[1]) - dy * (p[0] - a[0])) * side < 0));
  }
  if (!past || best > 3 * cell_m) return p;
  return best <= 1.5 * cell_m ? q : null;
}

/**
 * The lake's surface to draw: one flat sheet over its cells and one cell beyond, so the drawn ground makes the shore,
 * and up to the wall's own line (`wall`, `side` the lake's side of it). `ground` gives the bed. Null: no water.
 */
export function lakeMesh(key: string, h: LakeHere, radius_m: number, ground: WallGround, wall: readonly P2[], side: 1 | -1, optics?: LiquidOptics): RiverMesh | null {
  const l = h.lake;
  const rows = cellsOf(l);
  const cells = new Set<string>();
  for (const [j, runs] of rows) for (const [a, b] of runs) for (let dj = -1; dj <= 1; dj++) for (let i = a - 1; i <= b + 1; i++) cells.add(`${j + dj},${i}`);
  const corner = new Map<string, number>();
  const [pos, alb, chart, kz, depth, idx]: number[][] = [[], [], [], [], [], []];
  const at = (j: number, i: number): number => {
    const k = `${j},${i}`;
    const had = corner.get(k);
    if (had !== undefined) return had;
    const spot = upToWall(h.toSite((i - 0.5) * l.cell_m, (j - 0.5) * l.cell_m), wall, side, l.cell_m);
    if (!spot) return (corner.set(k, -1), -1);
    const [x, y] = spot;
    const q = pos!.length / 3;
    pos!.push(x, y, l.level_m - curveDrop(Math.hypot(x, y), radius_m));
    const bed = ground(x, y);
    const deep = Math.max(0.1, l.level_m - (Number.isFinite(bed) ? bed : l.level_m - l.deepest_m));
    const c = groundColours({ z: l.level_m, cover: 1, material: 3, albedo: 0.1, depth: deep, ...(optics ? { liquid: optics } : {}) });
    alb!.push(...c.albedo);
    chart!.push(...c.chart);
    kz!.push(l.level_m);
    depth!.push(deep);
    corner.set(k, q);
    return q;
  };
  for (const c of cells) {
    const [j, i] = c.split(",").map(Number) as [number, number];
    const q = [at(j, i), at(j, i + 1), at(j + 1, i), at(j + 1, i + 1)] as const;
    if (q.some((v) => v < 0)) continue;
    idx!.push(q[0], q[1], q[2], q[1], q[3], q[2]);
  }
  if (!idx!.length) return null;
  const n = kz!.length;
  return {
    key,
    positions: Float32Array.from(pos!),
    albedo: Float32Array.from(alb!),
    chart: Float32Array.from(chart!),
    kernel_z: Float32Array.from(kz!),
    wet: new Float32Array(n).fill(1),
    depth: Float32Array.from(depth!),
    floor: new Float32Array(n).fill(0.1),
    flow: new Float32Array(3 * n),
    froth: new Float32Array(n),
    indices: Uint32Array.from(idx!),
    layer: 2,
  };
}

/** A flood where it crosses the valley, in the site's frame: its edges, its level, how fast it runs. */
export interface FloodCutHere {
  left: P2;
  right: P2;
  level_m: number;
  speed_m_s: number;
}
/** What leaves a dam: over the top of the wall that stands, or through where it stood. */
export interface FloodHere {
  cuts: readonly FloodCutHere[];
  wall: readonly P2[];
  half_m: number;
  side: 1 | -1;
  crest_m: number;
  /** The water's level at the wall, m, and whether the wall is gone. */
  from_m: number;
  broken: boolean;
}
/** Points across the flood, how far its sheet runs on under the ground at each side (a share of its width), and how
 * steep and how long the water's way down from a broken wall is drawn (its fall over this many times its height). */
const FLOOD = { across: 13, past: 0.08, step_m: 40, slope: 3, off_m: 0.25 } as const;

/**
 * A flood to draw: a sheet down the valley between its cuts' edges, a little past them so that the drawn ground makes
 * its shore, and the water coming down from the wall. The froth is the rivers' own rule (by how fast against how deep);
 * water falling down the wall's face is white. Null: no flood.
 */
export function floodMesh(key: string, f: FloodHere, radius_m: number, gravity_m_s2: number, ground: WallGround, optics?: LiquidOptics): RiverMesh | null {
  if (f.cuts.length < 2) return null;
  const [pos, alb, chart, kz, depth, flow, froth, idx]: number[][] = [[], [], [], [], [], [], [], []];
  const put = (p: P2, z: number, way: P2, speed: number, white?: number): number => {
    const bed = ground(p[0], p[1]);
    const deep = Math.max(0.1, Number.isFinite(bed) ? z - bed : 1);
    const c = groundColours({ z, cover: 1, material: 3, albedo: 0.1, depth: deep, ...(optics ? { liquid: optics } : {}) });
    pos!.push(p[0], p[1], z - curveDrop(Math.hypot(p[0], p[1]), radius_m));
    alb!.push(...c.albedo);
    chart!.push(...c.chart);
    kz!.push(z);
    depth!.push(deep);
    flow!.push(way[0], way[1], speed);
    froth!.push(white ?? riverFroth(speed, deep, gravity_m_s2));
    return kz!.length - 1;
  };
  /** Rows of points laid one after another down the flood, each from its left to its right, wound to face the sky. */
  const lay = (rows: number[][]) => {
    for (let r = 0; r + 1 < rows.length; r++)
      for (let k = 0; k + 1 < rows[r]!.length; k++) {
        const [a, b, c, d] = [rows[r]![k]!, rows[r]![k + 1]!, rows[r + 1]![k]!, rows[r + 1]![k + 1]!];
        idx!.push(a, b, c, b, d, c);
      }
  };
  const mix = (a: P2, b: P2, t: number): P2 => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  const unit = (x: number, y: number): P2 => {
    const l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  };
  // Down the valley, with rows between the cuts so that the sheet turns with it.
  const rows: number[][] = [];
  for (let i = 0; i + 1 < f.cuts.length; i++) {
    const [a, b] = [f.cuts[i]!, f.cuts[i + 1]!];
    const [ma, mb] = [mix(a.left, a.right, 0.5), mix(b.left, b.right, 0.5)];
    const way = unit(mb[0] - ma[0], mb[1] - ma[1]);
    const n = Math.max(1, Math.round(Math.hypot(mb[0] - ma[0], mb[1] - ma[1]) / FLOOD.step_m));
    for (let k = 0; k < n + (i + 2 === f.cuts.length ? 1 : 0); k++) {
      const t = k / n;
      const [l, r] = [mix(a.left, b.left, t), mix(a.right, b.right, t)];
      const [z, v] = [a.level_m + t * (b.level_m - a.level_m), a.speed_m_s + t * (b.speed_m_s - a.speed_m_s)];
      rows.push(Array.from({ length: FLOOD.across }, (_, j) => put(mix(l, r, -FLOOD.past + (j / (FLOOD.across - 1)) * (1 + 2 * FLOOD.past)), z, way, v)));
    }
  }
  lay(rows);
  // At the wall: over its top and down its face, or down through the gap, to the flood's own level below it.
  const foot = f.cuts[0]!.level_m;
  const st = walk(f.wall, DAM.block_m / 2, [0.1, 0.1]);
  // Left to right looking down the valley: against the line where the lake lies to its left, along it otherwise.
  if (f.side === 1) st.reverse();
  const out = (q: (typeof st)[number]): P2 => [f.side * q.t[1], -f.side * q.t[0]];
  const steps = Array.from({ length: 12 }, (_, k) => k / 11);
  const fall = [
    { off: -f.half_m - (f.broken ? 20 : 0), z: f.from_m, white: 0 },
    { off: f.broken ? -f.half_m : 0, z: f.from_m, white: f.broken ? 0.3 : 0.15 },
    // Water over an edge stands at two thirds of its depth there (critical flow).
    ...(f.broken ? [] : [{ off: f.half_m, z: f.crest_m + (2 / 3) * (f.from_m - f.crest_m), white: 0.4 }]),
    ...steps.map((t) => {
      const down = t * (f.from_m - foot);
      return f.broken ? { off: FLOOD.slope * down, z: f.from_m - down, white: 0.4 + 0.6 * t } : { off: f.half_m + DAM.lean * down + FLOOD.off_m, z: f.crest_m - t * (f.crest_m - foot), white: 0.9 };
    }),
  ];
  lay(
    fall.map(({ off, z, white }) =>
      st.map((q) => {
        const o = out(q);
        return put([q.p[0] + o[0] * off, q.p[1] + o[1] * off], z, o, Math.sqrt(2 * gravity_m_s2 * Math.max(0, f.from_m - z)), white);
      }),
    ),
  );
  const n = kz!.length;
  return {
    key,
    positions: Float32Array.from(pos!),
    albedo: Float32Array.from(alb!),
    chart: Float32Array.from(chart!),
    kernel_z: Float32Array.from(kz!),
    wet: new Float32Array(n).fill(1),
    depth: Float32Array.from(depth!),
    floor: new Float32Array(n).fill(0.1),
    flow: Float32Array.from(flow!),
    froth: Float32Array.from(froth!),
    indices: Uint32Array.from(idx!),
    layer: 2,
  };
}
