// Hollows under the ground that meet. Every passage, chamber and shaft is drawn as its own inward walls
// (ground-solids.ts, ground-dug.ts); where two overlap, the rock between them is gone, so each loses the part of its
// walls that lies inside the other and what is left is the walls of the two together. Widening a cave, giving it a
// chamber, joining two and sinking a shaft are all this one step.
//
// A hollow is given as convex pieces (a passage's straight stretches, a chamber, a shaft), each the space under a set
// of planes. A wall's triangle is cut along a piece's planes and the part inside all of them dropped. The heights here
// are the flat ones, before the world's curve lowers what is drawn.
import { curveDrop } from "./surface-patch.ts";

/**
 * A plane nx·x + ny·y + nz·z = d, the hollow on its low side. `lap`: how far inside it another hollow's walls run on, m,
 * so two faces that are not quite flat leave a lip and never a crack. `seam`: the hollow itself runs on past it.
 */
type Plane = readonly [nx: number, ny: number, nz: number, d: number, lap: number, seam: boolean];

/** One convex piece of a hollow. */
export interface Hollow {
  planes: Plane[];
  box: readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];
}

export type P3 = readonly [number, number, number];

/** A mesh whose vertices carry more numbers each, as gpu-surface.ts reads them. */
export interface HollowMesh {
  positions: Float32Array;
  albedo: Float32Array;
  chart: Float32Array;
  kernel_z: Float32Array;
  cave: Float32Array;
  caveSide: Float32Array;
  indices: Uint32Array;
  ground?: Float32Array;
  pin?: Float32Array;
}

/** Faces this near a piece's plane lie in it, m. */
const IN_PLANE_M = 0.01;
/** Points this near one another are one, m. */
const WELD_M = 0.002;
/** How far two hollows' walls run on into each other, m. */
const LAP_M = 0.03;

export interface HollowFace {
  ring: readonly P3[];
  seam?: boolean;
  lap?: number;
}

/** The convex piece whose faces are these (three points or more each, in order round it). */
export function hollowOf(faces: readonly HollowFace[]): Hollow {
  const all = faces.flatMap((f) => f.ring);
  const mid = [0, 1, 2].map((k) => all.reduce((a, p) => a + p[k]!, 0) / all.length);
  const planes: Plane[] = [];
  for (const { ring, seam, lap } of faces) {
    // Newell's normal: right for a ring that is not quite flat.
    const n = [0, 0, 0];
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length]!;
      n[0]! += (p[1] - q[1]) * (p[2] + q[2]);
      n[1]! += (p[2] - q[2]) * (p[0] + q[0]);
      n[2]! += (p[0] - q[0]) * (p[1] + q[1]);
    });
    const l = Math.hypot(n[0]!, n[1]!, n[2]!);
    if (!(l > 0)) continue;
    const at = (p: readonly number[]) => (n[0]! * p[0]! + n[1]! * p[1]! + n[2]! * p[2]!) / l;
    const d = ring.reduce((a, p) => a + at(p), 0) / ring.length;
    const s = at(mid) <= d ? 1 : -1;
    planes.push([(s * n[0]!) / l, (s * n[1]!) / l, (s * n[2]!) / l, s * d, seam ? 0 : (lap ?? LAP_M), !!seam]);
  }
  const lo = (k: number) => Math.min(...all.map((p) => p[k]!));
  const hi = (k: number) => Math.max(...all.map((p) => p[k]!));
  return { planes, box: [lo(0), lo(1), lo(2), hi(0), hi(1), hi(2)] };
}

/** The part of a hollow above the plane through three points or more (rubble lying in it). */
export function above(h: Hollow, ring: readonly P3[]): Hollow {
  const [x, y, z] = [0, 1, 2].map((k) => ring.reduce((a, p) => a + p[k]!, 0) / ring.length);
  const up = hollowOf([{ ring }, { ring: [[x!, y!, z! + 2]] }]).planes[0];
  return up ? { ...h, planes: [...h.planes, up] } : h;
}

/** Whether two hollows' boxes overlap. */
export function boxesMeet(a: Hollow["box"], b: Hollow["box"]): boolean {
  return a[0] < b[3] && b[0] < a[3] && a[1] < b[4] && b[1] < a[4] && a[2] < b[5] && b[2] < a[5];
}

/** The box round a mesh, before the world's curve. */
export function boxOf(positions: Float32Array, radius_m: number): Hollow["box"] {
  const b: [number, number, number, number, number, number] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y] = [positions[i]!, positions[i + 1]!];
    const z = positions[i + 2]! + curveDrop(Math.hypot(x, y), radius_m);
    b[0] = Math.min(b[0], x);
    b[1] = Math.min(b[1], y);
    b[2] = Math.min(b[2], z);
    b[3] = Math.max(b[3], x);
    b[4] = Math.max(b[4], y);
    b[5] = Math.max(b[5], z);
  }
  return b;
}

/**
 * A mesh less what lies inside `hollows`. Each says whether it is drawn over this mesh where the two have a face in
 * common (`over`): of two floors at one level only one is kept. Null when nothing is cut. Only the triangles near a
 * hollow are looked at one by one, so a long cave with one chamber dug in it costs little.
 */
export function carved(m: HollowMesh, hollows: readonly { hollow: Hollow; over: boolean }[], radius_m: number): HollowMesh | null {
  const n0 = m.positions.length / 3;
  const flat0 = new Float64Array(n0);
  for (let i = 0; i < n0; i++) flat0[i] = m.positions[i * 3 + 2]! + curveDrop(Math.hypot(m.positions[i * 3]!, m.positions[i * 3 + 1]!), radius_m);
  /** Vertices made by the cuts, after the mesh's own. */
  const made: number[] = [];
  const X = (i: number) => (i < n0 ? m.positions[i * 3]! : made[(i - n0) * 3]!);
  const Y = (i: number) => (i < n0 ? m.positions[i * 3 + 1]! : made[(i - n0) * 3 + 1]!);
  /** Heights before the curve, which the planes are in. */
  const Z = (i: number) => (i < n0 ? flat0[i]! : made[(i - n0) * 3 + 2]!);
  const cols = (["albedo", "chart", "kernel_z", "cave", "caveSide", "ground", "pin"] as const).flatMap((k) => {
    const from = m[k];
    return from ? [{ k, w: from.length / n0, from, more: [] as number[] }] : [];
  });
  /** The point where an edge meets a plane: one for both faces that share the edge, so no crack opens between them. */
  const met = new Map<string, number>();
  const cut = (a: number, b: number, t: number, plane: string) => {
    const key = a < b ? `${a},${b},${plane}` : `${b},${a},${plane}`;
    const was = met.get(key);
    if (was !== undefined) return was;
    const i = n0 + made.length / 3;
    for (const c of cols) {
      const v = (j: number, k: number) => (j < n0 ? c.from[j * c.w + k]! : c.more[(j - n0) * c.w + k]!);
      // Whether rock is roofed (caveSide's last) is one or the other, never between.
      for (let k = 0; k < c.w; k++) c.more.push(c.k === "caveSide" && k === 2 ? v(a, k) : v(a, k) + t * (v(b, k) - v(a, k)));
    }
    made.push(X(a) + t * (X(b) - X(a)), Y(a) + t * (Y(b) - Y(a)), Z(a) + t * (Z(b) - Z(a)));
    met.set(key, i);
    return i;
  };
  /** Whether a face lies wholly to one side of a box. */
  const clear = (f: readonly number[], b: Hollow["box"]) => {
    const all = (test: (i: number) => boolean) => f.every(test);
    return all((i) => X(i) < b[0] - IN_PLANE_M) || all((i) => X(i) > b[3] + IN_PLANE_M) || all((i) => Y(i) < b[1] - IN_PLANE_M) || all((i) => Y(i) > b[4] + IN_PLANE_M) || all((i) => Z(i) < b[2] - IN_PLANE_M) || all((i) => Z(i) > b[5] + IN_PLANE_M);
  };
  const round = hollows.reduce<number[]>((a, { hollow: { box } }) => a.map((v, k) => (k < 3 ? Math.min(v, box[k]!) : Math.max(v, box[k]!))), [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]) as unknown as Hollow["box"];
  const kept: number[] = [];
  let faces: number[][] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const f = [m.indices[t]!, m.indices[t + 1]!, m.indices[t + 2]!];
    if (clear(f, round)) kept.push(f[0]!, f[1]!, f[2]!);
    else faces.push(f);
  }
  let any = false;
  hollows.forEach(({ hollow: { planes, box }, over }, hi) => {
    const next: number[][] = [];
    for (const f of faces) {
      if (clear(f, box)) {
        next.push(f);
        continue;
      }
      const outer: number[][] = [];
      let left: number[] | null = f;
      for (let pi = 0; pi < planes.length && left; pi++) {
        const [nx, ny, nz, d, lap, seam] = planes[pi]!;
        const ring: number[] = left;
        const past = ring.map((i) => nx * X(i) + ny * Y(i) + nz * Z(i) - d);
        if (past.every((e) => Math.abs(e) < IN_PLANE_M)) {
          // A face the two have in common: kept once.
          if (!over && !seam) (outer.push(ring), (left = null));
          continue;
        }
        const off = past.map((e) => (Math.abs(e + lap) < IN_PLANE_M ? 0 : e + lap));
        if (off.every((e) => e <= 0)) continue;
        if (off.every((e) => e >= 0)) {
          outer.push(ring);
          left = null;
          continue;
        }
        const [inside, outside]: [number[], number[]] = [[], []];
        ring.forEach((i, k) => {
          const j = (k + 1) % ring.length;
          const [a, b] = [off[k]!, off[j]!];
          if (a <= 0) inside.push(i);
          if (a >= 0) outside.push(i);
          if (a * b < 0) {
            const c = cut(i, ring[j]!, a / (a - b), `${hi}.${pi}`);
            inside.push(c);
            outside.push(c);
          }
        });
        if (outside.length > 2) outer.push(outside);
        left = inside.length > 2 ? inside : null;
      }
      if (left) ((any = true), next.push(...outer));
      else next.push(f);
    }
    faces = next;
  });
  if (!any) return null;
  for (const f of faces) for (let i = 1; i + 1 < f.length; i++) kept.push(f[0]!, f[i]!, f[i + 1]!);
  const positions = new Float32Array(m.positions.length + made.length);
  positions.set(m.positions);
  for (let i = 0; i < made.length; i += 3) positions.set([made[i]!, made[i + 1]!, made[i + 2]! - curveDrop(Math.hypot(made[i]!, made[i + 1]!), radius_m)], n0 * 3 + i);
  const grown = cols.map(({ k, from, more }) => {
    const v = new Float32Array(from.length + more.length);
    v.set(from);
    v.set(more, from.length);
    return [k, v] as const;
  });
  return { ...m, ...Object.fromEntries(grown), positions, indices: new Uint32Array(kept) };
}

/**
 * A mesh where no corner of one face lies along another's edge: there a pixel of what is beyond (sunlit ground, from a
 * dark cave) shows through. Each such edge is given the corner, and its face is drawn round its middle, so every piece
 * of every edge is a triangle's own side. `only`: the triangles this is done for.
 */
export function welded<M extends HollowMesh>(m: M, only: (i: number) => boolean = () => true): M {
  const n0 = m.positions.length / 3;
  const pos = m.positions;
  /** The places of the vertices made here; they are never read back, so what was there stays as it is. */
  const made: number[] = [];
  const cols = (["albedo", "chart", "kernel_z", "cave", "caveSide", "ground", "pin"] as const).flatMap((k) => {
    const from = m[k];
    return from ? [{ k, w: from.length / n0, from, more: [] as number[] }] : [];
  });
  /** A vertex at `at` that carries the mean of what these carry, each by its weight. */
  const blend = (of: readonly (readonly [i: number, w: number])[], at: readonly number[]) => {
    // Whether rock is roofed (caveSide's last) is one or the other, never between.
    for (const c of cols) for (let k = 0; k < c.w; k++) c.more.push(c.k === "caveSide" && k === 2 ? c.from[of[0]![0] * c.w + k]! : of.reduce((a, [i, w]) => a + w * c.from[i * c.w + k]!, 0));
    made.push(at[0]!, at[1]!, at[2]!);
    return n0 + made.length / 3 - 1;
  };
  const P = (i: number): P3 => [pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!];
  // One vertex for each place, in order east. (By number, not by a text key: a landing's caves have a million corners.)
  const places = new Map<number, number[]>();
  const corners: P3[] = [];
  const seen = new Uint8Array(n0);
  for (const i of m.indices) {
    if (seen[i]) continue;
    seen[i] = 1;
    const [x, y, z] = [Math.round(pos[i * 3]! / WELD_M), Math.round(pos[i * 3 + 1]! / WELD_M), Math.round(pos[i * 3 + 2]! / WELD_M)];
    const key = x * 0x4000000 + y;
    const at = places.get(key);
    if (!at) places.set(key, [z]);
    else if (at.includes(z)) continue;
    else at.push(z);
    corners.push(P(i));
  }
  corners.sort((a, b) => a[0] - b[0]);
  const east = Float64Array.from(corners, (c) => c[0]);
  const eastOf = (x: number) => {
    let [lo, hi] = [0, east.length];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (east[mid]! < x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  /** The corners lying along the edge from a to b, in order from a. */
  const along = (a: number, b: number): { t: number; c: P3 }[] => {
    const [ax, ay, az] = [pos[a * 3]!, pos[a * 3 + 1]!, pos[a * 3 + 2]!];
    const [bx, by, bz] = [pos[b * 3]!, pos[b * 3 + 1]!, pos[b * 3 + 2]!];
    const [dx, dy, dz] = [bx - ax, by - ay, bz - az];
    const long = Math.hypot(dx, dy, dz);
    const on: { t: number; c: P3 }[] = [];
    // Nothing further than this from the edge's own box can lie along it.
    const near = 2 * WELD_M;
    const [y0, y1, z0, z1] = [Math.min(ay, by) - near, Math.max(ay, by) + near, Math.min(az, bz) - near, Math.max(az, bz) + near];
    const last = Math.max(ax, bx) + WELD_M;
    for (let q = eastOf(Math.min(ax, bx) - WELD_M); q < east.length && east[q]! <= last; q++) {
      const c = corners[q]!;
      if (c[1] < y0 || c[1] > y1 || c[2] < z0 || c[2] > z1) continue;
      const u = ((c[0] - ax) * dx + (c[1] - ay) * dy + (c[2] - az) * dz) / (long * long || 1);
      if (u * long > WELD_M && (1 - u) * long > WELD_M && Math.hypot(ax + u * dx - c[0], ay + u * dy - c[1], az + u * dz - c[2]) < WELD_M) on.push({ t: u, c });
    }
    return on.length > 1 ? on.sort((p, q) => p.t - q.t) : on;
  };
  const out: number[] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const f = [m.indices[t]!, m.indices[t + 1]!, m.indices[t + 2]!];
    if (!f.every(only)) {
      out.push(f[0]!, f[1]!, f[2]!);
      continue;
    }
    const ring = f.flatMap((a, k) => {
      const b = f[(k + 1) % 3]!;
      return [a, ...along(a, b).map(({ t: u, c }) => blend([[a, 1 - u], [b, u]], c))];
    });
    // A face a hair wide is nothing: the faces beside it have its corners, and meet there.
    const [A, B, C] = [P(f[0]!), P(f[1]!), P(f[2]!)];
    const [u, v] = [B.map((x, k) => x - A[k]!), C.map((x, k) => x - A[k]!)] as [number[], number[]];
    const area2 = Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!);
    if (area2 < WELD_M * Math.max(Math.hypot(...u), Math.hypot(...v), Math.hypot(...B.map((x, k) => x - C[k]!)))) continue;
    if (ring.length === 3) {
      out.push(...f);
      continue;
    }
    const mid = blend(f.map((i) => [i, 1 / 3] as const), A.map((x, k) => (x + B[k]! + C[k]!) / 3));
    ring.forEach((i, k) => out.push(mid, i, ring[(k + 1) % ring.length]!));
  }
  const grown = (from: Float32Array, more: readonly number[]) => {
    const v = new Float32Array(from.length + more.length);
    v.set(from);
    v.set(more, from.length);
    return v;
  };
  return { ...m, ...Object.fromEntries(cols.map(({ k, from, more }) => [k, grown(from, more)])), positions: grown(pos, made), indices: new Uint32Array(out) };
}
