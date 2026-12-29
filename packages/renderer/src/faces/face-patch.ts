// Where a face goes on a ship (SF1): a small sheet laid over the hull like a transfer, following whatever is under it.
// The hull's own triangles are drawn into a little picture of depths seen from in front of the face, and the sheet takes
// its shape from that, so a face fits a tank, a cone, a saucer or a stack of boxes alike and the parts are left as they
// are. Worked out once for a build. Pure sums: the paint is face-look.ts and gpu-face.ts.
import { FACE_REACH } from "./face-look.ts";
import type { FaceStyle } from "./face-look.ts";
import type { PlacedPart } from "../ship-build.ts";

export type V3 = readonly [number, number, number];

/** What a design says of its face; all of it may be left out. In a design's or a build's looks (`face`), or a pack's list. */
export interface FaceWear {
  style?: FaceStyle;
  /** `side`: on its flank, and again on the other. `front`: on its nose, looking ahead. */
  where?: "side" | "front";
  /** Which way is up for a face on the side: toward the nose (a rocket standing on its tail) or the back (a ship flying level). */
  up?: "nose" | "back";
  /** Where along the ship its middle is, 0 the stern to 1 the nose; and how far up its flank from the middle, metres. */
  along?: number;
  above_m?: number;
  /** How far a face on the front leans back to look up, degrees. */
  tilt_deg?: number;
  /** How far a face on the side turns to look ahead, degrees: for a nose that narrows. One with its up at the back only. */
  ahead_deg?: number;
  /** Half the space between the eyes' outer edges, metres. */
  half_m?: number;
  /** The iris's colour, #rrggbb, and the lids'. */
  iris?: string;
  lid?: string;
  /** It wears none, whatever a pack says. */
  off?: boolean;
}

/** The face a craft wears: its build's own, else what a pack gives its design (`wears`); null for none. */
export function faceWorn(own: FaceWear | undefined, wears: Readonly<Record<string, FaceWear>> | undefined, design: string | null | undefined): FaceWear | null {
  const w = own ?? (design ? wears?.[design] : undefined);
  return w && !w.off ? w : null;
}

/** A face's colours where it names none. */
export const FACE_IRIS = "#2f6fb5";
export const FACE_LID = "#c9c4b8";

/** Where one face is, in the build's frame: its middle in front of the hull, the way it faces, its up, and metres in one of its units. */
export interface FacePlace {
  at: V3;
  out: V3;
  up: V3;
  unit_m: number;
  /** The part it is on. */
  key?: string;
}

const BODY = new Set(["tank", "bay", "habitat", "shell", "shield", "stage", "node", "pod"]);
const middle = (q: PlacedPart): V3 => q.c ?? [q.x0 + q.part.shape.length_m / 2, q.y, q.z];
/** A face reaches no more than this share of its part's radius either side, so it is not lost round the curve. */
const ROUND = 0.95;

/** Its faces' places: on its front one, on its side one each side. Null when it has nothing to wear one on. */
export function facePlaces(placed: readonly PlacedPart[], w: FaceWear): FacePlace[] | null {
  const bodies = placed.filter((q) => BODY.has(q.part.kind) && q.part.shape.radius_m > 0);
  const all = bodies.length ? bodies : placed.filter((q) => q.part.shape.radius_m > 0);
  if (!all.length) return null;
  const lo = Math.min(...all.map((q) => q.x0));
  const hi = Math.max(...all.map((q) => q.x0 + q.part.shape.length_m));
  const wide = Math.max(...all.map((q) => q.part.shape.radius_m));
  // Unless it is told where: a face looking ahead goes on the foremost cabin, where a crew would look out, and one on the
  // flank on the foremost of the widest parts, where there is room to read it.
  const cabins = w.where === "front" ? all.filter((q) => (q.part.kind === "habitat" || q.part.kind === "pod") && q.part.shape.radius_m >= 0.3 * wide) : [];
  const big = cabins.length ? cabins : all.filter((q) => q.part.shape.radius_m >= (w.where === "front" ? 0.55 : 0.8) * wide);
  const x = w.along === undefined ? null : lo + w.along * (hi - lo);
  const at = (q: PlacedPart) => middle(q)[0];
  const on = x === null ? big.reduce((a, b) => (at(b) > at(a) ? b : a)) : all.reduce((a, b) => (Math.abs(at(b) - x) - b.part.shape.length_m / 2 < Math.abs(at(a) - x) - a.part.shape.length_m / 2 ? b : a));
  const r = on.part.shape.radius_m;
  const c = middle(on);
  if (w.where === "front") {
    const unit_m = w.half_m ? w.half_m / FACE_REACH[0] : (ROUND * r) / FACE_REACH[0];
    const a = ((w.tilt_deg ?? 12) * Math.PI) / 180;
    const ahead = c[0] + on.part.shape.length_m / 2;
    return [{ key: on.key, at: [ahead, c[1], c[2] + (w.above_m ?? 0)], out: [Math.cos(a), 0, Math.sin(a)], up: [-Math.sin(a), 0, Math.cos(a)], unit_m }];
  }
  const nose = (w.up ?? "nose") === "nose";
  const ahead = nose ? 0 : ((w.ahead_deg ?? 0) * Math.PI) / 180;
  return [-1, 1].map((s): FacePlace => {
    // In a bundle of tanks each side's face is on the one that side shows, the upper of two.
    const beside = all.filter((q) => q.part.shape.radius_m >= 0.8 * r && Math.abs(at(q) - at(on)) < 0.25 * on.part.shape.length_m);
    const out = (q: PlacedPart) => s * middle(q)[1] + q.part.shape.radius_m + 0.01 * middle(q)[2];
    const q = beside.reduce((a, b) => (out(b) > out(a) + 1e-6 ? b : a), on);
    const [m, { radius_m, length_m }] = [middle(q), q.part.shape];
    const unit_m = w.half_m ? w.half_m / FACE_REACH[0] : Math.min((ROUND * radius_m) / FACE_REACH[nose ? 0 : 1], (0.5 * length_m) / FACE_REACH[nose ? 1 : 0]);
    return { key: q.key, at: [x ?? m[0], m[1] + s * radius_m, m[2] + (w.above_m ?? 0)], out: [Math.sin(ahead), s * Math.cos(ahead), 0], up: nose ? [1, 0, 0] : [0, 0, 1], unit_m };
  });
}

export interface FaceSheet {
  positions: Float32Array;
  /** Where each corner is on the face, in its units: right (as it is seen) and up. */
  at: Float32Array;
  indices: Uint32Array;
  right: V3;
  up: V3;
}

/** Corners across and up. */
const N: readonly [number, number] = [41, 33];
/** How far off the hull it lies, and the deepest step it follows, in the face's units. */
const OFF = 0.02;
const DEEP = 0.9;

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * The sheet for a face at a place, over a hull of loose triangles (nine numbers each, the build's frame). It lies on the
 * outermost of what is under it. Null when there is nothing there.
 */
export function faceSheet(p: FacePlace, hull: readonly ArrayLike<number>[]): FaceSheet | null {
  const right = cross(p.up, p.out);
  const [nx, ny] = N;
  const depth = new Float64Array(nx * ny).fill(-Infinity);
  const [sx, sy] = [(2 * FACE_REACH[0] * p.unit_m) / (nx - 1), (2 * FACE_REACH[1] * p.unit_m) / (ny - 1)];
  const [x0, y0] = [-FACE_REACH[0] * p.unit_m, -FACE_REACH[1] * p.unit_m];
  const seen = (h: ArrayLike<number>, i: number): V3 => {
    const v: V3 = [h[i]! - p.at[0], h[i + 1]! - p.at[1], h[i + 2]! - p.at[2]];
    return [(dot(v, right) - x0) / sx, (dot(v, p.up) - y0) / sy, dot(v, p.out)];
  };
  // Nothing on the far side of the ship is ever the face's ground, nor an arm or an aerial held out in front of it.
  const [back, front] = [-4 * p.unit_m, p.unit_m];
  for (const h of hull)
    for (let t = 0; t + 8 < h.length; t += 9) {
      const [a, b, c] = [seen(h, t), seen(h, t + 3), seen(h, t + 6)];
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (Math.abs(area) < 1e-9) continue;
      const [i0, i1] = [Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))), Math.min(nx - 1, Math.floor(Math.max(a[0], b[0], c[0])))];
      const [j0, j1] = [Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]))), Math.min(ny - 1, Math.floor(Math.max(a[1], b[1], c[1])))];
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const u = ((i - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (j - a[1])) / area;
          const v = ((b[0] - a[0]) * (j - a[1]) - (i - a[0]) * (b[1] - a[1])) / area;
          if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
          const d = a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]);
          if (d > back && d < front && d > depth[j * nx + i]!) depth[j * nx + i] = d;
        }
    }
  const hit = [...depth].filter(Number.isFinite).sort((a, b) => a - b);
  if (hit.length < 0.2 * depth.length) return null;
  // It follows the hull so far down from the high ground and no further, and spans a gap from its edges.
  const top = hit[Math.floor(0.95 * (hit.length - 1))]!;
  const floor = top - DEEP * p.unit_m;
  for (let k = 0; k < depth.length; k++) depth[k] = Number.isFinite(depth[k]!) ? Math.min(top + 0.35 * p.unit_m, Math.max(floor, depth[k]!)) : NaN;
  for (let pass = 0; pass < nx + ny && depth.some(Number.isNaN); pass++) {
    const was = depth.slice();
    for (let k = 0; k < was.length; k++) {
      if (!Number.isNaN(was[k]!)) continue;
      const [i, j] = [k % nx, Math.floor(k / nx)];
      const near = [i > 0 ? was[k - 1]! : NaN, i < nx - 1 ? was[k + 1]! : NaN, j > 0 ? was[k - nx]! : NaN, j < ny - 1 ? was[k + nx]! : NaN].filter((d) => !Number.isNaN(d));
      if (near.length) depth[k] = near.reduce((a, b) => a + b, 0) / near.length;
    }
  }
  // Each corner clears the highest ground next to it, or a rib between two corners would stand through the paint.
  const laid = new Float64Array(depth.length);
  for (let k = 0; k < depth.length; k++) {
    const [i, j] = [k % nx, Math.floor(k / nx)];
    let most = depth[k]!;
    for (const [di, dj] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
      const [a, b] = [i + di, j + dj];
      if (a >= 0 && a < nx && b >= 0 && b < ny) most = Math.max(most, (depth[k]! + depth[b * nx + a]!) / 2);
    }
    laid[k] = most + OFF * p.unit_m;
  }
  const positions = new Float32Array(3 * nx * ny);
  const at = new Float32Array(2 * nx * ny);
  for (let k = 0; k < laid.length; k++) {
    const [i, j] = [k % nx, Math.floor(k / nx)];
    const [u, v] = [x0 + i * sx, y0 + j * sy];
    for (let d = 0; d < 3; d++) positions[3 * k + d] = p.at[d]! + u * right[d]! + v * p.up[d]! + laid[k]! * p.out[d]!;
    at[2 * k] = u / p.unit_m;
    at[2 * k + 1] = v / p.unit_m;
  }
  const indices = new Uint32Array(6 * (nx - 1) * (ny - 1));
  let n = 0;
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const k = j * nx + i;
      indices.set([k, k + 1, k + nx, k + 1, k + nx + 1, k + nx], n);
      n += 6;
    }
  return { positions, at, indices, right, up: p.up };
}
