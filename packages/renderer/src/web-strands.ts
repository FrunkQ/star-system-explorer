// The cosmic web as what it is made of: dark matter in blue, gas in red, orange and white (V9w6; Alex, 23 Dec 2026, with
// a print of the Illustris simulation: "Can we do better at the top level?"). Not light: a map, in colours laid on it.
// Presentation only: where matter is, how crowded, how hot and how strongly it marks the light behind it are all the
// kernel's (sse-cosmos strands.rs, blocks sse.web.*).
//
// Two layers on the one light cloud (gpu-light-cloud.ts), each with a counterpart a telescope measures:
// - Dark matter: brightness is its mass along the line of sight, which is what the bending of light from behind shows.
// - Gas: brightness is its pressure along the line of sight, Compton's y, which is what the oldest light picks up crossing
//   it (the Sunyaev-Zel'dovich effect), and its colour is how hot it is.
// The two are a million times apart in kind, so each has an exposure of its own ("the lens adjusting to best visibility"):
// what the frame holds of it on average is put at a set grey.
//
// Matter is counted once: what the listed haloes hold is taken out of the parcels. Fudge register "web-strands" and "web-strands-balls".
import type { Vec3 } from "./frames.ts";
import { r200Mpc } from "./web-lenses.ts";
import { constant, type GasTable, type WebStrands } from "../../ui-contract/src/index.ts";

export const WEB_STRANDS = {
  /** Dark matter's colour by how crowded it is over the mean (log10), sRGB. */
  dark: [
    [-0.7, "#1236a8"],
    [0.4, "#2c5ae6"],
    [1.2, "#6d5cf0"],
    [2, "#c08cf2"],
    [3, "#ffd6f0"],
  ] as [number, string][],
  /** Gas's colour by its temperature (log10 K), sRGB. */
  gas: [
    [5, "#5a1208"],
    [6.2, "#a3240c"],
    [6.9, "#f25a12"],
    [7.5, "#ffa042"],
    [8.2, "#fff0d0"],
  ] as [number, string][],
  /** Gas cooler than this gives no mark worth drawing, K. */
  gas_from_k: 1e5,
  /** Haloes: shares of what they hold in nested balls, each this many times the halo's edge (R200) wide (one sigma).
   * Gas reaches out past the dark matter. */
  dark_balls: [
    [0.35, 0.2],
    [0.4, 0.6],
    [0.25, 1.7],
  ] as [number, number][],
  gas_balls: [
    [0.35, 0.35],
    [0.4, 1.1],
    [0.25, 2.4],
  ] as [number, number][],
  /** A parcel's width (one sigma) over its share of the grid's side, at the mean density, and its least and most. */
  width: 0.55,
  least: 0.2,
  most: 1.4,
  /** The narrowest a halo's balls are drawn, over the grid's side but never wider than `bead_mpc`: far finer than the
   * strands round it, it would be a hard dot. */
  bead: { dark: 0.16, gas: 0.45 },
  bead_mpc: 0.6,
  /** The picture is a soft slice about the middle, this share of the cube's side deep (one sigma): the whole depth laid on
   * itself hides every strand. No deeper than `slice_mpc`, about a big void, or strands lie over each other again. */
  slice: 0.1,
  slice_mpc: 20,
  /** The cube's faces fade over this share of its side. */
  edge: 0.1,
  /** Where each layer's average over the frame is put (0.18 is middle grey), and the print's stretch (finish.ts). */
  grey: { dark: 0.3, gas: 0.09 },
  stretch: 0.08,
};

/** Where life is likelier (the HUD's Life) over dark matter and gas: a green mist wherever planets safe from supernovae
 * are many, gathered in cells this wide, and a brighter core on each galaxy that holds them. A mark, not light. */
export const WEB_LIFE = { colour: "#4dff9a", cell_mpc: 5, mist: 0.9, core_mpc: 0.9, grey: 0.09 };

export const WEB_STRANDS_REFS = ["Vogelsberger et al. 2014, MNRAS 444, 1518: the Illustris simulation, whose prints lay dark matter in blue and gas in orange"];

/** A layer ready for the GPU and its meter: emitters as gpu-light-cloud.ts takes them, `rgb` the colour times the column
 * through each one's middle over 4 pi (Suns, or square megaparsecs of mark, per square megaparsec). */
export interface StrandLayer {
  at: Float32Array;
  sigma: Float32Array;
  rgb: Float32Array;
  /** What each holds: Suns, or square megaparsecs of mark. */
  holds: Float32Array;
}
export interface StrandCloud {
  dark: StrandLayer;
  gas: StrandLayer;
  parcels: number;
  haloes: number;
  /** The share of the cube's matter in the listed haloes. */
  halo_share: number;
}

const lin = (hex: string): Vec3 => [1, 3, 5].map((i) => {
  const c = parseInt(hex.slice(i, i + 2), 16) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}) as unknown as Vec3;

/** A colour ramp read at x, linear RGB. */
function ramp(stops: readonly [number, string][]): (x: number) => Vec3 {
  const at = stops.map(([x, h]) => [x, lin(h)] as const);
  return (x) => {
    let i = 0;
    while (i < at.length - 2 && x > at[i + 1]![0]) i++;
    const [a, b] = [at[i]!, at[i + 1]!];
    const f = Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0])));
    return [0, 1, 2].map((k) => a[1][k]! + (b[1][k]! - a[1][k]!) * f) as unknown as Vec3;
  };
}

/** A gas table read at `x` (log10): temperature (log10 K) and mark (m2 a Sun), by their logarithms. */
export function readGas(t: GasTable, x: number): { log_k: number; mark_m2: number } {
  const u = Math.max(0, Math.min(t.temperature_k.length - 1.001, (x - t.from) / t.step));
  const i = Math.floor(u);
  const mix = (v: number[]) => Math.log10(v[i]!) + (Math.log10(v[i + 1]!) - Math.log10(v[i]!)) * (u - i);
  return { log_k: mix(t.temperature_k), mark_m2: 10 ** mix(t.mark_m2) };
}

class Laying {
  at: Float32Array;
  sigma: Float32Array;
  rgb: Float32Array;
  holds: Float32Array;
  n = 0;
  constructor(most: number) {
    this.at = new Float32Array(3 * most);
    this.sigma = new Float32Array(most);
    this.rgb = new Float32Array(3 * most);
    this.holds = new Float32Array(most);
  }
  put(x: number, y: number, z: number, sigma: number, holds: number, c: Vec3) {
    const i = this.n++;
    this.at[3 * i] = x;
    this.at[3 * i + 1] = y;
    this.at[3 * i + 2] = z;
    this.sigma[i] = sigma;
    this.holds[i] = holds;
    // The column through its middle over 4 pi: the light cloud's own rule for what fills an emitter.
    const k = holds / (8 * Math.PI * Math.PI * sigma * sigma);
    for (let q = 0; q < 3; q++) this.rgb[3 * i + q] = c[q]! * k;
  }
  done(): StrandLayer {
    const n = this.n;
    return { at: this.at.slice(0, 3 * n), sigma: this.sigma.slice(0, n), rgb: this.rgb.slice(0, 3 * n), holds: this.holds.slice(0, n) };
  }
}

/** A square megaparsec, square metres. */
const MPC2 = (1e6 * constant("pc")) ** 2;

/** The two layers of a cube of strands and the haloes on them, about the cube's centre in Mpc times `shrink`. */
export function strandCloud(s: WebStrands, haloes: readonly { position: readonly number[]; halo_msun: number }[], shrink = 1): StrandCloud {
  const n = s.crowding.length;
  const half = s.extent / 2;
  const cell = s.extent / s.n;
  const soft = WEB_STRANDS.edge * s.extent;
  // How much of what is at a place is drawn: all but near the faces, so the cube has no edge to see.
  const inside = (x: number, y: number, z: number) => {
    let w = 1;
    for (const c of [x, y, z]) {
      const f = Math.max(0, Math.min(1, (half - Math.abs(c)) / soft));
      w *= f * f * (3 - 2 * f);
    }
    return w;
  };
  let held = 0;
  for (const h of haloes) held += h.halo_msun;
  const halo_share = Math.min(0.95, held / (s.parcel_msun * n));
  const loose = s.parcel_msun * (1 - halo_share);
  const darkShare = 1 - s.gas_share;
  const dark = new Laying(n + haloes.length * WEB_STRANDS.dark_balls.length);
  const gas = new Laying(n + haloes.length * WEB_STRANDS.gas_balls.length);
  const darkAt = ramp(WEB_STRANDS.dark);
  const gasAt = ramp(WEB_STRANDS.gas);
  // By crowding, once: colours, width and mark for each of 256 steps of its logarithm.
  const [from, decades] = s.crowding_log10;
  const steps = Array.from({ length: 257 }, (_, i) => {
    const log = from + (decades * i) / 256;
    const g = readGas(s.thin_gas, log);
    const wide = cell * Math.max(WEB_STRANDS.least, Math.min(WEB_STRANDS.most, WEB_STRANDS.width * 10 ** (-log / 3)));
    return { dark: darkAt(log), gas: gasAt(g.log_k), wide: wide * shrink, mark: g.log_k >= Math.log10(WEB_STRANDS.gas_from_k) ? (g.mark_m2 * loose * s.gas_share) / MPC2 : 0 };
  });
  const unit = s.place_span_mpc / 65535;
  let parcels = 0;
  for (let i = 0; i < n; i++) {
    const c = s.crowding[i]!;
    if (!c) continue;
    const x = s.place[3 * i]! * unit - s.place_span_mpc / 2;
    const y = s.place[3 * i + 1]! * unit - s.place_span_mpc / 2;
    const z = s.place[3 * i + 2]! * unit - s.place_span_mpc / 2;
    const w = inside(x, y, z);
    if (!(w > 0.01)) continue;
    parcels++;
    const k = steps[(c >> 8) + ((c >> 7) & 1)]!;
    dark.put(x * shrink, y * shrink, z * shrink, k.wide, loose * darkShare * w, k.dark);
    if (k.mark > 0) gas.put(x * shrink, y * shrink, z * shrink, k.wide * 1.5, k.mark * w, k.gas);
  }
  const bead = (share: number) => Math.min(share * cell, WEB_STRANDS.bead_mpc) * shrink;
  let count = 0;
  for (const h of haloes) {
    const [x, y, z] = [0, 1, 2].map((q) => h.position[q]! - s.centre[q]!) as [number, number, number];
    const w = inside(x, y, z);
    if (!(w > 0.01)) continue;
    count++;
    const edge = r200Mpc(h.halo_msun) * shrink;
    const g = readGas(s.halo_gas, Math.log10(h.halo_msun));
    const mark = (g.mark_m2 * h.halo_msun * s.gas_share) / MPC2;
    // Paler toward its core, and the heavier it is: the ramp's own end is a cluster's.
    const pale = Math.max(1, Math.min(3, 1.4 + 0.45 * (Math.log10(h.halo_msun) - 11)));
    for (const [share, wide] of WEB_STRANDS.dark_balls) dark.put(x * shrink, y * shrink, z * shrink, Math.max(wide * edge, bead(WEB_STRANDS.bead.dark)), h.halo_msun * darkShare * share * w, darkAt(pale - Math.log2(1 + wide)));
    if (g.log_k >= Math.log10(WEB_STRANDS.gas_from_k)) for (const [share, wide] of WEB_STRANDS.gas_balls) gas.put(x * shrink, y * shrink, z * shrink, Math.max(wide * edge, bead(WEB_STRANDS.bead.gas)), mark * share * w, gasAt(g.log_k - (wide > 1 ? 0.3 : 0)));
  }
  return { dark: dark.done(), gas: gas.done(), parcels, haloes: count, halo_share };
}

/** The Life mark as a third layer, by the stars whose planets are safe (Suns), about the centre of a cube `extent` Mpc
 * across, times `shrink`. */
export function lifeLayer(centre: readonly number[], extent: number, haloes: readonly { position: readonly number[]; stars_msun: number; safe_share: number }[], shrink = 1): StrandLayer {
  const cells = new Map<string, [number, number, number, number]>();
  const out = new Laying(2 * haloes.length);
  const c = lin(WEB_LIFE.colour);
  for (const h of haloes) {
    const p = [0, 1, 2].map((q) => h.position[q]! - centre[q]!) as [number, number, number];
    // Let go toward the faces, as the strands are.
    const near = Math.max(0, Math.min(1, (extent / 2 - Math.max(...p.map(Math.abs))) / (WEB_STRANDS.edge * extent)));
    const safe = h.stars_msun * h.safe_share * near;
    if (!(safe > 0)) continue;
    out.put(p[0] * shrink, p[1] * shrink, p[2] * shrink, WEB_LIFE.core_mpc * shrink, safe * (1 - WEB_LIFE.mist), c);
    const k = p.map((x) => Math.floor(x / WEB_LIFE.cell_mpc)).join();
    const at = cells.get(k) ?? [0, 0, 0, 0];
    for (let q = 0; q < 3; q++) at[q]! += p[q]! * safe;
    at[3] += safe;
    cells.set(k, at);
  }
  for (const [x, y, z, m] of cells.values()) out.put((x / m) * shrink, (y / m) * shrink, (z / m) * shrink, WEB_LIFE.cell_mpc * 0.7 * shrink, m * WEB_LIFE.mist, c);
  return out.done();
}

/** How deep the soft slice of a cube `extent` Mpc across is, one sigma, Mpc. */
export const sliceDepth = (extent: number) => Math.min(WEB_STRANDS.slice * extent, WEB_STRANDS.slice_mpc);

/** The soft slice a view shows: about `at`, across `toward` (a unit direction), `sigma` deep, the cloud's units. */
export interface Slab {
  at: Vec3;
  toward: Vec3;
  sigma: number;
}

/**
 * What a layer's meter reads: its column along the line of sight, averaged over the frame, over 4 pi (the units `rgb` is
 * in). Every `skip`th emitter is read and stands for the rest. What `fade` leaves out of the picture is left out of the
 * reading too, or the rest dims for light nobody sees.
 */
export function strandMeter(l: StrandLayer, view: { eye: Vec3; forward: Vec3; up: Vec3; fovY: number; aspect: number }, slab: Slab | null, skip = 1, fade: { centre: Vec3; radius: number; inside: number } | null = null): number {
  const { eye, forward: f, up: u } = view;
  const r: Vec3 = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
  const ty = Math.tan(view.fovY / 2);
  const tx = ty * view.aspect;
  let sum = 0;
  for (let i = 0; i < l.sigma.length; i += skip) {
    const x = l.at[3 * i]! - eye[0];
    const y = l.at[3 * i + 1]! - eye[1];
    const z = l.at[3 * i + 2]! - eye[2];
    const d = x * f[0] + y * f[1] + z * f[2];
    if (d <= 0 || Math.abs(x * r[0] + y * r[1] + z * r[2]) > d * tx || Math.abs(x * u[0] + y * u[1] + z * u[2]) > d * ty) continue;
    let w = l.holds[i]!;
    if (fade && (l.at[3 * i]! - fade.centre[0]) ** 2 + (l.at[3 * i + 1]! - fade.centre[1]) ** 2 + (l.at[3 * i + 2]! - fade.centre[2]) ** 2 < fade.radius ** 2) w *= fade.inside;
    if (slab) {
      const s = ((l.at[3 * i]! - slab.at[0]) * slab.toward[0] + (l.at[3 * i + 1]! - slab.at[1]) * slab.toward[1] + (l.at[3 * i + 2]! - slab.at[2]) * slab.toward[2]) / slab.sigma;
      w *= Math.exp(-0.5 * s * s);
    }
    sum += w / (4 * Math.PI * Math.max(x * x + y * y + z * z, l.sigma[i]! ** 2));
  }
  return (sum * skip) / (4 * Math.asin(Math.sin(Math.atan(tx)) * Math.sin(Math.atan(ty))));
}
