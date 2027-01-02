// The kernel's rivers on the baked ground (GU3c's site read, ground design 4.2): each river a line of vertices in
// downstream order, with the water's surface, the channel the bankfull flow cut, the speed and the heading.
//
// Two things are drawn from it, both kernel facts:
// - The channel carved into what each level draws: a parabolic bed from the bankfull depth below the bankfull top
//   at the centre to that top at the channel's edge, and banks rising from there at a set slope until they meet
//   the ground. Like the landform stamps it sits in each level's stamp array, so the bake never reads it; a level
//   carves a channel once it has a few nodes across it, deepening over the next doubling.
// - The water: a ribbon at the water's surface, its width the water's width now, marked wet so the sea's shading
//   draws it, carrying the heading and speed (its ripples are carried downstream) and a froth share from the flow's
//   Froude number. A frozen river is a white ribbon of ice; a dry bed has no ribbon, only its channel.
import type { LiquidOptics } from "../../ui-contract/src/index.ts";
import { curveDrop, groundColours } from "./surface-patch.ts";
import { LANDFORM_RESOLVE_NODES } from "./ground-landforms.ts";

export interface RiverVertex {
  lat_deg: number;
  lon_deg: number;
  /** Water surface on the tiles' datum, m (a frozen river's ice top; a dry bed's floor). */
  z_m: number;
  /** The floor ground at the line, m. */
  bank_m: number;
  /** The water now, m. */
  width_m: number;
  depth_m: number;
  /** The channel the bankfull flow cut, m (what is carved). */
  channel_width_m: number;
  channel_depth_m: number;
  speed_m_s: number;
  /** Downstream, radians anticlockwise from east. */
  heading_rad: number;
  discharge_m3_s?: number;
  channel_discharge_m3_s?: number;
  bed_grain_m?: number;
  bed_moving?: boolean;
}

export interface River {
  id: number;
  joins?: number;
  state: "flowing" | "frozen" | "dry" | string;
  style: string;
  liquid?: string;
  dry_for_myr?: number;
  slope: number;
  vertices: RiverVertex[];
}

/**
 * How steeply a channel's banks rise from its bankfull edge to the ground, rise over run. A picture choice (fudge
 * register "Baked ground: river bank slope"): the kernel gives the channel's width and depth, not its banks' shape.
 */
export const RIVER_BANK_SLOPE = 0.5;

/**
 * The froth share of a river's surface by its Froude number Fr = v / √(g d): none in calm (subcritical) flow, rising
 * through Fr 0.6 to 1.2 to this share, where the flow breaks into standing waves and white water. The threshold is
 * hydraulics (flow turns supercritical at Fr 1); the share is a picture choice (fudge register "Baked ground: river
 * froth").
 */
export const RIVER_FROTH_MAX = 0.4;

export function riverFroth(speed_m_s: number, depth_m: number, gravity_m_s2: number): number {
  if (!(speed_m_s > 0) || !(depth_m > 0) || !(gravity_m_s2 > 0)) return 0;
  const fr = speed_m_s / Math.sqrt(gravity_m_s2 * depth_m);
  const t = Math.min(1, Math.max(0, (fr - 0.6) / 0.6));
  return RIVER_FROTH_MAX * t * t * (3 - 2 * t);
}

/** Ice's reflectance for a frozen river's ribbon (fresh lake ice, about 0.6; a stand-in until GU4's materials). */
const ICE_ALBEDO = 0.6;

interface Seg {
  /** Start in level-0 node units, and node offset to local metres there. */
  ax: number;
  ay: number;
  J: [number, number, number, number];
  /** End relative to the start, m. */
  bx: number;
  by: number;
  len2: number;
  /** Bed at the centre (z − depth), bankfull depth, bankfull width, at each end. */
  bed: [number, number];
  D: [number, number];
  W: [number, number];
  /** Reach in level-0 node units round the segment's box. */
  reach: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The channels as carves in a clipmap's node units (`toNode`, `localOf` as for the landform stamps). */
export class RiverCarves {
  readonly segs: Seg[] = [];
  private cells = new Map<number, number[]>();

  constructor(rivers: readonly River[], toNode: (d: [number, number, number]) => [number, number], localOf: (px: number, py: number) => [number, number]) {
    for (const r of rivers) {
      const vs = r.vertices;
      const nodes = vs.map((v) => {
        const la = (v.lat_deg * Math.PI) / 180;
        const lo = (v.lon_deg * Math.PI) / 180;
        return toNode([Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]);
      });
      for (let i = 0; i + 1 < vs.length; i++) {
        const a = vs[i]!;
        const b = vs[i + 1]!;
        if (!(a.channel_width_m > 0 && b.channel_width_m > 0)) continue;
        const [ax, ay] = nodes[i]!;
        const [bxn, byn] = nodes[i + 1]!;
        const p = localOf(ax + 0.5, ay);
        const m = localOf(ax - 0.5, ay);
        const q = localOf(ax, ay + 0.5);
        const s = localOf(ax, ay - 0.5);
        const J: [number, number, number, number] = [p[0] - m[0], q[0] - s[0], p[1] - m[1], q[1] - s[1]];
        const bx = J[0] * (bxn - ax) + J[1] * (byn - ay);
        const by = J[2] * (bxn - ax) + J[3] * (byn - ay);
        const bed: [number, number] = [a.z_m - a.depth_m, b.z_m - b.depth_m];
        const D: [number, number] = [Math.max(0, a.channel_depth_m), Math.max(0, b.channel_depth_m)];
        const W: [number, number] = [a.channel_width_m, b.channel_width_m];
        // The banks reach out until they climb from the bankfull top back to the ground (the floor at the line).
        const climb = Math.max(0, a.bank_m - (bed[0] + D[0]), b.bank_m - (bed[1] + D[1]));
        const reachM = Math.max(W[0], W[1]) / 2 + (climb + Math.max(D[0], D[1])) / RIVER_BANK_SLOPE + 1;
        const perNode = Math.min(Math.hypot(J[0], J[2]), Math.hypot(J[1], J[3]));
        const reach = reachM / perNode;
        const seg: Seg = { ax, ay, J, bx, by, len2: bx * bx + by * by, bed, D, W, reach, x0: Math.min(ax, bxn) - reach, y0: Math.min(ay, byn) - reach, x1: Math.max(ax, bxn) + reach, y1: Math.max(ay, byn) + reach };
        const k = this.segs.length;
        this.segs.push(seg);
        for (let j = Math.floor(seg.y0); j <= Math.floor(seg.y1); j++)
          for (let ii = Math.floor(seg.x0); ii <= Math.floor(seg.x1); ii++) {
            const key = cellKey(ii, j);
            const list = this.cells.get(key);
            if (list) list.push(k);
            else this.cells.set(key, [k]);
          }
      }
    }
  }

  get count(): number {
    return this.segs.length;
  }

  /** The highest a segment lets the ground stand at a node offset (level-0 node units from its start), m; Infinity outside its reach. */
  private allowed(g: Seg, dx: number, dy: number): { z: number; w: number } {
    const [a, b, c, d] = g.J;
    const mx = a * dx + b * dy;
    const my = c * dx + d * dy;
    const t = g.len2 > 0 ? Math.min(1, Math.max(0, (mx * g.bx + my * g.by) / g.len2)) : 0;
    const ex = mx - t * g.bx;
    const ey = my - t * g.by;
    const dist = Math.sqrt(ex * ex + ey * ey);
    const bed = g.bed[0] + t * (g.bed[1] - g.bed[0]);
    const D = g.D[0] + t * (g.D[1] - g.D[0]);
    const W = g.W[0] + t * (g.W[1] - g.W[0]);
    const half = W / 2;
    const z = dist <= half ? bed + D * (dist / half) * (dist / half) : bed + D + (dist - half) * RIVER_BANK_SLOPE;
    return { z, w: W };
  }

  /**
   * Carve level k's rectangle (inclusive, level-k node numbers): each node's drawn height (`h` plus what `lf` already
   * holds) is lowered to the lowest a channel allows there, scaled by how well the level resolves the channel.
   */
  carve(h: Float64Array, lf: Float32Array, n: number, k: number, spacing_m: number, x0: number, y0: number, x1: number, y1: number): number {
    if (!this.segs.length) return 0;
    const sc = 2 ** k;
    const seen = new Set<number>();
    for (let cj = Math.floor(y0 / sc); cj <= Math.floor(y1 / sc); cj++)
      for (let ci = Math.floor(x0 / sc); ci <= Math.floor(x1 / sc); ci++) for (const s of this.cells.get(cellKey(ci, cj)) ?? []) seen.add(s);
    if (!seen.size) return 0;
    const list = [...seen].sort((a, b) => a - b).map((s) => this.segs[s]!);
    let touched = 0;
    for (let j = y0; j <= y1; j++) {
      const py = j / sc;
      const row = mod(j, n) * n;
      for (let i = x0; i <= x1; i++) {
        const px = i / sc;
        let low = Infinity;
        let w = 0;
        for (const g of list) {
          if (px < g.x0 || px > g.x1 || py < g.y0 || py > g.y1) continue;
          const r = this.allowed(g, px - g.ax, py - g.ay);
          if (r.z < low) ((low = r.z), (w = r.w));
        }
        if (low === Infinity) continue;
        const q = row + mod(i, n);
        const ground = h[q]! + lf[q]!;
        if (low >= ground) continue;
        const nodes = w / spacing_m;
        const weight = Math.min(1, Math.max(0, (nodes - LANDFORM_RESOLVE_NODES) / LANDFORM_RESOLVE_NODES));
        if (!(weight > 0)) continue;
        lf[q] = lf[q]! + (low - ground) * weight;
        touched++;
      }
    }
    return touched;
  }
}

/** A mesh in gpu-surface's form (SurfaceMesh with the river's own attributes). */
export interface RiverMesh {
  key: string;
  positions: Float32Array;
  albedo: Float32Array;
  chart: Float32Array;
  kernel_z: Float32Array;
  wet: Float32Array;
  depth: Float32Array;
  floor: Float32Array;
  flow: Float32Array;
  froth: Float32Array;
  indices: Uint32Array;
  layer: number;
}

/**
 * The water of the site's rivers as ribbons in the site's frame (`local` takes a direction to m east, north). Flowing
 * rivers are wet, carrying heading and speed; frozen ones are dry white ice; dry beds draw nothing. Null: no ribbon.
 */
export function riverMesh(rivers: readonly River[], local: (d: [number, number, number]) => [number, number], radius_m: number, gravity_m_s2: number, optics?: LiquidOptics): RiverMesh | null {
  const pos: number[] = [];
  const alb: number[] = [];
  const chart: number[] = [];
  const kz: number[] = [];
  const wet: number[] = [];
  const depth: number[] = [];
  const floor: number[] = [];
  const flow: number[] = [];
  const froth: number[] = [];
  const idx: number[] = [];
  for (const r of rivers) {
    if (r.state !== "flowing" && r.state !== "frozen") continue;
    const liquid = r.state === "flowing";
    // The world's liquid optics colour a river of that liquid; a river of another (or of one the sheet lacks) runs clear.
    const own = optics && (!r.liquid || !optics.liquid || r.liquid === optics.liquid) ? optics : undefined;
    const pts = r.vertices.map((v) => {
      const la = (v.lat_deg * Math.PI) / 180;
      const lo = (v.lon_deg * Math.PI) / 180;
      return local([Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]);
    });
    let prev = -1;
    for (let i = 0; i < r.vertices.length; i++) {
      const v = r.vertices[i]!;
      if (!(v.width_m > 0)) {
        prev = -1;
        continue;
      }
      // Across the line: from the neighbours' positions (the polyline's own direction), else the heading.
      const a = pts[Math.max(0, i - 1)]!;
      const b = pts[Math.min(pts.length - 1, i + 1)]!;
      let tx = b[0] - a[0];
      let ty = b[1] - a[1];
      const tl = Math.hypot(tx, ty);
      if (tl > 0) ((tx /= tl), (ty /= tl));
      else ((tx = Math.cos(v.heading_rad)), (ty = Math.sin(v.heading_rad)));
      // A little wider than the water, so the drawn banks, not the ribbon's edge, make the shore.
      const half = 0.55 * v.width_m;
      const [x, y] = pts[i]!;
      const base = pos.length / 3;
      for (const s of [-1, 1]) {
        const px = x - s * ty * half;
        const py = y + s * tx * half;
        pos.push(px, py, v.z_m - curveDrop(Math.hypot(px, py), radius_m));
        kz.push(v.z_m);
        const c = groundColours({ z: v.z_m, cover: liquid ? 1 : 0, material: 3, albedo: liquid ? 0.1 : ICE_ALBEDO, depth: liquid ? v.depth_m : 0, ...(liquid && own ? { liquid: own } : {}) });
        alb.push(...(liquid ? c.albedo : [ICE_ALBEDO, ICE_ALBEDO, ICE_ALBEDO]));
        chart.push(...c.chart);
        wet.push(liquid ? 1 : 0);
        depth.push(liquid ? v.depth_m : 0);
        floor.push(0.1);
        flow.push(liquid ? Math.cos(v.heading_rad) : 0, liquid ? Math.sin(v.heading_rad) : 0, liquid ? v.speed_m_s : 0);
        froth.push(liquid ? riverFroth(v.speed_m_s, v.depth_m, gravity_m_s2) : 0);
      }
      // Wound to face the sky: the ground's materials draw one side only.
      if (prev >= 0) idx.push(prev, base, prev + 1, prev + 1, base, base + 1);
      prev = base;
    }
  }
  if (!idx.length) return null;
  return {
    key: "rivers",
    positions: Float32Array.from(pos),
    albedo: Float32Array.from(alb),
    chart: Float32Array.from(chart),
    kernel_z: Float32Array.from(kz),
    wet: Float32Array.from(wet),
    depth: Float32Array.from(depth),
    floor: Float32Array.from(floor),
    flow: Float32Array.from(flow),
    froth: Float32Array.from(froth),
    indices: Uint32Array.from(idx),
    layer: 2,
  };
}

/** Cells the rivers' stretches are kept by, m, and the most of them one stretch is laid in; a longer one is asked every time. */
const WATER_CELL_M = 500;
const WATER_CELLS = 400;

/**
 * The water's surface at a local point (m east, north) that lies on a flowing or frozen river's water, else NaN: the walk
 * stands on it, not on the bed. The rivers are laid in the site's plane once and only those close by are asked: the view
 * asks thousands of points a picture, and laying every river again for each took most of the page's time (22 of 38 ms,
 * RTX 4070 in the jungle, 2 Jan 2027).
 */
export function riverWaterAt(rivers: readonly River[], local: (d: [number, number, number]) => [number, number]): (x: number, y: number) => number {
  interface Stretch { ax: number; ay: number; bx: number; by: number; a: RiverVertex; b: RiverVertex }
  const cells = new Map<number, Stretch[]>();
  const long: Stretch[] = [];
  const cell = (m: number): number => Math.floor(m / WATER_CELL_M);
  for (const r of rivers) {
    if (r.state !== "flowing" && r.state !== "frozen") continue;
    const at = r.vertices.map((v) => {
      const la = (v.lat_deg * Math.PI) / 180;
      const lo = (v.lon_deg * Math.PI) / 180;
      return local([Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]);
    });
    for (let i = 0; i + 1 < at.length; i++) {
      const [[ax, ay], [qx, qy], a, b] = [at[i]!, at[i + 1]!, r.vertices[i]!, r.vertices[i + 1]!];
      const half = Math.max(a.width_m, b.width_m) / 2;
      if (!(half >= 0)) continue;
      const s: Stretch = { ax, ay, bx: qx - ax, by: qy - ay, a, b };
      const [x0, x1, y0, y1] = [cell(Math.min(ax, qx) - half), cell(Math.max(ax, qx) + half), cell(Math.min(ay, qy) - half), cell(Math.max(ay, qy) + half)];
      if (!((x1 - x0 + 1) * (y1 - y0 + 1) <= WATER_CELLS) || Math.max(-x0, x1, -y0, y1) > 1e6) {
        long.push(s);
        continue;
      }
      for (let cy = y0; cy <= y1; cy++)
        for (let cx = x0; cx <= x1; cx++) {
          const had = cells.get(cellKey(cx, cy));
          if (had) had.push(s);
          else cells.set(cellKey(cx, cy), [s]);
        }
    }
  }
  return (x, y) => {
    let best = Number.NaN;
    const ask = (s: Stretch): void => {
      const l2 = s.bx * s.bx + s.by * s.by;
      const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - s.ax) * s.bx + (y - s.ay) * s.by) / l2)) : 0;
      const d = Math.hypot(x - s.ax - t * s.bx, y - s.ay - t * s.by);
      if (d > (s.a.width_m + t * (s.b.width_m - s.a.width_m)) / 2) return;
      const z = s.a.z_m + t * (s.b.z_m - s.a.z_m);
      if (!(z <= best)) best = z;
    };
    const near = Math.abs(x) < 1e6 * WATER_CELL_M && Math.abs(y) < 1e6 * WATER_CELL_M ? cells.get(cellKey(cell(x), cell(y))) : undefined;
    if (near) for (const s of near) ask(s);
    for (const s of long) ask(s);
    return best;
  };
}

const mod = (a: number, n: number) => ((a % n) + n) % n;
const cellKey = (i: number, j: number) => (j + 1048576) * 2097152 + (i + 1048576);
