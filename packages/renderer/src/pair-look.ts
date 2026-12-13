// GP5: a close pair of stars in True, drawn from the kernel's flow read (op `pair_now` or `pair_flow`): each star's
// surface drawn out by its partner (its Roche shape, dimmer where its pull is weaker), the stream of gas from the
// inner Lagrange point, and the disc it feeds. Any pair, a hand-placed one included: the shapes and flows are the
// kernel's from the pair's own state, never a kind of pair.
import { thermalColour } from "../../ui-contract/src/index.ts";
import type { Vec3 } from "./frames.ts";
import { hexLinear } from "./comet.ts";

/** A star's surface in its pair (sse-time flow.rs `RocheShape`): rows from the pole, `lon` radii each, starting toward
 * the partner (+x) and turning the way the orbit turns (+y), in units of the separation. */
export interface RocheShapeRead {
  lat: number;
  lon: number;
  radii: number[];
  equivalent: number;
  fill: number;
  /** Each point's pull over the pole's. */
  gravity?: number[];
}

export interface DiscRead {
  inner_au: number;
  outer_au: number;
  hottest_k: number;
  rim_k: number;
}

export interface StreamRead {
  donor: string;
  fed: string;
  rate_msun_yr: number;
  /** In the stream's frame: the fed star at the origin, the donor along +x, the orbit turning toward +y; au. */
  points_au: [number, number][];
  /** Its width where it leaves L1 (sound speed over the orbit's angular speed), au, when the giver's temperature is known. */
  width_au?: number;
  /** Where it strikes the disc or the fed star, in the same frame. */
  hot_spot?: { on: string; at_au: [number, number]; speed_kms: number; luminosity_w: number; /** Its power over the stream's cross-section, as a glowing surface (kernel). */ temperature_k?: number };
  disc?: DiscRead;
}

/** One pair's flow (sse-time flow.rs `PairFlow`), as much of it as the drawing uses. */
export interface PairFlowRead {
  a: string;
  b: string;
  separation_au: number;
  fill: [number, number];
  stream?: StreamRead;
  shapes?: [RocheShapeRead | null, RocheShapeRead | null];
}

/**
 * Gravity darkening's exponent β (flux goes as pull^(4β)): a star with a radiative envelope follows von Zeipel (1924,
 * β = 0.25), one with a convective envelope Lucy (1967, β = 0.08). The envelope is read from the surface temperature,
 * the line near 7,000 K where the outer convection zone vanishes (fudge register F-GP5: a line, not the envelope's own
 * structure).
 */
export function darkeningExponent(teff_k: number): number {
  return teff_k >= 7000 ? 0.25 : 0.08;
}

/** The star's surface as a mesh in its own frame (x toward its partner, z its orbit's pole), in units of the
 * separation, with each vertex's brightness from its pull. Positions are shared at the poles' rows as they come. */
export function rocheMesh(shape: RocheShapeRead, teff_k: number): { positions: Float32Array; normals: Float32Array; index: Uint32Array; bright: Float32Array } {
  const { lat, lon } = shape;
  const n = (lat + 1) * lon;
  const positions = new Float32Array(n * 3);
  const bright = new Float32Array(n);
  const beta4 = 4 * darkeningExponent(teff_k);
  for (let i = 0; i <= lat; i++) {
    const th = (Math.PI * i) / lat;
    for (let j = 0; j < lon; j++) {
      const ph = (2 * Math.PI * j) / lon;
      const k = i * lon + j;
      const r = shape.radii[k] ?? 0;
      positions[3 * k] = r * Math.sin(th) * Math.cos(ph);
      positions[3 * k + 1] = r * Math.sin(th) * Math.sin(ph);
      positions[3 * k + 2] = r * Math.cos(th);
      const g = shape.gravity?.[k];
      bright[k] = g === undefined ? 1 : Math.max(0, g) ** beta4;
    }
  }
  const tris: number[] = [];
  for (let i = 0; i < lat; i++) {
    for (let j = 0; j < lon; j++) {
      const a = i * lon + j;
      const b = i * lon + ((j + 1) % lon);
      const c = (i + 1) * lon + j;
      const d = (i + 1) * lon + ((j + 1) % lon);
      // Facing out: round from +x toward +y is counter-clockwise seen from outside at the equator.
      if (i > 0) tris.push(a, c, b);
      if (i < lat - 1) tris.push(b, c, d);
    }
  }
  const index = Uint32Array.from(tris);
  // Normals: each vertex the sum of its triangles' (area-weighted), then made unit.
  const normals = new Float32Array(n * 3);
  for (let t = 0; t < index.length; t += 3) {
    const [p, q, r] = [index[t]!, index[t + 1]!, index[t + 2]!];
    const ux = positions[3 * q]! - positions[3 * p]!, uy = positions[3 * q + 1]! - positions[3 * p + 1]!, uz = positions[3 * q + 2]! - positions[3 * p + 2]!;
    const vx = positions[3 * r]! - positions[3 * p]!, vy = positions[3 * r + 1]! - positions[3 * p + 1]!, vz = positions[3 * r + 2]! - positions[3 * p + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const v of [p, q, r]) {
      normals[3 * v] = normals[3 * v]! + nx;
      normals[3 * v + 1] = normals[3 * v + 1]! + ny;
      normals[3 * v + 2] = normals[3 * v + 2]! + nz;
    }
  }
  for (let v = 0; v < n; v++) {
    const l = Math.hypot(normals[3 * v]!, normals[3 * v + 1]!, normals[3 * v + 2]!) || 1;
    normals[3 * v] = normals[3 * v]! / l;
    normals[3 * v + 1] = normals[3 * v + 1]! / l;
    normals[3 * v + 2] = normals[3 * v + 2]! / l;
  }
  return { positions, normals, index, bright };
}

/** A pair's frame as drawn: the fed star's (or star a's) place, the unit toward its partner, the orbit's pole, and
 * how long one separation is drawn. */
export interface PairFrame {
  at: Vec3;
  x: Vec3;
  z: Vec3;
  /** Display units per separation. */
  scale: number;
}

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** The frame from where the two stars are drawn and the orbit's pole: x from `from` toward `to`, z the pole made square
 * to it, y = z × x (the way the orbit turns). */
export function pairFrame(from: Vec3, to: Vec3, pole: Vec3): PairFrame {
  const d: Vec3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const scale = Math.hypot(d[0], d[1], d[2]);
  const x = unit(d);
  const k = pole[0] * x[0] + pole[1] * x[1] + pole[2] * x[2];
  const z = unit([pole[0] - k * x[0], pole[1] - k * x[1], pole[2] - k * x[2]]);
  return { at: from, x, z, scale };
}

/** The frame's three axes (x, y, z) as the GPU item's `frame` takes them. */
export function frameAxes(f: PairFrame): [Vec3, Vec3, Vec3] {
  return [f.x, cross(f.z, f.x), f.z];
}

/** The planck function's value at 550 nm (the eye's middle) over that of `ref_k`: a surface's visible brightness
 * against another's at the same area. */
export function visibleOver(t_k: number, ref_k: number): number {
  const c = 0.0143877735 / 550e-9;
  const b = (t: number) => 1 / Math.expm1(c / Math.max(1, t));
  return b(t_k) / b(ref_k);
}

/** The stream as points in the drawing (`f` the fed star's frame, the donor along its x). Its colour is the donor's
 * gas, drawn faint (fudge register F-GP5: the stream's brightness is a drawing's until its optical depth is read). */
export function streamLine(s: StreamRead, f: PairFrame, separation_au: number, donor_k: number): { points: Vec3[]; colour: [number, number, number]; width: number; normal: Vec3; hot?: Vec3 } {
  const y = cross(f.z, f.x);
  const k = f.scale / separation_au;
  const at = ([u, v]: [number, number]): Vec3 => [f.at[0] + (f.x[0] * u + y[0] * v) * k, f.at[1] + (f.x[1] * u + y[1] * v) * k, f.at[2] + (f.x[2] * u + y[2] * v) * k];
  const points = s.points_au.map(at);
  const c = hexLinear(thermalColour(donor_k));
  // Its width is the kernel's (sse.orbit.stream_width); without the giver's temperature it is drawn as a line.
  return { points, colour: [c[0] * 0.6, c[1] * 0.6, c[2] * 0.6], width: (s.width_au ?? 0) * k, normal: f.z, ...(s.hot_spot ? { hot: at(s.hot_spot.at_au) } : {}) };
}

/** Texels across the hot spot's picture. */
export const HOT_SPOT_TEXELS = 32;

/**
 * Where the stream strikes, as a camera-facing glow the stream's width across, at the kernel's temperature for it: its
 * colour that temperature's and its brightness its visible surface brightness over the donor's face, as the disc's
 * rings are drawn (fudge register F-GP5: its shape a soft round spot, not the shock's own). Null without a temperature
 * (no width read) or where the stream ends in a ring.
 */
export function hotSpotGlow(s: StreamRead, f: PairFrame, separation_au: number, donor_k: number): { key: string; version: number; texture: { width: number; data: Uint8ClampedArray }; rel: Vec3; radius: number } | null {
  const h = s.hot_spot;
  const t = h?.temperature_k;
  if (!h || !(t && t > 0) || !(s.width_au && s.width_au > 0)) return null;
  const y = cross(f.z, f.x);
  const k = f.scale / separation_au;
  const [u, v] = h.at_au;
  const rel: Vec3 = [f.at[0] + (f.x[0] * u + y[0] * v) * k, f.at[1] + (f.x[1] * u + y[1] * v) * k, f.at[2] + (f.x[2] * u + y[2] * v) * k];
  const c = hexLinear(thermalColour(t));
  const bright = visibleOver(t, donor_k);
  const n = HOT_SPOT_TEXELS;
  const data = new Uint8ClampedArray(n * n * 4);
  const enc = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * 2, z = ((j + 0.5) / n - 0.5) * 2;
    // A spot the stream's width across (radius half of it inside the picture's half-width of one width), soft-edged.
    const fall = Math.exp(-((x * x + z * z) / 0.25) * 2);
    const q = 4 * (j * n + i);
    for (let ch = 0; ch < 3; ch++) data[q + ch] = 255 * enc(Math.min(1, c[ch]! * bright * fall));
    data[q + 3] = 255 * enc(Math.min(1, fall));
  }
  return { key: `hot:${s.donor}>${s.fed}`, version: Math.round(t) * 1000 + Math.round(Math.min(999, bright * 100)), texture: { width: n, data }, rel, radius: s.width_au * k };
}

/** Rings drawn across a disc. */
export const DISC_RINGS = 48;

/**
 * The disc as rings of colour from its inner edge out, in the orbit's plane round the fed star: each ring at the thin
 * disc's temperature there (T ∝ r^-3/4 between the hottest ring and the rim, Shakura and Sunyaev 1973), its colour that
 * temperature's and its brightness its visible surface brightness over the donor's face (`donor_k`).
 */
export function discRings(d: DiscRead, f: PairFrame, separation_au: number, donor_k: number): { rel: Vec3; normal: Vec3; inner: number; outer: number; colours: Float32Array } {
  const k = f.scale / separation_au;
  const colours = new Float32Array(DISC_RINGS * 3);
  const r0 = Math.max(d.inner_au, 1e-12);
  for (let i = 0; i < DISC_RINGS; i++) {
    const r = r0 * (d.outer_au / r0) ** ((i + 0.5) / DISC_RINGS);
    // Between the hottest ring (49/36 of the inner edge) and the rim, the r^-3/4 law through both.
    const t = Math.min(d.hottest_k, d.rim_k * (d.outer_au / r) ** 0.75);
    const c = hexLinear(thermalColour(t));
    const s = visibleOver(t, donor_k);
    colours[3 * i] = c[0] * s;
    colours[3 * i + 1] = c[1] * s;
    colours[3 * i + 2] = c[2] * s;
  }
  return { rel: f.at, normal: f.z, inner: d.inner_au * k, outer: d.outer_au * k, colours };
}
