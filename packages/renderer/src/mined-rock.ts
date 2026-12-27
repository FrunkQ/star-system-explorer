// A small asteroid people have cut into (BM5; Alex, 26 Dec 2026: "we have proper astoid generation engines", "make holes and
// pop in truss like scaffolding for elevators into these holes, so it looks mined"). Its lump and its craters are the small
// bodies' own (small-body.ts, on the kernel's figure); here one end is cut flat to build on and a stepped pit goes down
// from the flat. The drawing and what is strapped round it both read this one shape. Pure numbers, x along the rock.
import { lumpRadius, meanRadius, seedOf, type SmallFigure } from "./small-body.ts";
import { srgb255 } from "./srgb.ts";
import type { Vec3 } from "./frames.ts";

/** A rock as a build carries it: whose lump it is, and what was cut from it, m. */
export interface RockShape {
  seed: string;
  figure: SmallFigure;
  /** Where along its long axis the end is cut flat, from its middle. */
  face_m: number;
  /** The pit in the flat: how wide its rim is, how deep it goes, and in how many benches. Missing: none yet. */
  pit?: Pit;
}
export interface Pit {
  rim_m: number;
  deep_m: number;
  benches: number;
}

/** The rock a part is when nothing says whose it is: one worn lump of the part's own size, cut at one end. */
export function plainRock(length_m: number, radius_m: number): RockShape {
  const a = length_m / 1.65;
  return { seed: "works-rock", figure: { kind: "irregular", axes_m: [a, radius_m, 0.85 * radius_m], lobes: [], relief: 0.1 }, face_m: 0.65 * a };
}

/** Authored for the picture (fudge register, BM5-pit): how wide a pit's floor is for its rim, how much rock is left standing
 * between benches, and how ragged a cut wall is. */
const CUT = { floor: 0.55, ragged: 0.035 } as const;

/** Its pit's walls from the rim down, each a radius with the depths it runs between. No weight pulls a wall down here, so they stand upright. */
export function pitWalls(p: Pit): { r_m: number; from_m: number; to_m: number }[] {
  return Array.from({ length: p.benches }, (_, i) => ({ r_m: p.rim_m * (1 - ((1 - CUT.floor) * i) / Math.max(1, p.benches - 1)), from_m: (p.deep_m * i) / p.benches, to_m: (p.deep_m * (i + 1)) / p.benches }));
}

/** The rock a pit has given, m³. */
export const pitVolume = (p: Pit): number => pitWalls(p).reduce((t, w) => t + Math.PI * w.r_m ** 2 * (w.to_m - w.from_m), 0);

/** The pit that has given so much rock: as deep as 1.4 of its rim. */
export function pitFor(m3: number, benches = 4): Pit {
  const rim = Math.cbrt(m3 / pitVolume({ rim_m: 1, deep_m: PIT_DEEP, benches }));
  return { rim_m: rim, deep_m: PIT_DEEP * rim, benches };
}
/** How deep a pit is for its rim's radius (fudge register, BM5-pit). */
const PIT_DEEP = 1.4;

/** Rings of points along the rock, each round the clock from up (+z) toward +y: the lump from its far end to the edge of its cut face. */
interface Skin {
  rings: Vec3[][];
  /** The far end's x. */
  tail_m: number;
}

const skins = new Map<string, Skin>();
function skinOf(s: RockShape, along: number, round: number): Skin {
  const key = JSON.stringify([s.seed, s.figure, s.face_m, along, round]);
  const hit = skins.get(key);
  if (hit) return hit;
  const R = meanRadius(s.figure);
  const at = lumpRadius(s.figure, s.seed);
  const point = (turn: number, clock: number): Vec3 => {
    const d: Vec3 = [Math.cos(turn), Math.sin(turn) * Math.sin(clock), Math.sin(turn) * Math.cos(clock)];
    const r = R * at(d);
    return [d[0] * r, d[1] * r, d[2] * r];
  };
  const cols = Array.from({ length: round }, (_, i) => {
    const clock = (2 * Math.PI * i) / round;
    // Where this side of the lump last meets the cut: in from its middle toward the nose.
    let [lo, hi] = [Math.PI / 2, 0];
    for (let k = 0; k < 40; k++) {
      const mid = (lo + hi) / 2;
      if (point(mid, clock)[0] < s.face_m) lo = mid;
      else hi = mid;
    }
    return Array.from({ length: along + 1 }, (_, j) => {
      const p = point(Math.PI + ((lo - Math.PI) * j) / along, clock);
      return j === along ? ([s.face_m, p[1], p[2]] as Vec3) : ([Math.min(p[0], s.face_m), p[1], p[2]] as Vec3);
    });
  });
  const out = { rings: Array.from({ length: along + 1 }, (_, j) => cols.map((c) => c[j]!)), tail_m: cols[0]![0]![0] };
  if (skins.size > 24) skins.delete(skins.keys().next().value!);
  skins.set(key, out);
  return out;
}

/** How fine the lump is measured and, in the picture, drawn: rings along it and points round it. */
const MEASURE = { along: 72, round: 72 } as const;

/** The rock's length, from its far end to its cut face, m. */
export const rockLength = (s: RockShape): number => s.face_m - skinOf(s, MEASURE.along, MEASURE.round).tail_m;

/** How far out its face is at a share `t` of the way along (0 its far end, 1 the cut) and a clock (0 up, 90 to +y), m. */
export function rockReach(s: RockShape, t: number, clock_deg: number): number {
  const { rings, tail_m } = skinOf(s, MEASURE.along, MEASURE.round);
  const x = tail_m + t * (s.face_m - tail_m);
  const c = ((((clock_deg / 360) % 1) + 1) % 1) * MEASURE.round;
  const side = (i: number) => {
    let out = 0;
    for (let j = 0; j < rings.length - 1; j++) {
      const [a, b] = [rings[j]![i % MEASURE.round]!, rings[j + 1]![i % MEASURE.round]!];
      if (Math.min(a[0], b[0]) > x + 1e-9 || Math.max(a[0], b[0]) < x - 1e-9) continue;
      const k = Math.abs(b[0] - a[0]) < 1e-9 ? 1 : Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])));
      out = Math.max(out, Math.hypot(a[1] + k * (b[1] - a[1]), a[2] + k * (b[2] - a[2])));
    }
    return out;
  };
  const i = Math.floor(c);
  return side(i) + (c - i) * (side(i + 1) - side(i));
}

/** How far its cut face reaches on its narrowest side, m. */
export const faceReach = (s: RockShape): number => Math.min(...Array.from({ length: MEASURE.round }, (_, i) => rockReach(s, 1, (360 * i) / MEASURE.round)));

export interface RockMesh {
  positions: Float32Array;
  normals: Float32Array;
  /** Metres across the plane each face lies nearest to. */
  uvs: Float32Array;
}

/** The rock as triangles about the middle of its length, with its pit. `fine` is points round it. */
export function rockMesh(s: RockShape, fine: number): RockMesh {
  const { rings, tail_m } = skinOf(s, Math.round(0.7 * fine), fine);
  const mid = (tail_m + s.face_m) / 2;
  const [pos, nor, uv]: [number[], number[], number[]] = [[], [], []];
  const seed = seedOf(s.seed);
  // A cut wall is ragged the same way every time: a few waves round it, by the rock's own seed.
  const ragged = (clock: number, k: number) => 1 + CUT.ragged * (Math.sin(3 * clock + seed % 7 + k) + 0.7 * Math.sin(7 * clock + (seed % 11) + 2 * k) + 0.5 * Math.sin(17 * clock + (seed % 13) + 3 * k)) / 2.2;
  const circle = (r: number, x: number, k: number): Vec3[] => Array.from({ length: fine }, (_, i) => {
    const a = (2 * Math.PI * i) / fine;
    const at = r * ragged(a, k);
    return [x, at * Math.sin(a), at * Math.cos(a)];
  });
  /** One smooth run of rings; light breaks where the next begins. */
  const run = (rs: readonly Vec3[][]) => {
    const n = rs.map((r) => r.map((): Vec3 => [0, 0, 0]));
    const tris: [number, number][][] = [];
    for (let j = 0; j + 1 < rs.length; j++)
      for (let i = 0; i < fine; i++) {
        const k = (i + 1) % fine;
        for (const t of [[[j, i], [j + 1, i], [j + 1, k]], [[j, i], [j + 1, k], [j, k]]] as [number, number][][]) {
          const [a, b, c] = t.map(([u, v]) => rs[u]![v]!) as [Vec3, Vec3, Vec3];
          const [e, f] = [[b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]] as [Vec3, Vec3];
          const m: Vec3 = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
          if (!(Math.hypot(...m) > 1e-9)) continue;
          for (const [u, v] of t) for (let q = 0; q < 3; q++) n[u]![v]![q]! += m[q]!;
          tris.push(t);
        }
      }
    for (const t of tris) {
      const ns = t.map(([u, v]) => { const m = n[u]![v]!; const l = Math.hypot(...m) || 1; return m.map((x) => x / l) as Vec3; });
      const face = [0, 1, 2].map((q) => Math.abs(ns[0]![q]! + ns[1]![q]! + ns[2]![q]!));
      const w = face.indexOf(Math.max(...face));
      t.forEach(([u, v], q) => {
        const p = rs[u]![v]!;
        pos.push(p[0] - mid, p[1], p[2]);
        nor.push(...ns[q]!);
        uv.push(w === 0 ? p[1] : p[0], w === 2 ? p[1] : p[2]);
      });
    }
  };
  run(rings);
  const between = (a: readonly Vec3[], b: readonly Vec3[], n: number): Vec3[][] => Array.from({ length: n + 1 }, (_, k) => a.map((p, i) => p.map((x, q) => x + ((b[i]![q]! - x) * k) / n) as Vec3));
  let edge = rings.at(-1)!;
  if (s.pit) pitWalls(s.pit).forEach((w, k) => {
    const [top, foot] = [circle(w.r_m, s.face_m - w.from_m, k), circle(0.985 * w.r_m, s.face_m - w.to_m, k + 0.4)];
    run(between(edge, top, k ? 1 : 6));
    run(between(top, foot, 3));
    edge = foot;
  });
  run(between(edge, circle(0, s.face_m - (s.pit?.deep_m ?? 0), 0), 3));
  return { positions: new Float32Array(pos), normals: new Float32Array(nor), uvs: new Float32Array(uv) };
}

/** Its own colour as paint (#rrggbb): it throws back the share of light the kernel gives it, a little redder as it weathers (as SB-grey). */
export function rockPaint(f: SmallFigure): string {
  const a = Math.min(1, Math.max(0.02, f.albedo ?? 0.1));
  const w = 0.12 * Math.min(1, Math.max(0, f.weathering ?? 0));
  return `#${[a * (1 + w), a, a * (1 - w)].map((v) => srgb255(v).toString(16).padStart(2, "0")).join("")}`;
}
