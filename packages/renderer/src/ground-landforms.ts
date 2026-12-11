// The kernel's ground character and its landforms below the fact floor, for the baked ground (GU2, ground design 3.1
// and 4.0). Both come from `read_ground_character` (GU3): per kernel sample, how rough the ground is at the floor and
// how fast its bumps shrink (packed whole numbers, like the tiles); and, round a site, the landform table's features
// too small to be the kernel's height, each placed by the kernel's keyed draw (a pure function of place).
//
// Drawing a landform is a stamp: its shape from the shared library (the same profiles as the kernel's
// `landforms::profile`) at its place, size, height and facing, added to what a level draws. A stamp is not part of the
// chain of levels (the detail bake never reads it), so a level's own bumps still weigh nothing over the kernel's
// ground; the stamps are kernel facts drawn on top. A feature joins a level once the level has a few nodes across it,
// fading in over the next doubling, so it never pops.
import type { SurfaceTile } from "../../ui-contract/src/index.ts";

/** "None worked out" in a 16-bit channel, and in an 8-bit one (the kernel's NONE16, NONE8). */
export const NONE16 = 65535;
export const NONE8 = 255;

/** The kernel's channels with bytes per value, in packing order (ground.rs CHANNELS). */
export const CHARACTER_CHANNELS: readonly (readonly [string, 1 | 2])[] = [
  ["roughness_mm", 2],
  ["hurst_pct", 1],
  ["loose_cm", 2],
  ["rock_share_pm", 2],
  ["rock_max_cm", 2],
  ["crater_density", 2],
  ["crater_slope_d", 1],
  ["bedform", 1],
  ["bedform_cm", 2],
  ["bedform_dir", 1],
  ["bedform_steady", 1],
  ["crack", 1],
  ["crack_cm", 2],
  ["grain_um", 2],
  ["swing_dk", 2],
  ["rill_dkm", 2],
  ["soluble", 1],
  ["layer_dm", 2],
  ["layer_contrast_pct", 1],
  ["hard_share_pct", 1],
  ["bed_soluble_pct", 1],
  ["dip_deg", 1],
  ["dip_dir", 1],
];

/** One kernel tile's ground character, a value per sample in each channel (whole numbers; NONE16 or NONE8 is none). */
export interface GroundCharacterTile {
  key: SurfaceTile["key"];
  samples: number;
  spacing_m: number;
  channels: Record<string, Uint16Array | Uint8Array>;
}

/** A packed tile as the read sends it: each channel base64 of its little-endian values, or on the binary lane (OT2) its typed array. */
export interface PackedGroundTile {
  key: SurfaceTile["key"];
  samples: number;
  spacing_m: number;
  packed: Record<string, string | Uint8Array | Uint16Array | Int32Array | Uint32Array>;
}

function fromBase64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Unpack the read's tiles (a channel the read did not send is left out). */
export function unpackGroundTiles(tiles: readonly PackedGroundTile[]): GroundCharacterTile[] {
  return tiles.map((t) => {
    const channels: Record<string, Uint16Array | Uint8Array> = {};
    for (const [name, bytes] of CHARACTER_CHANNELS) {
      const s = t.packed[name];
      if (s === undefined) continue;
      if (typeof s !== "string") {
        if (s.BYTES_PER_ELEMENT !== bytes || s instanceof Int32Array || s instanceof Uint32Array) throw new Error(`ground channel ${name} came ${s.BYTES_PER_ELEMENT} bytes wide, not ${bytes}`);
        channels[name] = s;
        continue;
      }
      const b = fromBase64(s);
      if (bytes === 1) channels[name] = b;
      else {
        const v = new Uint16Array(b.length >> 1);
        for (let i = 0; i < v.length; i++) v[i] = b[2 * i]! | (b[2 * i + 1]! << 8);
        channels[name] = v;
      }
    }
    return { key: t.key, samples: t.samples, spacing_m: t.spacing_m, channels };
  });
}

/** One placed landform, as the read sends it (landforms.rs `Placed`; the fields the stamp needs). */
export interface Landform {
  row: string;
  shape: string;
  lat_deg: number;
  lon_deg: number;
  /** Across, m. */
  size_m: number;
  /** Peak height above the ground, m; negative for pits and channels. */
  height_m: number;
  /** Radians from east, counter-clockwise (in the site's frame). */
  facing_rad: number;
  /** Its cell: face, level, i, j (with the row, its id). */
  cell?: number[];
  /** Rock with true faces, where its sides are too steep for a height map (ground-standing.ts draws it). */
  solid?: import("./ground-standing.ts").LandformSolid | null;
}

/** The shared shape library (landforms.rs SHAPES, same order). */
export const LANDFORM_SHAPES = ["cone", "shield", "dome", "bowl", "pit", "step", "ridge", "flat-top", "tower", "trench", "channel", "fan", "mound", "ring"] as const;

function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * A shape's height fraction at `x` half-sizes along its facing and `y` across (landforms.rs `profile`, the same sums;
 * an unknown shape draws nothing). Every shape is zero beyond one half-size in both directions.
 */
export function landformProfile(shape: number, x: number, y: number): number {
  const r = Math.sqrt(x * x + y * y);
  const along = (w: number) => (Math.abs(y) <= 1 ? w : 0);
  switch (shape) {
    case 0:
      return Math.max(0, 1 - r);
    case 1:
    case 3:
      return Math.max(0, 1 - r * r);
    case 2:
      return Math.sqrt(Math.max(0, 1 - r * r));
    case 4: {
      const r2 = r * r;
      return Math.max(0, 1 - r2 * r2);
    }
    case 5:
      return along(0.5 * (1 - Math.tanh(x / 0.1))) * (1 - smooth(0.8, 1, Math.abs(x)));
    case 6:
    case 9:
      return along(Math.max(0, 1 - Math.abs(x) / 0.2));
    case 10:
      return along(Math.max(0, 1 - (x / 0.1) * (x / 0.1)));
    case 7:
      return 1 - smooth(0.7, 0.8, r);
    case 8: {
      const r2 = r * r;
      const r4 = r2 * r2;
      return Math.max(0, 1 - r4 * r4);
    }
    case 11:
      return x >= 0 ? Math.max(0, 1 - r) : 0;
    case 12:
      return Math.exp(-3 * r * r) * (1 - smooth(0.8, 1, r));
    case 13: {
      const d = (r - 0.8) / 0.15;
      return Math.exp(-d * d) * (1 - smooth(0.9, 1, r));
    }
    default:
      return 0;
  }
}

/** A level starts drawing a feature once it has this many nodes across it, and draws it whole at twice that. */
export const LANDFORM_RESOLVE_NODES = 3;

interface Stamp {
  /** Centre in level-0 node units. */
  cx: number;
  cy: number;
  /** Level-0 node offset to local metres: [dxdi, dxdj, dydi, dydj]. */
  J: [number, number, number, number];
  cos: number;
  sin: number;
  half: number;
  size: number;
  height: number;
  shape: number;
  /** Reach in level-0 node units (half a bounding square). */
  reach: number;
  /**
   * A landform the kernel stamped into its own heights (GU3b, `stamped`): the kernel's samples already hold it, so the
   * drawn ground adds only what they miss, its exact shape less the shape its samples make when the levels below
   * interpolate them (Catmull-Rom on the level-0 nodes, as each level is made from the one above): a cone keeps its
   * point and a scarp its edge.
   */
  residual: boolean;
}

/** Catmull-Rom weights at t of the four nodes -1, 0, 1, 2 (the levels' own interpolation, ground-clipmap.ts). */
function crWeights(t: number): [number, number, number, number] {
  const t2 = t * t;
  const t3 = t2 * t;
  return [(-t3 + 2 * t2 - t) / 2, (3 * t3 - 5 * t2 + 2) / 2, (-3 * t3 + 4 * t2 + t) / 2, (t3 - t2) / 2];
}

/**
 * The stamps of a site's landforms in a clipmap's node units. `toNode` takes a direction to level-0 node units on the
 * site's face; `localOf` a point in those units to local metres. A level's stamp at a node is the sum over the
 * features it resolves, added in the features' own order (so the sum is the same whichever rectangle asked).
 */
export class LandformStamps {
  readonly stamps: Stamp[] = [];
  /** Feature indices by level-0 node cell. */
  private cells = new Map<number, number[]>();

  constructor(landforms: readonly Landform[], toNode: (d: [number, number, number]) => [number, number], localOf: (px: number, py: number) => [number, number], stamped: readonly Landform[] = []) {
    for (const [f, residual] of [...landforms.map((f) => [f, false] as const), ...stamped.map((f) => [f, true] as const)]) {
      const shape = (LANDFORM_SHAPES as readonly string[]).indexOf(f.shape);
      if (shape < 0 || !(f.size_m > 0) || !Number.isFinite(f.height_m) || f.height_m === 0) continue;
      const la = (f.lat_deg * Math.PI) / 180;
      const lo = (f.lon_deg * Math.PI) / 180;
      const [cx, cy] = toNode([Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]);
      const a = localOf(cx + 0.5, cy);
      const b = localOf(cx - 0.5, cy);
      const c = localOf(cx, cy + 0.5);
      const d = localOf(cx, cy - 0.5);
      const J: [number, number, number, number] = [a[0] - b[0], c[0] - d[0], a[1] - b[1], c[1] - d[1]];
      const perNode = Math.min(Math.hypot(J[0], J[2]), Math.hypot(J[1], J[3]));
      const half = f.size_m / 2;
      // A residual reaches two nodes further: the interpolation of its samples spreads that far.
      const reach = (half * Math.SQRT2) / perNode + (residual ? 2 : 0) + 1e-9;
      const s = this.stamps.length;
      if (residual) this.residuals++;
      this.stamps.push({ cx, cy, J, cos: Math.cos(f.facing_rad), sin: Math.sin(f.facing_rad), half, size: f.size_m, height: f.height_m, shape, reach, residual });
      for (let j = Math.floor(cy - reach); j <= Math.floor(cy + reach); j++)
        for (let i = Math.floor(cx - reach); i <= Math.floor(cx + reach); i++) {
          const key = cellKey(i, j);
          const list = this.cells.get(key);
          if (list) list.push(s);
          else this.cells.set(key, [s]);
        }
    }
  }

  /** How many of the stamps are the kernel's own, drawn sharp (`residual`). */
  residuals = 0;

  /** The site's landforms below the fact floor (not counting the kernel's own, drawn sharp). */
  get count(): number {
    return this.stamps.length - this.residuals;
  }

  /** A stamp's exact height at an offset from its centre in level-0 node units. */
  private exact(f: Stamp, dx: number, dy: number): number {
    const [a, b, c, d] = f.J;
    const mx = a * dx + b * dy;
    const my = c * dx + d * dy;
    return landformProfile(f.shape, (mx * f.cos + my * f.sin) / f.half, (-mx * f.sin + my * f.cos) / f.half);
  }

  /** What a residual stamp adds at level-0 node (x, y): its exact shape less its samples' interpolation there. */
  private residualAt(f: Stamp, x: number, y: number): number {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const wx = crWeights(x - ix);
    const wy = crWeights(y - iy);
    let sampled = 0;
    for (let q = 0; q < 4; q++) {
      if (wy[q] === 0) continue;
      let row = 0;
      for (let p = 0; p < 4; p++) if (wx[p] !== 0) row += wx[p]! * this.exact(f, ix - 1 + p - f.cx, iy - 1 + q - f.cy);
      sampled += wy[q]! * row;
    }
    return this.exact(f, x - f.cx, y - f.cy) - sampled;
  }

  /** How much of a feature `size_m` across a level of spacing `spacing_m` draws: 0 below three nodes across, whole from six. */
  static weight(size_m: number, spacing_m: number): number {
    const nodes = size_m / spacing_m;
    return Math.min(1, Math.max(0, (nodes - LANDFORM_RESOLVE_NODES) / LANDFORM_RESOLVE_NODES));
  }

  /**
   * Write level k's stamps over a rectangle of its nodes (inclusive, level-k node numbers) into a toroidal array of
   * `n` a side: each node set to the sum of the features it lies in. Returns the nodes any feature touched.
   */
  stamp(out: Float32Array, n: number, k: number, spacing_m: number, x0: number, y0: number, x1: number, y1: number): number {
    for (let j = y0; j <= y1; j++) {
      const row = mod(j, n) * n;
      for (let i = x0; i <= x1; i++) out[row + mod(i, n)] = 0;
    }
    if (!this.stamps.length) return 0;
    const sc = 2 ** k;
    const seen = new Set<number>();
    for (let cj = Math.floor(y0 / sc); cj <= Math.floor(y1 / sc); cj++)
      for (let ci = Math.floor(x0 / sc); ci <= Math.floor(x1 / sc); ci++) for (const s of this.cells.get(cellKey(ci, cj)) ?? []) seen.add(s);
    const list = [...seen].sort((a, b) => a - b);
    let touched = 0;
    for (const s of list) {
      const f = this.stamps[s]!;
      // The kernel's own stamps are in its samples already: below them, all of what the samples miss.
      const w = f.residual ? 1 : LandformStamps.weight(f.size, spacing_m);
      if (!(w > 0)) continue;
      const hw = f.height * w;
      const i0 = Math.max(x0, Math.ceil((f.cx - f.reach) * sc));
      const i1 = Math.min(x1, Math.floor((f.cx + f.reach) * sc));
      const j0 = Math.max(y0, Math.ceil((f.cy - f.reach) * sc));
      const j1 = Math.min(y1, Math.floor((f.cy + f.reach) * sc));
      const [a, b, c, d] = f.J;
      for (let j = j0; j <= j1; j++) {
        const dy = j / sc - f.cy;
        const row = mod(j, n) * n;
        for (let i = i0; i <= i1; i++) {
          const dx = i / sc - f.cx;
          const mx = a * dx + b * dy;
          const my = c * dx + d * dy;
          const v = f.residual ? this.residualAt(f, i / sc, j / sc) : landformProfile(f.shape, (mx * f.cos + my * f.sin) / f.half, (-mx * f.sin + my * f.cos) / f.half);
          if (v !== 0) {
            const q = row + mod(i, n);
            out[q] = out[q]! + hw * v;
            touched++;
          }
        }
      }
    }
    return touched;
  }
}

const mod = (a: number, n: number) => ((a % n) + n) % n;
const cellKey = (i: number, j: number) => (j + 1048576) * 2097152 + (i + 1048576);
