// The sky and light at the ground on the shared sky tables (GU1, ground up close design section 5). Land used to
// draw its own closed-form single Rayleigh sky (surface-sky.ts, which stays for the canvas tier and the words); now
// the ground reads the same tables System True builds (air-luts.ts: transmittance and multiple scattering after
// Hillaire 2020), with the dust, haze and smoke the weather op puts in the air at the site today. This file holds what
// the processor works out once per world and day, and the same march the shader runs (gpu-surface.ts), for tests:
//
// - the air's shape: the kernel's Rayleigh and scale height, plus the site's aerosols from the weather op's cell
//   nearest the site (`hazeAt`), each colour's single-scattering albedo read back from the aerosol's colour as PQ4
//   does (true-air.ts `albedoOfColour`);
// - the aerosol's phase per colour (`grainPhase`): grains much larger than the wavelength send half of what they
//   take out of the beam into a narrow forward lobe by diffraction (Babinet; the extinction efficiency tends to 2),
//   whose width goes as the wavelength over the grain's size (the Airy disc), and the rest, after absorption, into a
//   broad lobe. So blue light, narrower in its lobe and less absorbed, crowds round the sun: Mars's blue sunset glow
//   (Ehlers et al. 2014) comes out of the grain size the kernel already gives. The broad lobe's asymmetry is a
//   stand-in until grain phase tables land (design ask K-e; docs/fudges.md);
// - a small table of the sky's light on level ground for each sun height and ground height (`irradiance`), the
//   light the sky gives the ground (it was half of what the beam lost on the way down, a fudge now retired).
import { airLuts, readMultiple, readTransmittance, MS_N, TRANS_H, TRANS_W, type AirLuts, type AirShape } from "./air-luts.ts";
import { hazeOf } from "./true-air.ts";
import { HAZE_G, type WeatherCell, type WeatherTile } from "./weather.ts";
import { ADAPT_RANGE } from "./night-sky.ts";

type Rgb = [number, number, number];

/** The wavelengths each colour stands for, m (atmosphere.ts WAVELENGTHS_M: red, green, blue). */
export const CHANNEL_M: Rgb = [680e-9, 550e-9, 440e-9];

/** The broad lobe's asymmetry (refracted and reflected light of irregular grains), a stand-in (docs/fudges.md). */
export const BROAD_G = 0.4;

/**
 * Below this size parameter (2πr/λ) a grain has no separate diffraction lobe worth the name and the haze keeps one
 * grey Henyey-Greenstein lobe (HAZE_G).
 */
export const LOBE_MIN_X = 3;

/** A two-lobe phase per colour: the share of scattered light in the diffraction lobe, its asymmetry, and the broad lobe's. */
export interface GrainPhase {
  fd: Rgb;
  gd: Rgb;
  gb: number;
}

/**
 * The Henyey-Greenstein asymmetry whose forward peak has the Airy disc's half width at half maximum for a grain of
 * radius r at wavelength λ. Airy: HWHM = 0.5145 λ / (2r). HG near the forward direction: p(θ)/p(0) =
 * ((1-g)² / ((1-g)² + g θ²))^1.5, half at θ = (1-g)/√g · √(2^(2/3) - 1). Setting the two equal gives
 * (1-g)/√g = k with k = 0.3357 λ / r, so √g = (√(k² + 4) - k) / 2.
 */
export function airyG(radius_m: number, lambda_m: number): number {
  const k = ((0.5145 / 2 / Math.sqrt(2 ** (2 / 3) - 1)) * lambda_m) / radius_m;
  const u = (Math.sqrt(k * k + 4) - k) / 2;
  return u * u;
}

/**
 * The phase of grains of radius r (µm) with these single-scattering albedos per colour, or null for grains too small
 * to have a diffraction lobe (the grey HAZE_G lobe is used). Diffraction scatters half the extinction and absorbs
 * none, so of the light scattered a share 0.5 / ω is in the forward lobe.
 */
export function grainPhase(radius_um: number | undefined, albedo: Rgb): GrainPhase | null {
  if (!(radius_um && radius_um > 0)) return null;
  const r = radius_um * 1e-6;
  if ((2 * Math.PI * r) / CHANNEL_M[0] < LOBE_MIN_X) return null;
  const fd = albedo.map((w) => Math.min(1, 0.5 / Math.max(0.5, w))) as Rgb;
  const gd = CHANNEL_M.map((l) => airyG(r, l)) as Rgb;
  return { fd, gd, gb: BROAD_G };
}

/** The asymmetry parameter of a two-lobe phase in one colour (for the words and tests). */
export const meanG = (p: GrainPhase, c: number): number => p.fd[c]! * p.gd[c]! + (1 - p.fd[c]!) * p.gb;

/** The weather op's cell nearest a place (great circle). */
export function cellNear(tiles: readonly WeatherTile[], lat_deg: number, lon_deg: number): WeatherCell | null {
  const rad = Math.PI / 180;
  const [sa, ca] = [Math.sin(lat_deg * rad), Math.cos(lat_deg * rad)];
  let best: WeatherCell | null = null;
  let bestCos = -2;
  for (const t of tiles)
    for (const c of t.cells) {
      const cos = sa * Math.sin(c.lat_deg * rad) + ca * Math.cos(c.lat_deg * rad) * Math.cos((c.lon_deg - lon_deg) * rad);
      if (cos > bestCos) ((bestCos = cos), (best = c));
    }
  return best;
}

/**
 * The aerosols over a site as the air's haze: depth, albedo per colour and the grey asymmetry as the system view
 * reads them (true-air.ts `hazeOf`, on the one cell), plus the two-lobe phase when the grains carrying most of the
 * depth have a measured size. Undefined with nothing in the air.
 */
export function hazeAt(tiles: readonly WeatherTile[], lat_deg: number, lon_deg: number): AirShape["haze"] {
  const cell = cellNear(tiles, lat_deg, lon_deg);
  if (!cell) return undefined;
  const haze = hazeOf([{ key: {}, n: 1, cells: [cell] }]);
  if (!haze) return undefined;
  let sized = 0;
  let rSum = 0;
  let all = 0;
  for (const a of cell.aerosols ?? []) {
    const t = Math.max(0, a.optical_depth);
    all += t;
    if (a.particle_radius_um && a.particle_radius_um > 0) ((sized += t), (rSum += t * a.particle_radius_um));
  }
  const phase = sized > 0.5 * all ? grainPhase(rSum / sized, haze.albedo) : null;
  return phase ? { ...haze, phase } : haze;
}

/** Sun heights (zenith cosine −0.5 to 1: below that no light of the star reaches the air over the site) and ground heights (0 to IRR_TOP_H scale heights) in the sky-light table. */
export const IRR_MU = 40;
export const IRR_H = 8;
export const IRR_TOP_H = 3;
export const IRR_MU_LO = -0.5;

/** Everything the ground's shader needs for one world's air on one day, worked out on the processor. */
export interface GroundAir {
  /** Changes when the tables change: the shader uploads them once per key. */
  key: string;
  shape: AirShape;
  radius_m: number;
  luts: AirLuts;
  /** RGBA float rows, IRR_MU × IRR_H: the sky's light on level ground per unit sunlight (u sun cosine, v height). */
  irradiance: Float32Array;
  /** The aerosols' phase: the grey lobe, or two lobes per colour. */
  phase: GrainPhase;
}

/** The grey Henyey-Greenstein lobe as a two-lobe phase (no diffraction lobe). */
const greyPhase = (g: number): GrainPhase => ({ fd: [0, 0, 0], gd: [g, g, g], gb: g });

/** No air: light comes through unchanged and nothing scatters (the Moon, Mercury). */
function airless(radius_m: number): GroundAir {
  const transmittance = new Float32Array(TRANS_W * TRANS_H * 4).fill(1);
  const multiple = new Float32Array(MS_N * MS_N * 4);
  for (let i = 3; i < multiple.length; i += 4) multiple[i] = 1;
  const irradiance = new Float32Array(IRR_MU * IRR_H * 4);
  return { key: "airless", shape: { beta: [0, 0, 0], scale_height: 1e-3 }, radius_m, luts: { top: 1.01, transmittance, multiple }, irradiance, phase: greyPhase(HAZE_G) };
}

/**
 * The tables for a world's air (its shape from air-luts.ts `airShapeOf`, with the site's haze), or the airless set
 * for none. A few tens of milliseconds: once per world and day, never per frame.
 */
export function groundAir(shape: AirShape | null, radius_m: number): GroundAir {
  if (!shape || !(shape.beta[0] + shape.beta[1] + shape.beta[2] > 0 || (shape.haze?.tau ?? 0) > 0)) return airless(radius_m);
  const luts = airLuts(shape);
  const h = shape.haze;
  const phase = h?.phase ?? greyPhase(h?.g ?? HAZE_G);
  const ga: GroundAir = { key: "", shape, radius_m, luts, irradiance: new Float32Array(IRR_MU * IRR_H * 4), phase };
  ga.key = [radius_m, ...shape.beta, shape.scale_height, h?.tau ?? 0, ...(h?.albedo ?? []), ...phase.fd, ...phase.gd, phase.gb].join("|");
  // The sky's light on level ground: radiance over the upper hemisphere, cosine-weighted (64 directions, equal solid
  // angle), each by the same march the shader runs.
  const dirs = 64;
  const golden = Math.PI * (3 - Math.sqrt(5));
  const D: [number, number, number][] = [];
  for (let k = 0; k < dirs; k++) {
    const z = 1 - (k + 0.5) / dirs;
    const s = Math.sqrt(1 - z * z);
    D.push([s * Math.cos(golden * k), s * Math.sin(golden * k), z]);
  }
  const out: Rgb = [0, 0, 0];
  for (let j = 0; j < IRR_H; j++) {
    const z_m = (j / (IRR_H - 1)) * IRR_TOP_H * shape.scale_height * radius_m;
    for (let i = 0; i < IRR_MU; i++) {
      const muS = IRR_MU_LO + (i / (IRR_MU - 1)) * (1 - IRR_MU_LO);
      const sun: Rgb = [Math.sqrt(Math.max(0, 1 - muS * muS)), 0, muS];
      const E = [0, 0, 0];
      for (const d of D) {
        skyRadiance(ga, z_m, d, sun, out, 12);
        for (let c = 0; c < 3; c++) E[c]! += out[c]! * d[2] * ((2 * Math.PI) / dirs);
      }
      const o = (j * IRR_MU + i) * 4;
      for (let c = 0; c < 3; c++) ga.irradiance[o + c] = E[c]!;
      ga.irradiance[o + 3] = 1;
    }
  }
  return ga;
}

/** Table coordinates of the sky-light table for a sun cosine and a height in metres (0..1 each). */
export function irradianceUv(ga: Pick<GroundAir, "shape" | "radius_m">, muS: number, z_m: number): [number, number] {
  return [Math.min(1, Math.max(0, (muS - IRR_MU_LO) / (1 - IRR_MU_LO))), Math.min(1, Math.max(0, z_m / (IRR_TOP_H * ga.shape.scale_height * ga.radius_m)))];
}

/** The sky's light on level ground per unit sunlight at a sun cosine and height (bilinear, for tests and words). */
export function skyOnGround(ga: GroundAir, muS: number, z_m: number, out: number[]): void {
  const [u, v] = irradianceUv(ga, muS, z_m);
  const x = u * (IRR_MU - 1);
  const y = v * (IRR_H - 1);
  const i = Math.min(IRR_MU - 2, Math.floor(x));
  const j = Math.min(IRR_H - 2, Math.floor(y));
  const fx = x - i;
  const fy = y - j;
  const t = ga.irradiance;
  for (let c = 0; c < 3; c++) {
    const a = t[(j * IRR_MU + i) * 4 + c]! * (1 - fx) + t[(j * IRR_MU + i + 1) * 4 + c]! * fx;
    const b = t[((j + 1) * IRR_MU + i) * 4 + c]! * (1 - fx) + t[((j + 1) * IRR_MU + i + 1) * 4 + c]! * fx;
    out[c] = a * (1 - fy) + b * fy;
  }
}

const hg = (g: number, nu: number) => {
  const b = Math.max(1e-4, 1 + g * g - 2 * g * nu);
  return (1 - g * g) / (4 * Math.PI * b * Math.sqrt(b));
};
/** The aerosol's phase in one colour at the cosine ν between the sun and the view (two lobes). */
export const grainPhaseAt = (p: GrainPhase, c: number, nu: number): number => p.fd[c]! * hg(p.gd[c]!, nu) + (1 - p.fd[c]!) * hg(p.gb, nu);

/**
 * Height above the ground (m) of the point a distance s along a ray from height z0 with zenith cosine μ, on a world
 * of radius R: r − r0 = (s² + 2 r0 s μ) / (r + r0), which keeps its precision in 32-bit floats on the GPU.
 */
export function heightAlong(R: number, z0: number, mu: number, s: number): number {
  const r0 = R + z0;
  const r = Math.sqrt(r0 * r0 + s * s + 2 * r0 * s * mu);
  return z0 + (s * s + 2 * r0 * s * mu) / (r + r0);
}

/** Distance from height z0 along zenith cosine μ to the top of the air, or to the ground if the ray meets it first. */
export function rayLength(ga: Pick<GroundAir, "luts" | "radius_m">, z0: number, mu: number): number {
  const R = ga.radius_m;
  const r0 = R + z0;
  const topH = (ga.luts.top - 1) * R;
  const discG = -z0 * (2 * R + z0) + r0 * r0 * mu * mu;
  if (mu < 0 && discG > 0) return Math.max(0, -r0 * mu - Math.sqrt(discG));
  const discT = (topH - z0) * (2 * R + topH + z0) + r0 * r0 * mu * mu;
  return Math.max(0, -r0 * mu + Math.sqrt(Math.max(0, discT)));
}

/**
 * Light scattered toward an eye at height z0 (m) from the air along unit direction d (site frame, z up) over a
 * length L (m), per unit sunlight arriving along `sun`, and what the air on the way lets through (`trans`): single
 * scattering by the gas (Rayleigh's phase) and by the aerosols (their phase), plus the many-times-scattered light
 * from the table. Steps crowd toward the eye (s ∝ t²), where the air is densest. The shader runs the same sums.
 */
export function scatterAlong(ga: GroundAir, z0: number, d: readonly number[], sun: readonly number[], L: number, out: number[], steps = 16, trans?: number[]): void {
  const R = ga.radius_m;
  const H = ga.shape.scale_height * R;
  const beta = ga.shape.beta.map((b) => b / R);
  const hz = ga.shape.haze;
  const hzExt = hz && hz.tau > 0 ? hz.tau / H : 0;
  const w = hz?.albedo ?? [1, 1, 1];
  const nu = d[0]! * sun[0]! + d[1]! * sun[1]! + d[2]! * sun[2]!;
  const ray = (3 / (16 * Math.PI)) * (1 + nu * nu);
  const ph = [0, 1, 2].map((c) => grainPhaseAt(ga.phase, c, nu));
  const tau = [0, 0, 0];
  const sum = [0, 0, 0];
  const T = [0, 0, 0];
  const M = [0, 0, 0];
  const r0 = R + z0;
  for (let i = 0; i < steps; i++) {
    const a = i / steps;
    const b = (i + 1) / steps;
    const s = L * ((a + b) / 2) ** 2;
    const ds = L * (b * b - a * a);
    const h = Math.max(0, heightAlong(R, z0, d[2]!, s));
    const r = R + h;
    const rho = Math.exp(-h / H);
    const muS = (s * nu + r0 * sun[2]!) / r;
    readTransmittance(ga.luts, h / R, muS, T);
    readMultiple(ga.luts, h / R, muS, M);
    for (let c = 0; c < 3; c++) {
      const sR = beta[c]! * rho;
      const eH = hzExt * rho;
      const sH = eH * w[c]!;
      const ext = sR + eH;
      const tv = Math.exp(-(tau[c]! + 0.5 * ext * ds));
      sum[c]! += tv * (T[c]! * (sR * ray + sH * ph[c]!) + (sR + sH) * M[c]!) * ds;
      tau[c]! += ext * ds;
    }
  }
  for (let c = 0; c < 3; c++) out[c] = sum[c]!;
  if (trans) for (let c = 0; c < 3; c++) trans[c] = Math.exp(-tau[c]!);
}

/** The sky's radiance per unit sunlight seen from height z0 along d (to the top of the air, or the ground). */
export function skyRadiance(ga: GroundAir, z0: number, d: readonly number[], sun: readonly number[], out: number[], steps = 16): void {
  scatterAlong(ga, z0, d, sun, rayLength(ga, z0, d[2]!), out, steps);
}

/** Sunlight reaching height z0 with the sun at zenith cosine μ, per unit at the top of the air (the table). */
export function sunThrough(ga: GroundAir, z0: number, mu: number, out: number[]): void {
  readTransmittance(ga.luts, z0 / ga.radius_m, mu, out);
}

/**
 * The eye's adaptation on the shared tables (night-sky.ts `adaptedExposure`, the same rule): `day` times how much
 * darker the scene is than with the sun 45° up, capped at ADAPT_RANGE. The scene's light is the sky's mean radiance
 * over the hemisphere (its light on level ground over π: a single zenith sample, as the closed form takes, swings by
 * the dust's forward lobe whenever the sun stands near the zenith) plus ground of albedo 0.1 lit by the sun through
 * the air and by the sky, in green. With the dust in, Mars's dusk sky is as bright as it really is, so the eye no
 * longer opens up as for a clear thin air and burns it white.
 */
export function adaptedExposureIn(ga: GroundAir, day: number, sun_z: number, z_m = 0): number {
  const T = [0, 0, 0];
  const E = [0, 0, 0];
  const light = (muS: number) => {
    sunThrough(ga, z_m, muS, T);
    skyOnGround(ga, muS, z_m, E);
    return E[1]! / Math.PI + (0.1 * (Math.max(0, muS) * T[1]! + E[1]!)) / Math.PI;
  };
  const ref = light(Math.SQRT1_2);
  const now = light(sun_z);
  return day * Math.min(ADAPT_RANGE, ref / Math.max(now, ref / ADAPT_RANGE));
}

export const GROUND_AIR_REFS = [
  { what: "Diffraction carries half the extinction of grains much larger than the wavelength (extinction paradox)", cite: "van de Hulst 1957, Light Scattering by Small Particles, section 8.22; Bohren and Huffman 1983, section 4.4", url: "https://doi.org/10.1002/9783527618156" },
  { what: "Mars's blue sunset from forward scattering by dust", cite: "Ehlers et al. 2014, Icarus 231, 268", url: "https://doi.org/10.1016/j.icarus.2013.12.012" },
];
