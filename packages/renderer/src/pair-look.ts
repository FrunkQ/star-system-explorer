// GP5: a close pair of stars in True, drawn from the kernel's flow read (op `pair_now` or `pair_flow`): each star's
// surface drawn out by its partner (its Roche shape, dimmer where its pull is weaker), the stream of gas from the
// inner Lagrange point, and the disc it feeds. Any pair, a hand-placed one included: the shapes and flows are the
// kernel's from the pair's own state, never a kind of pair.
import { constant, thermalColour } from "../../ui-contract/src/index.ts";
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
  /** GP6: each point's temperature with the feed beside it shining on it (kernel `sse.light.neighbour_heating`), K. */
  heated_k?: number[];
}

export interface DiscRead {
  inner_au: number;
  outer_au: number;
  hottest_k: number;
  rim_k: number;
  /** GP6: the thick disc and its wind, past what the disc can swallow (kernel `sse.feed.spherisation`). */
  thick?: ThickRead;
  /** GP6: the jets the feed launches (kernel `sse.outflow.jet`, `sse.outflow.jet_reach`). */
  jet?: JetRead;
}

/** GP6: a disc fed past its limit (sse-light feed.rs `Thick`): thick inside `spherisation_m`, its wind opaque out to
 * `photosphere_m`, where it shines at `photosphere_k`. */
export interface ThickRead {
  spherisation_m: number;
  wind_kg_s: number;
  wind_m_s: number;
  photosphere_m: number;
  photosphere_k: number;
  luminosity_w: number;
}

/** GP6: the jets of anything that feeds (sse-light feed.rs `FeedJet`): each beam's reach and light by sheet band (both
 * jets together), and how much brighter a beam looks at an angle to its motion (`boost`: [cos, factor], -1 to 1). */
export interface JetRead {
  launch_m: number;
  speed_m_s: number;
  lorentz: number;
  power_w: number;
  opening_rad: number;
  length_m: number;
  bubble_m: number;
  age_s: number;
  beam_bands: { band: string; power_w: number }[];
  head_bands: { band: string; power_w: number }[];
  boost: [number, number][];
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

/** Wavelengths standing for the drawing's blue, green and red, metres (index 0 red, 1 green, 2 blue). */
export const CHANNEL_M = [650e-9, 550e-9, 450e-9] as const;

/** Planck's brightness at `lambda_m` at `t_k` over that at `ref_k`. */
export function planckOver(t_k: number, ref_k: number, lambda_m: number): number {
  const c = 0.0143877735 / lambda_m;
  const b = (t: number) => 1 / Math.expm1(c / Math.max(1, t));
  return b(t_k) / b(ref_k);
}

/** The star's surface as a mesh in its own frame (x toward its partner, z its orbit's pole), in units of the
 * separation, with each vertex's light in red, green and blue over the star's own (its pull and the feed's warmth). Positions are shared at the poles' rows as they come. */
export function rocheMesh(shape: RocheShapeRead, teff_k: number): { positions: Float32Array; normals: Float32Array; index: Uint32Array; bright: Float32Array } {
  const { lat, lon } = shape;
  const n = (lat + 1) * lon;
  const positions = new Float32Array(n * 3);
  const bright = new Float32Array(n * 3);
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
      // Its own flux darkened by its pull (T ∝ g^β), plus the flux its partner's feed shines onto it, as one
      // temperature there; drawn as that temperature's light over the star's own in each colour (Planck at the
      // channel's wavelength), so a warmed patch whitens and brightens as much as the eye would see, not as its
      // whole flux.
      const own4 = g === undefined ? 1 : Math.max(0, g) ** beta4;
      const h = shape.heated_k?.[k];
      const add4 = h && teff_k > 0 ? Math.max(0, (h / teff_k) ** 4 - 1) : 0;
      const t = teff_k > 0 ? teff_k * (own4 + add4) ** 0.25 : 0;
      for (let c = 0; c < 3; c++) bright[3 * k + c] = teff_k > 0 ? planckOver(t, teff_k, CHANNEL_M[c]!) : own4;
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

/** GP6: the key a pair's jets go by in the whole-body levels: one "body" beside the fed star. */
export const jetKey = (fed: string): string => `${fed}#jets`;

/**
 * GP6: each pair's jets as a body of the whole-body floor (ui-contract whole-body.ts): its light by sheet band, and the
 * radius of a disc of the same area as the two beams seen side on (each a cone `length` long, `opening` across at its
 * end), so its level is its surface brightness on the same scale as every other body's.
 */
export function jetLights(flows: readonly PairFlowRead[]): { reads: { address: string; light: { bands: { band: string; power_w: number }[]; total_w: number } }[]; radii: Map<string, number> } {
  const reads: { address: string; light: { bands: { band: string; power_w: number }[]; total_w: number } }[] = [];
  const radii = new Map<string, number>();
  for (const p of flows) {
    const j = p.stream?.disc?.jet;
    if (!j || !(j.length_m > 0)) continue;
    const key = jetKey(p.stream!.fed);
    reads.push({ address: key, light: { bands: j.beam_bands, total_w: j.beam_bands.reduce((a, b) => a + b.power_w, 0) } });
    radii.set(key, Math.sqrt((j.length_m * j.length_m * Math.tan(j.opening_rad / 2) * 2) / Math.PI));
  }
  return { reads, radii };
}

/** The boost at `cos` (the kernel's table, interpolated). */
export function boostAt(j: JetRead, cos: number): number {
  const t = j.boost;
  if (!t.length) return 1;
  const c = Math.max(-1, Math.min(1, cos));
  for (let i = 1; i < t.length; i++) {
    const [c0, b0] = t[i - 1]!;
    const [c1, b1] = t[i]!;
    if (c <= c1) return b0 + ((b1 - b0) * (c - c0)) / (c1 - c0 || 1);
  }
  return t[t.length - 1]![1];
}

/** Segments drawn along each beam. */
export const JET_SEGMENTS = 64;

/**
 * GP6: the two jets as ribbons along the disc's pole (`f.z`), from where they are launched to their reach, widening at
 * their opening angle, in mapped grey at `level` (their whole-body level, 0 to 1, on a log scale `decades` deep): the
 * jet coming toward the eye brighter and the other dimmer by relativistic beaming (the kernel's boost table, its level
 * moved by the log of it). Segments are spaced evenly in log distance, so the beam reads near the pair and out to its
 * full, real length. Nothing is drawn at level 0.
 */
export function jetBeams(j: JetRead, f: PairFrame, separation_au: number, level: number, toEye: Vec3, decades: number): { points: Vec3[]; colour: [number, number, number]; width: number; normal: Vec3 }[] {
  if (!(level > 0) || !(j.length_m > j.launch_m)) return [];
  const k = f.scale / (separation_au * constant("au"));
  const e = unit(toEye);
  const out: { points: Vec3[]; colour: [number, number, number]; width: number; normal: Vec3 }[] = [];
  const r0 = Math.max(j.launch_m, 1e-9);
  const n = cross(f.z, f.x);
  for (const sgn of [1, -1]) {
    const dir: Vec3 = [f.z[0] * sgn, f.z[1] * sgn, f.z[2] * sgn];
    const cos = dir[0] * e[0] + dir[1] * e[1] + dir[2] * e[2];
    const lv = Math.max(0, Math.min(1, level + Math.log10(Math.max(1e-30, boostAt(j, cos))) / decades));
    if (!(lv > 0)) continue;
    for (let i = 0; i < JET_SEGMENTS; i++) {
      const a = r0 * (j.length_m / r0) ** (i / JET_SEGMENTS);
      const b = r0 * (j.length_m / r0) ** ((i + 1) / JET_SEGMENTS);
      const at = (d: number): Vec3 => [f.at[0] + dir[0] * d * k, f.at[1] + dir[1] * d * k, f.at[2] + dir[2] * d * k];
      out.push({ points: [at(a), at(b)], colour: [lv, lv, lv], width: (a + b) * Math.tan(j.opening_rad / 2) * k, normal: n });
    }
  }
  return out;
}

/** Texels across a thick disc's wind picture. */
export const WIND_TEXELS = 64;

/**
 * GP6: a disc fed past its limit seen in visible light: its wind, opaque out to its photosphere, as a soft round glow
 * that wide round the fed star, its colour the photosphere's temperature and its brightness that temperature's visible
 * surface brightness over the donor's face (as the disc's rings are drawn). Null below the limit.
 */
export function windGlow(s: StreamRead, f: PairFrame, separation_au: number, donor_k: number): { key: string; version: number; texture: { width: number; data: Uint8ClampedArray }; rel: Vec3; radius: number } | null {
  const t = s.disc?.thick;
  if (!t || !(t.photosphere_m > 0) || !(t.photosphere_k > 0)) return null;
  const c = hexLinear(thermalColour(t.photosphere_k));
  const bright = visibleOver(t.photosphere_k, donor_k);
  const n = WIND_TEXELS;
  const data = new Uint8ClampedArray(n * n * 4);
  const enc = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * 2, z = ((j + 0.5) / n - 0.5) * 2;
    const r2 = x * x + z * z;
    // Opaque inside the photosphere (half the picture's width), thinning to nothing past it.
    const fall = r2 <= 0.25 ? 1 : Math.exp(-(Math.sqrt(r2) - 0.5) * 8);
    const q = 4 * (j * n + i);
    for (let ch = 0; ch < 3; ch++) data[q + ch] = 255 * enc(Math.min(1, c[ch]! * bright * fall));
    data[q + 3] = 255 * enc(Math.min(1, fall));
  }
  const k = f.scale / (separation_au * constant("au"));
  return { key: `wind:${s.donor}>${s.fed}`, version: Math.round(t.photosphere_k) * 1000 + Math.round(Math.min(999, bright * 100)), texture: { width: n, data }, rel: f.at, radius: 2 * t.photosphere_m * k };
}
