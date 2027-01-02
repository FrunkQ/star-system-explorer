// The sky and light at the ground on the shared sky tables (GU1, ground up close design section 5). Land used to
// draw its own closed-form single Rayleigh sky (surface-sky.ts, which stays for the canvas tier and the words); now
// the ground reads the same tables System True builds (air-luts.ts: transmittance and multiple scattering after
// Hillaire 2020), with the dust, haze and smoke the weather op puts in the air at the site today. This file holds what
// the processor works out once per world and day, and the march behind the view tables the shader reads (gpu-surface.ts):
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
import type { CaveLook } from "./cave-looks.ts";
import { airLuts, readBeam, readMultiple, readStream, readTransmittance, stepShare, MS_N, TRANS_H, TRANS_W, type AirLuts, type AirShape } from "./air-luts.ts";
import { NUM } from "./ladder-noise.ts";
import { halton } from "./still.ts";
import { curveDrop, horizonDistance } from "./surface-patch.ts";
import { hazeOf } from "./true-air.ts";
import { HAZE_G, type WeatherCell, type WeatherTile } from "./weather.ts";
import { ADAPT_RANGE } from "./night-sky.ts";
import { skyLeftAlong, type EclipseLight } from "./ground-worlds.ts";
import { adaptedKey, constant, HUMAN_EYE } from "../../ui-contract/src/index.ts";
import { starLuxAtTop } from "./lights.ts";
import { AUTO_DIM_FLOOR, AUTO_RANGE, centreWeight, meterLuminance, type MeterLook } from "./camera.ts";
import { STRUCTURES, sunRatio } from "./ground-materials.ts";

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
export const IRR_MU = 41;
export const IRR_H = 8;
export const IRR_TOP_H = 3;
const IRR_MU_LO = -0.5;
/** How far across the sky-light table a sun cosine sits, 0 to 1: half of it is for the sun below the horizon, and the day's half is closest together at sunrise, where the light changes fastest (the shader's own copy: gpu-surface.ts `skyLightOn`). */
export const irrAcross = (muS: number): number => Math.min(1, Math.max(0, 0.5 + (muS < 0 ? muS : Math.sqrt(muS) / 2)));
/** What the sky-light table holds for no light at all: a logarithm has no zero. */
const IRR_DARK = Math.log(1e-30);

/** Everything the ground's shader needs for one world's air on one day, worked out on the processor. */
export interface GroundAir {
  /** Changes when the tables change: the shader uploads them once per key. */
  key: string;
  shape: AirShape;
  radius_m: number;
  luts: AirLuts;
  /**
   * RGBA float rows, IRR_MU × IRR_H: the natural logarithm of the sky's light on level ground per unit sunlight (u sun
   * cosine, v height). Twilight falls by powers of ten from one column to the next: a straight line between two of
   * them lit Titan's ground some 67,000 times too much with the Sun 21° down, and Earth's twice too much at 6°.
   */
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
  const irradiance = new Float32Array(IRR_MU * IRR_H * 4).fill(IRR_DARK);
  return { key: "airless", shape: { beta: [0, 0, 0], scale_height: 1e-3 }, radius_m, luts: { top: 1.01, transmittance, multiple, beam: transmittance, stream: new Float32Array(MS_N * MS_N * 4) }, irradiance, phase: greyPhase(HAZE_G) };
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
  ga.key = [radius_m, ...shape.beta, ...(shape.absorb ?? []), shape.scale_height, ...(shape.ground ?? []), h?.tau ?? 0, ...(h?.albedo ?? []), ...phase.fd, ...phase.gd, phase.gb].join("|");
  // The sky's light on level ground: radiance over the upper hemisphere, cosine-weighted (64 directions, equal solid
  // angle), each by the march below.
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
      const u = i / (IRR_MU - 1);
      const muS = u < 0.5 ? u + IRR_MU_LO : (2 * u - 1) ** 2;
      const sun: Rgb = [Math.sqrt(Math.max(0, 1 - muS * muS)), 0, muS];
      const E = [0, 0, 0];
      for (const d of D) {
        skyRadiance(ga, z_m, d, sun, out, 12);
        for (let c = 0; c < 3; c++) E[c]! += out[c]! * d[2] * ((2 * Math.PI) / dirs);
      }
      const o = (j * IRR_MU + i) * 4;
      for (let c = 0; c < 3; c++) ga.irradiance[o + c] = Math.max(IRR_DARK, Math.log(E[c]!));
      ga.irradiance[o + 3] = 1;
    }
  }
  return ga;
}

/** Table coordinates of the sky-light table for a sun cosine and a height in metres (0..1 each). */
export function irradianceUv(ga: Pick<GroundAir, "shape" | "radius_m">, muS: number, z_m: number): [number, number] {
  return [irrAcross(muS), Math.min(1, Math.max(0, z_m / (IRR_TOP_H * ga.shape.scale_height * ga.radius_m)))];
}

/** The sky's light on level ground per unit sunlight at a sun cosine and height (the meter, the words and the tests; the shader reads the same table). */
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
    const l = a * (1 - fy) + b * fy;
    out[c] = l > IRR_DARK ? Math.exp(l) : 0;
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

/** The zenith cosine at which an eye at height z0 (m) sees smooth ground end: 0 on the ground, below 0 above it. */
export function horizonCosine(radius_m: number, z0: number): number {
  const z = Math.max(0, z0);
  return -Math.sqrt(z * (2 * radius_m + z)) / (radius_m + z);
}

/** Over this many scale heights there is too little air to see: a look down from higher starts its steps there. */
const THIN_H = 5;
/** The lowest ground looked for below the site's, m. */
const LOWEST_M = 10e3;

/**
 * Where the steps along a look fall. From the ground they crowd toward the eye, where the air is densest. From high up
 * the air lies at the far end: steps from the eye left one or two in it, and drew the sea from 90 km up as rings (a
 * takeoff's film, 30 Dec 2026). So they start where the look comes down into air worth the name, and spread evenly as
 * the eye nears that height: step t (0 to 1) is at `from` + length · t^`power`.
 */
export interface LookSteps {
  /** The height the look starts in, m: the eye's own, or the top of the air worth stepping through. */
  start_m: number;
  power: number;
  /** The zenith cosine of the eye's horizon, which the view tables' rows crowd to. */
  horizon: number;
}
export function lookSteps(ga: Pick<GroundAir, "shape" | "radius_m">, z0: number): LookSteps {
  const thin = THIN_H * ga.shape.scale_height * ga.radius_m;
  return { start_m: Math.min(z0, thin), power: 2 - Math.min(1, Math.max(0, z0 / thin)), horizon: horizonCosine(ga.radius_m, z0) };
}
/**
 * How far along a look its steps start, and how far on from there ground can be: down to `LOWEST_M` under the site's, or
 * for a look that misses that, as far past its lowest point as ground 10 km up could stand. At least 20 km.
 */
export function lookSpan(R: number, z0: number, start_m: number, mu: number): [number, number] {
  const r0 = R + z0;
  const down = Math.min(0, mu) * r0;
  const in2 = Math.max(0, down * down - (z0 - start_m) * (2 * R + z0 + start_m));
  const half = Math.sqrt(in2);
  const q = in2 - (start_m + LOWEST_M) * (2 * R + start_m - LOWEST_M);
  // The root of q with its sign, rounded off where it turns, so that neighbouring rows of the tables stay alike.
  const soft = 2 * R * 4e3;
  return [Math.max(0, -down - half), Math.max(20e3, half - q / Math.sqrt(Math.sqrt(q * q + soft * soft)))];
}
/** Where the steps start on a look that may miss the ground: as far over its own lowest point as others start over the ground. */
function skyFrom(ga: Pick<GroundAir, "shape" | "radius_m">, z0: number, mu: number): number {
  const R = ga.radius_m;
  const lowest = mu < 0 ? Math.max(0, (R + z0) * Math.sqrt(1 - mu * mu) - R) : z0;
  return lookSpan(R, z0, Math.min(z0, lowest + THIN_H * ga.shape.scale_height * R), mu)[0];
}

/**
 * Light scattered toward an eye at height z0 (m) from the air along unit direction d (site frame, z up) over a
 * length L (m), per unit sunlight arriving along `sun`, and what the air on the way lets through (`trans`): single
 * scattering by the gas (Rayleigh's phase) and by the aerosols (their phase), plus the many-times-scattered light
 * from the table. Its steps fall where the air is (`lookSteps`). The view tables hold these sums for the shader.
 */
export function scatterAlong(ga: GroundAir, z0: number, d: readonly number[], sun: readonly number[], L: number, out: number[], steps = 16, trans?: number[]): void {
  const R = ga.radius_m;
  const H = ga.shape.scale_height * R;
  const beta = ga.shape.beta.map((b) => b / R);
  const absorb = (ga.shape.absorb ?? [0, 0, 0]).map((x) => x / R);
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
  const S = [0, 0, 0];
  const r0 = R + z0;
  const { power } = lookSteps(ga, z0);
  const s0 = Math.min(L, skyFrom(ga, z0, d[2]!));
  for (let i = s0 > 0 ? -2 : 0; i < steps; i++) {
    // The thin air before the first step, in two.
    const [from, to, mid] = i < 0 ? [((i + 2) / 2) * s0, ((i + 3) / 2) * s0, ((i + 2.5) / 2) * s0] : [i, i + 1, i + 0.5].map((k) => s0 + (L - s0) * (k / steps) ** power) as [number, number, number];
    const s = mid;
    const ds = to - from;
    const h = Math.max(0, heightAlong(R, z0, d[2]!, s));
    const r = R + h;
    const rho = Math.exp(-h / H);
    const muS = (s * nu + r0 * sun[2]!) / r;
    readBeam(ga.luts, h / R, muS, T);
    readMultiple(ga.luts, h / R, muS, M);
    readStream(ga.luts, h / R, muS, S);
    const up = (s + r0 * d[2]!) / r;
    for (let c = 0; c < 3; c++) {
      const sR = beta[c]! * rho;
      const eH = hzExt * rho;
      const sH = eH * w[c]!;
      const ext = sR + absorb[c]! * rho + eH;
      const tv = Math.exp(-tau[c]!) * stepShare(NUM, ext, ds); // exact however deep the step (air-luts.ts)
      sum[c]! += tv * (T[c]! * (sR * ray + sH * ph[c]!) + (sR + sH) * Math.max(0, M[c]! + up * S[c]!));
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

/** A world's light in a few colours, per unit sunlight: what stands in for True's air while its shaders are being built. */
export interface FewColours {
  /** The sky just over the level line, and straight up. */
  low: Rgb;
  high: Rgb;
  /** On level ground: the sun's and the sky's. */
  ground: Rgb;
  /** How much of what is seen along the level the air takes, per metre. */
  per_m: Rgb;
}
export function fewColours(ga: GroundAir, z0: number, toward: readonly number[], sun: readonly number[]): FewColours {
  const n = Math.hypot(toward[0]!, toward[1]!) || 1;
  const z = Math.max(0, z0);
  const out: FewColours = { low: [0, 0, 0], high: [0, 0, 0], ground: [0, 0, 0], per_m: [0, 0, 0] };
  skyRadiance(ga, z, [(0.9945 * toward[0]!) / n, (0.9945 * toward[1]!) / n, 0.1045], sun, out.low);
  skyRadiance(ga, z, [0, 0, 1], sun, out.high);
  const [beam, sky, trans]: [Rgb, Rgb, Rgb] = [[0, 0, 0], [0, 0, 0], [1, 1, 1]];
  sunThrough(ga, 0, sun[2]!, beam);
  skyOnGround(ga, sun[2]!, 0, sky);
  const L = ga.shape.scale_height * ga.radius_m;
  scatterAlong(ga, 0, [(toward[0]! / n) * 1, (toward[1]! / n) * 1, 0], sun, L, [0, 0, 0], 8, trans);
  for (let c = 0; c < 3; c++) {
    out.ground[c] = beam[c]! * Math.max(0, sun[2]!) + sky[c]!;
    out.per_m[c] = -Math.log(Math.max(1e-6, trans[c]!)) / Math.max(1, L);
  }
  return out;
}

/** Sunlight reaching height z0 with the sun at zenith cosine μ, per unit at the top of the air (the table). */
export function sunThrough(ga: GroundAir, z0: number, mu: number, out: number[]): void {
  readTransmittance(ga.luts, z0 / ga.radius_m, mu, out);
}

/** What a grey card on level ground sends back in green under this air, the sun 45° up, per unit sunlight at the top of the air. */
function greyCard(ga: GroundAir): number {
  const T = [0, 0, 0];
  const E = [0, 0, 0];
  sunThrough(ga, 0, Math.SQRT1_2, T);
  skyOnGround(ga, Math.SQRT1_2, 0, E);
  return (0.18 * (Math.SQRT1_2 * T[1]! + E[1]!)) / Math.PI;
}

/**
 * The grey card the day exposure is set for: this air's own, but never dimmer than the daylit card the eye's key is
 * reckoned from (camera.ts `HUMAN_EYE.day_cd`, the Sun at 45° on Earth, as a share of the sunlight there). Under a haze
 * that takes most of the light (Titan, Venus, a great dust storm) the day exposure left noon nearly black: the eye has
 * to open for what the air took, as it does at dusk. Air that lets more through than that leaves the exposure alone.
 */
function dayCard(ga: GroundAir): number {
  return Math.max(greyCard(ga), HUMAN_EYE.day_cd / sunLux(1, constant("au"), constant("T_sun")));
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
  return day * (dayCard(ga) / Math.max(greyCard(ga), 1e-12)) * Math.min(ADAPT_RANGE, ref / Math.max(now, ref / ADAPT_RANGE));
}

/**
 * The view tables (GU1, design section 5's "small sky picture and small volume"): the march above, done once on the
 * processor for every direction from the eye, so the shader looks the air up instead of marching it per pixel
 * (Hillaire 2020's sky-view and aerial-perspective tables, the phase left out so they stay coarse and the sun's
 * glow stays sharp). They depend on the eye's height and the sun's height only: directions are taken relative to
 * the sun's bearing. Rows: VT_EL zenith cosines, crowded to the eye's horizon (`rowCosine`). Columns: VT_SL + 2
 * blocks of VT_AZ bearings from the sun (0 to π): blocks 0..VT_SL hold the light gathered and the optical depth out
 * to step k / VT_SL of the look (`lookSteps`, `lookSpan`), each over its distance (block 0 is the rate at the eye, or
 * the thin air before the first step); the last block holds the whole
 * ray to the top of the air or the ground (the sky). So half floats hold them on any world, the slices are kept over
 * the air's extinction at the ground (`rate`) and the sky over that times the scale height. Four tables: the gas's single
 * scattering (times Rayleigh's phase in the shader), the aerosols' (times their phase), the many-times-scattered
 * light (no phase) and, for slices, the optical depth (transmittance for the sky block).
 */
export const VT_EL = 64;
export const VT_AZ = 24;
export const VT_SL = 16;
export const VT_W = VT_AZ * (VT_SL + 2);
const VT_SUB = 2;
const VT_SKY_STEPS = 24;

export interface ViewTables {
  key: string;
  /** The eye's height the tables are for, m, and where their slices and rows fall from there. */
  z0: number;
  look: LookSteps;
  /** The air's extinction at the ground in green, per m: slices are kept over it, the sky over it times the scale height. */
  rate: number;
  /**
   * Each light table's largest entry, which it is kept over (so half floats keep their precision in twilight, when the
   * light is thousands of times fainter than by day): multiply a read back by it.
   */
  peak: { gas: number; grain: number; multi: number };
  gas: Float32Array;
  grain: Float32Array;
  multi: Float32Array;
  depth: Float32Array;
}

/** The zenith cosine at x (−1 to 1) up the view tables' rows, and back: rows crowd to the horizon, x = 0. */
export const rowCosine = (x: number, horizon: number): number => horizon + x * Math.abs(x) * (x > 0 ? 1 - horizon : 1 + horizon);
export const rowOf = (mu: number, horizon: number): number => Math.sign(mu - horizon) * Math.sqrt(Math.min(1, Math.abs(mu - horizon) / (mu > horizon ? 1 - horizon : 1 + horizon)));
/** The zenith cosine of the lowest of the view tables' rows whose rays pass over the ground, from an eye at height z0 (m). */
export const skyRow = (radius_m: number, z0: number): number => rowCosine(1 / (VT_EL - 1), horizonCosine(radius_m, z0));

/** The view tables for an eye at height z0 with the sun at zenith cosine sun_z, all at once (tens of milliseconds). */
export function viewTables(ga: GroundAir, z0: number, sun_z: number): ViewTables {
  const rows = viewTableRows(ga, z0, sun_z);
  for (;;) {
    const r = rows.next();
    if (r.done) return r.value;
  }
}

/** `viewTables` a row at a time, so a moving view can spread them over frames. */
export function* viewTableRows(ga: GroundAir, z0: number, sun_z: number): Generator<void, ViewTables, void> {
  const R = ga.radius_m;
  const H = ga.shape.scale_height * R;
  const beta = ga.shape.beta.map((b) => b / R);
  const absorb = (ga.shape.absorb ?? [0, 0, 0]).map((x) => x / R);
  const hz = ga.shape.haze;
  const hzExt = hz && hz.tau > 0 ? hz.tau / H : 0;
  const w = hz?.albedo ?? [1, 1, 1];
  const look = lookSteps(ga, z0);
  const n = VT_W * VT_EL * 4;
  const rate = Math.max(1e-30, beta[1]! + hzExt);
  const vt: ViewTables = { key: "", z0, look, rate, peak: { gas: 1, grain: 1, multi: 1 }, gas: new Float32Array(n), grain: new Float32Array(n), multi: new Float32Array(n), depth: new Float32Array(n) };
  const T = [0, 0, 0];
  const M = [0, 0, 0];
  const S = [0, 0, 0];
  const r0 = R + z0;
  const sinS = Math.sqrt(Math.max(0, 1 - sun_z * sun_z));
  const gas = [0, 0, 0];
  const grain = [0, 0, 0];
  const multi = [0, 0, 0];
  const tau = [0, 0, 0];
  // One step of the march: the light gathered over ds at distance s, on top of the optical depth so far.
  const step = (mu: number, nu: number, s: number, ds: number) => {
    const h = Math.max(0, heightAlong(R, z0, mu, s));
    const rho = Math.exp(-h / H);
    const muS = (s * nu + r0 * sun_z) / (R + h);
    readBeam(ga.luts, h / R, muS, T);
    readMultiple(ga.luts, h / R, muS, M);
    readStream(ga.luts, h / R, muS, S);
    const up = (s + r0 * mu) / (R + h);
    for (let c = 0; c < 3; c++) {
      const sR = beta[c]! * rho;
      const eH = hzExt * rho;
      const sH = eH * w[c]!;
      const ext = sR + absorb[c]! * rho + eH;
      const tv = Math.exp(-tau[c]!) * stepShare(NUM, ext, ds); // exact however deep the step (air-luts.ts)
      gas[c]! += tv * T[c]! * sR;
      grain[c]! += tv * T[c]! * sH;
      multi[c]! += tv * (sR + sH) * Math.max(0, M[c]! + up * S[c]!);
      tau[c]! += ext * ds;
    }
  };
  const put = (row: number, block: number, j: number, scale: number, sky: boolean) => {
    const o = (row * VT_W + block * VT_AZ + j) * 4;
    for (let c = 0; c < 3; c++) {
      vt.gas[o + c] = gas[c]! * scale;
      vt.grain[o + c] = grain[c]! * scale;
      vt.multi[o + c] = multi[c]! * scale;
      vt.depth[o + c] = sky ? Math.exp(-tau[c]!) : tau[c]! * scale;
    }
    vt.gas[o + 3] = vt.grain[o + 3] = vt.multi[o + 3] = vt.depth[o + 3] = 1;
  };
  const clear = () => {
    for (let c = 0; c < 3; c++) gas[c] = grain[c] = multi[c] = tau[c] = 0;
  };
  // The sky block's rows below the horizon hold the horizon's own ray. They are only looked up where no ground was
  // drawn (it drops away into a canyon or a basin, below the smooth world these rays would have stopped on), and air is
  // there, not nothing: ended at the smooth world they were black, a band with a ruler-straight top along the horizon.
  const muEnd = horizonCosine(R, z0) * (1 - 1e-6); // just clear of it, so rounding never ends the ray there
  for (let i = 0; i < VT_EL; i++) {
    const x = (2 * i) / (VT_EL - 1) - 1;
    const mu = rowCosine(x, look.horizon);
    const [s0, span] = lookSpan(R, z0, look.start_m, mu);
    const along = (t: number) => s0 + span * t ** look.power;
    const sinM = Math.sqrt(Math.max(0, 1 - mu * mu));
    const muSky = Math.max(mu, muEnd);
    const sinSky = Math.sqrt(Math.max(0, 1 - muSky * muSky));
    for (let j = 0; j < VT_AZ; j++) {
      const nu = mu * sun_z + sinM * sinS * Math.cos((j / (VT_AZ - 1)) * Math.PI);
      // Block 0: the thin air before the first step, in two; with none, the rate at the eye (a step of 1 m, per km).
      clear();
      if (s0 > 1) for (const m of [0.25, 0.75]) step(mu, nu, m * s0, s0 / 2);
      else step(mu, nu, 0, 1);
      put(i, 0, j, 1 / (Math.max(1, s0) * rate), false);
      if (s0 <= 1) clear();
      for (let k = 1; k <= VT_SL; k++) {
        const a = along((k - 1) / VT_SL);
        const b = along(k / VT_SL);
        for (let m = 0; m < VT_SUB; m++) step(mu, nu, a + ((m + 0.5) / VT_SUB) * (b - a), (b - a) / VT_SUB);
        put(i, k, j, 1 / (b * rate), false);
      }
      clear();
      const L = rayLength(ga, z0, muSky);
      const nuSky = muSky * sun_z + sinSky * sinS * Math.cos((j / (VT_AZ - 1)) * Math.PI);
      const from = Math.min(L, skyFrom(ga, z0, muSky));
      if (from > 0) for (const m of [0.25, 0.75]) step(muSky, nuSky, m * from, from / 2);
      for (let m = 0; m < VT_SKY_STEPS; m++) {
        const [a, b, mid] = [m, m + 1, m + 0.5].map((q) => from + (L - from) * (q / VT_SKY_STEPS) ** look.power) as [number, number, number];
        step(muSky, nuSky, mid, b - a);
      }
      put(i, VT_SL + 1, j, 1 / (rate * H), true);
    }
    yield;
  }
  for (const k of ["gas", "grain", "multi"] as const) {
    const t = vt[k];
    let top = 0;
    for (let i = 0; i < t.length; i += 4) top = Math.max(top, t[i]!, t[i + 1]!, t[i + 2]!);
    if (top > 0) for (let i = 0; i < t.length; i += 4) for (let c = 0; c < 3; c++) t[i + c]! /= top;
    vt.peak[k] = top > 0 ? top : 1;
  }
  vt.key = [ga.key, z0, sun_z].join("|");
  return vt;
}

/** Bilinear read of one view table at zenith cosine mu, bearing from the sun phi (0..π) and block, as the shader does. */
function readView(t: Float32Array, horizon: number, mu: number, phi: number, block: number, out: number[]): void {
  const x = rowOf(mu, horizon);
  const v = Math.min(VT_EL - 1, Math.max(0, ((x + 1) / 2) * (VT_EL - 1)));
  const u = Math.min(VT_AZ - 1, Math.max(0, (phi / Math.PI) * (VT_AZ - 1)));
  const i0 = Math.min(VT_EL - 2, Math.floor(v));
  const j0 = Math.min(VT_AZ - 2, Math.floor(u));
  const fv = v - i0;
  const fu = u - j0;
  for (let c = 0; c < 3; c++) {
    const at = (i: number, j: number) => t[(i * VT_W + block * VT_AZ + j) * 4 + c]!;
    out[c] = (at(i0, j0) * (1 - fu) + at(i0, j0 + 1) * fu) * (1 - fv) + (at(i0 + 1, j0) * (1 - fu) + at(i0 + 1, j0 + 1) * fu) * fv;
  }
}

/** Bearing between d's and the sun's horizontal directions, 0..π. */
function bearingFromSun(d: readonly number[], sun: readonly number[]): number {
  const dh = Math.hypot(d[0]!, d[1]!);
  const sh = Math.hypot(sun[0]!, sun[1]!);
  if (dh < 1e-9 || sh < 1e-9) return 0;
  return Math.acos(Math.max(-1, Math.min(1, (d[0]! * sun[0]! + d[1]! * sun[1]!) / (dh * sh))));
}

/** The sky per unit sunlight along d, read from the view tables with the phases put back (the shader's sky). */
export function skyFromTables(ga: GroundAir, vt: ViewTables, d: readonly number[], sun: readonly number[], out: number[]): void {
  const nu = d[0]! * sun[0]! + d[1]! * sun[1]! + d[2]! * sun[2]!;
  const phi = bearingFromSun(d, sun);
  const g = [0, 0, 0];
  const a = [0, 0, 0];
  const m = [0, 0, 0];
  readView(vt.gas, vt.look.horizon, d[2]!, phi, VT_SL + 1, g);
  readView(vt.grain, vt.look.horizon, d[2]!, phi, VT_SL + 1, a);
  readView(vt.multi, vt.look.horizon, d[2]!, phi, VT_SL + 1, m);
  const ray = (3 / (16 * Math.PI)) * (1 + nu * nu);
  const k = vt.rate * ga.shape.scale_height * ga.radius_m;
  const P = vt.peak;
  for (let c = 0; c < 3; c++) out[c] = (g[c]! * P.gas * ray + a[c]! * P.grain * grainPhaseAt(ga.phase, c, nu) + m[c]! * P.multi) * k;
}

/** The air between the eye and a point at distance dist along d, from the view tables: light added and let through. */
export function airFromTables(ga: GroundAir, vt: ViewTables, d: readonly number[], sun: readonly number[], dist: number, out: number[], trans: number[]): void {
  const nu = d[0]! * sun[0]! + d[1]! * sun[1]! + d[2]! * sun[2]!;
  const phi = bearingFromSun(d, sun);
  const [s0, span] = lookSpan(ga.radius_m, vt.z0, vt.look.start_m, d[2]!);
  const sc = VT_SL * Math.min(1, Math.max(0, (dist - s0) / span)) ** (1 / vt.look.power);
  const k0 = Math.min(VT_SL - 1, Math.floor(sc));
  const f = sc - k0;
  const ray = (3 / (16 * Math.PI)) * (1 + nu * nu);
  const lo = [0, 0, 0];
  const hi = [0, 0, 0];
  const pick = (t: Float32Array, c: number) => {
    readView(t, vt.look.horizon, d[2]!, phi, k0, lo);
    readView(t, vt.look.horizon, d[2]!, phi, k0 + 1, hi);
    return (lo[c]! * (1 - f) + hi[c]! * f) * dist * vt.rate;
  };
  for (let c = 0; c < 3; c++) {
    out[c] = pick(vt.gas, c) * vt.peak.gas * ray + pick(vt.grain, c) * vt.peak.grain * grainPhaseAt(ga.phase, c, nu) + pick(vt.multi, c) * vt.peak.multi;
    trans[c] = Math.exp(-pick(vt.depth, c));
  }
}

/** One look from the eye for the eye's adaptation: a unit direction and, if it meets the ground, where and what. */
export interface ViewSample {
  d: readonly number[];
  /** wet: how much of what this look stands for is a liquid's surface (true: all of it), which also mirrors the sky by Fresnel's law (Schlick's curve, as gpu-surface's stand-in).
   * kind: the ground's structure there (ground-materials.ts STRUCTURES), so the meter reflects the sun as the picture
   * does (`sunRatio`: Lommel-Seeliger, the opposition surge, fine roughness); absent: matt.
   * share: rock under a cave's roof, and how much of the daylight outside reaches it (none of the sun itself). */
  hit: { dist_m: number; z_m: number; n: readonly number[]; albedo: number; wet?: boolean | number; kind?: number; share?: number } | null;
  /** How much the meter counts this look (camera.ts `centreWeight`); absent: 1. */
  w?: number;
}

/**
 * Illuminance from the star at the top of the air, lux: its flux there times the luminous efficacy of its own
 * temperature (lights.ts `luminousEfficacy`, the one sum lamps use too; the Sun's 5772 K gives about 93 lm/W).
 */
export function sunLux(host_lsun: number, orbit_m: number, star_k: number): number {
  return orbit_m > 0 ? starLuxAtTop((host_lsun * constant("L_sun")) / (4 * Math.PI * orbit_m * orbit_m), star_k) : 0;
}

// The adapted key is the camera's (ui-contract camera.ts, where the eye's numbers live).
export { adaptedKey };

/** The brightest the meter lets the brightest look be drawn, where the finish's shoulder starts (Khronos PBR Neutral's 0.8 less its 0.04). */
const METER_WHITE = 0.76;

/**
 * The eye's adaptation to what is in view (GU1 follow-up). The old rule (`adaptedExposureIn`) opened the eye by how
 * much darker level ground of albedo 0.1 had become than at a 45° sun; but at dusk the dusty sky by the sun and slopes
 * facing it stay bright while level ground dims, so the picture came out brighter than noon. Here the camera's meter
 * (camera.ts `meterLuminance`: centre-weighted linear light, with each lamp's pool by its share; before 9 Dec 2026 the
 * log-average of Reinhard et al. 2002, which a black airless sky opened a thousandfold) reads the looks in view (sky
 * by the shared tables; ground lit by the sun through the air, by the sky table, by any lamp (`lampAt`, lux per unit
 * sunlight), and seen through the air) and maps it to the adapted key above, against grey
 * level ground (0.18) under a 45° sun mapped to `day` (`dayCard`). Without the star's illuminance (`lux`, per unit sunlight) the
 * key stays at day. `skyAt` is the night sky's own light along a look, before the air, per unit sunlight; `before`, light that
 * hangs before the ground and the cloud (an aurora seen from over it); `airGlow`, the starlight the air scatters, by the height up the sky (night-air.ts). Capped at a camera's range (camera.ts AUTO_RANGE).
 */
export function adaptedExposureView(ga: GroundAir, day: number, sun: readonly number[], z0: number, looks: readonly ViewSample[], lux = 0, lampAt?: (l: ViewSample) => number, starSky = 0, pools: readonly { L: number; share: number }[] = [], glowAt?: (l: ViewSample) => number, skyAt?: (d: readonly number[]) => number, cloudAt?: (d: readonly number[]) => { hides: number; L: number }, groundGlow = 0, shadeAt?: { sun(l: ViewSample): number; sky(clear: number, z: number): number }, eclipse?: EclipseLight | null, before?: (d: readonly number[]) => number, airGlow?: (up: number) => number): number {
  const T = [0, 0, 0];
  const E = [0, 0, 0];
  const S = [0, 0, 0];
  const tr = [0, 0, 0];
  const ref = dayCard(ga);
  if (!looks.length) return adaptedExposureIn(ga, day, sun[2]!, z0);
  const read: MeterLook[] = [];
  for (const l of looks) {
    let L: number;
    if (!l.hit) {
      skyRadiance(ga, z0, l.d, sun, S, 12);
      // What an eclipse leaves of it there (ground-worlds.ts), as it is drawn.
      L = S[1]! * (eclipse ? skyLeftAlong(eclipse, l.d, 1) : 1);
      // The night sky behind the air (`skyAt`: the band, the nebulae and the stars' mean, as drawn). Without it a look up
      // on a moonless night met nothing at all, and Auto opened until the sky it had not counted was white (22 Dec 2026).
      if (skyAt && l.d[2]! > 0) {
        sunThrough(ga, z0, l.d[2]!, T);
        L += skyAt(l.d) * T[1]!;
      }
      if (airGlow) L += airGlow(l.d[2]!);
    } else {
      const h = l.hit;
      const muS = sun[2]!;
      sunThrough(ga, Math.max(0, h.z_m), muS, T);
      skyOnGround(ga, muS, Math.max(0, h.z_m), E);
      const cosI = Math.max(0, h.n[0]! * sun[0]! + h.n[1]! * sun[1]! + h.n[2]! * sun[2]!);
      // The sun reflected as the drawn ground reflects it (gpu-ground.ts sunReflect's twin), not as a matt surface: a
      // dusty ground under a low sun seen away from it is several times a matt one's (the Moon at dusk, 11 Dec).
      const toEye = [-l.d[0]!, -l.d[1]!, -l.d[2]!];
      const mu = h.n[0]! * toEye[0]! + h.n[1]! * toEye[1]! + h.n[2]! * toEye[2]!;
      const ratio = h.kind !== undefined && h.kind >= 0 && h.kind < STRUCTURES.length && cosI > 0 ? sunRatio(h.kind, cosI, Math.max(1e-3, mu), sun[0]! * toEye[0]! + sun[1]! * toEye[1]! + sun[2]! * toEye[2]!) : 1;
      // Under a cloud deck, the shade that lies on it (ground-weather.ts `deckMeter`).
      if (eclipse) ((E[1] = E[1]! * eclipse.ground[1]), (T[1] = T[1]! * eclipse.light[1]));
      const skyLight = shadeAt ? shadeAt.sky(E[1]! + starSky, h.z_m) : E[1]! + starSky;
      const sunHere = T[1]! * (shadeAt ? shadeAt.sun(l) : 1);
      // Under a roof, as the picture lights it: the sky, and the sunlit ground outside thrown on by the rock, by its share.
      const lit = h.share !== undefined ? (h.albedo * h.share * (skyLight + h.albedo * Math.max(0, muS) * sunHere)) / Math.PI : (h.albedo * (cosI * sunHere * ratio + skyLight * (1 + h.n[2]!) * 0.5)) / Math.PI;
      let mirror = 0;
      const wet = Number(h.wet ?? 0);
      if (wet > 0) {
        const dn = l.d[0]! * h.n[0]! + l.d[1]! * h.n[1]! + l.d[2]! * h.n[2]!;
        const r = [l.d[0]! - 2 * dn * h.n[0]!, l.d[1]! - 2 * dn * h.n[1]!, Math.max(0.02, l.d[2]! - 2 * dn * h.n[2]!)];
        skyRadiance(ga, Math.max(0, h.z_m), r, sun, S, 8);
        mirror = (0.02 + 0.98 * (1 - Math.min(1, Math.abs(dn))) ** 5) * S[1]! * (eclipse ? skyLeftAlong(eclipse, r, 1) : 1);
      }
      scatterAlong(ga, z0, l.d, sun, h.dist_m, S, 8, tr);
      if (eclipse) S[1] = S[1]! * eclipse.ground[1];
      // A lamp's light on the ground here (one light system), in the same units, reflected as the sun's is.
      const lamp = lampAt ? (h.albedo * lampAt(l)) / Math.PI : 0;
      L = (lit + mirror * wet + lamp + groundGlow * (1 - wet)) * tr[1]! + (S[1]! + (airGlow ? airGlow(0) * (1 - tr[1]!) : 0)) * (h.share ?? 1);
    }
    // A lamp's beam lit in the air along the look (lights.ts `lampGlow`), as the picture draws it: in dusty or thick
    // air at night it can be the brightest thing in view (Mars at night, 11 Dec).
    if (glowAt) L += glowAt(l);
    // The cloud deck, in front of what it hides (ground-weather.ts `deckSeen`).
    // None of it is in front of rock under a roof: read through it, a cave was exposed for the bright sky outside.
    if (cloudAt && l.hit?.share === undefined) {
      const c = cloudAt(l.d);
      L = L * (1 - c.hides) + c.L * c.hides;
    }
    if (before) L += before(l.d);
    read.push({ L, w: l.w ?? 1 });
  }
  return openedTo(read, pools, ref, day, lux);
}

/** The exposure for what the meter read: `read` the looks, `pools` the lamps' pools, `ref` grey ground's light by day. */
function openedTo(read: MeterLook[], pools: readonly { L: number; share: number }[], ref: number, day: number, lux: number): number {
  // Lamps' pools (lights.ts `lampPoolLooks`), each by its share of the frame: the grid is too coarse to find them.
  // A light only adds: one fainter than what is there already (a flame's pool on sunlit ground) never reads as a dark
  // patch, or the picture jumps brighter as the pool comes into the frame (a lander coming down by day, 29 Dec 2026).
  const W = read.reduce((x, l) => x + l.w, 0);
  const without = pools.length ? meterLuminance(read) : 0;
  for (const p of pools) read.push({ L: Math.max(p.L, without), w: p.share * W });
  // The camera's meter (camera.ts): centre-weighted linear light.
  const La = meterLuminance(read);
  // Opened as far as a camera can go (camera.ts AUTO_RANGE), so a moonless night's starlit ground still shows; the
  // adapted key keeps it reading as night.
  // Brighter than the day card, it closes only as far as keeps the brightest look under white, and never past the card: a
  // reflected-light meter cannot tell pale ground from strong light, and drew sunlit sand and snow as mid-grey under a
  // sky two stops too dark (Kennedy at midday on the PC, 29 Dec 2026).
  const brightest = read.reduce((m, l) => Math.max(m, l.L), 0);
  const open = La > ref ? Math.max(ref / La, Math.min(1, METER_WHITE / Math.max(brightest * day, 1e-12))) : Math.min(AUTO_RANGE, ref / Math.max(La, ref / AUTO_RANGE));
  const key = lux > 0 ? Math.max(AUTO_DIM_FLOOR, adaptedKey(La * lux) / adaptedKey(ref * lux)) : 1;
  return day * open * key;
}

/**
 * The same meter inside a cave on a world with no air, where there is no sky light to read: the rock by the share of the
 * sunlit ground's light that reaches it, an open cut's rock by the sun itself, the lamps, and black where a look comes
 * out to space. Without it a cave under the Moon was exposed for the sunlit ground over its roof, lamp or no lamp.
 */
export function airlessCaveExposure(day: number, sun: readonly number[], looks: readonly ViewSample[], lux = 0, lampAt?: (l: ViewSample) => number, pools: readonly { L: number; share: number }[] = []): number {
  const up = Math.max(0, sun[2]!);
  const read = looks.map((l): MeterLook => {
    const h = l.hit;
    if (!h) return { L: 0, w: l.w ?? 1 };
    const light = h.share !== undefined ? h.share * h.albedo * up : Math.max(0, h.n[0]! * sun[0]! + h.n[1]! * sun[1]! + h.n[2]! * sun[2]!);
    return { L: (h.albedo * (light + (lampAt?.(l) ?? 0))) / Math.PI, w: l.w ?? 1 };
  });
  return openedTo(read, pools, (0.18 * Math.SQRT1_2) / Math.PI, day, lux);
}

/** How far a look goes for the ground where nobody gives the world's size, metres. */
const FAR_LOOK_M = 3e4;
/** Points of each look's box of the picture at which its ground is asked for. */
const PARTS = 16;
/**
 * The looks the eye adapts to: a 6 × 4 grid over the view, its boxes parted where ground meets sky (eye at camera-relative origin, height z0 in the site's
 * frame), each ray walked out in growing steps until it passes under the ground (`groundZ`), then halved four times.
 * Normals from the ground's own heights either side; albedo, and whether it is a liquid, from `surfaceAt`. From inside a
 * cave, `cave` says what each look meets there (cave-looks.ts), and one that comes out goes on from where it does.
 * With `radius_m`, the ground falls away by the world's curve and is looked for as far as it can be seen.
 */
export function viewLooks(o: { eye: readonly number[]; forward: readonly number[]; up: readonly number[]; fovY: number; aspect: number; radius_m?: number }, levelZ: (x: number, y: number) => number, surfaceAt: (x: number, y: number) => { albedo: number; wet?: boolean; kind?: number }, cave?: ((d: readonly number[]) => CaveLook) | null): ViewSample[] {
  const f = o.forward;
  const fl = Math.hypot(f[0]!, f[1]!, f[2]!) || 1;
  const F = [f[0]! / fl, f[1]! / fl, f[2]! / fl];
  const r0 = [F[1]! * o.up[2]! - F[2]! * o.up[1]!, F[2]! * o.up[0]! - F[0]! * o.up[2]!, F[0]! * o.up[1]! - F[1]! * o.up[0]!];
  const rl = Math.hypot(r0[0]!, r0[1]!, r0[2]!) || 1;
  const Rt = r0.map((x) => x / rl);
  const U = [Rt[1]! * F[2]! - Rt[2]! * F[1]!, Rt[2]! * F[0]! - Rt[0]! * F[2]!, Rt[0]! * F[1]! - Rt[1]! * F[0]!];
  const ty = Math.tan(o.fovY / 2);
  const tx = ty * o.aspect;
  const [ex, ey, ez] = [o.eye[0]!, o.eye[1]!, o.eye[2]!];
  // From high up the ground in view lies as far off as the world's curve lets it be seen (17 km over the Moon, 250 km).
  const R = o.radius_m;
  const reach = R ? Math.max(FAR_LOOK_M, 1.5 * horizonDistance(Math.max(0, ez - levelZ(ex, ey)), R)) : FAR_LOOK_M;
  const groundZ = R ? (x: number, y: number) => levelZ(x, y) - curveDrop(Math.hypot(x - ex, y - ey), R) : levelZ;
  const above = (t: number, d: number[]) => ez + t * d[2]! - groundZ(ex + t * d[0]!, ey + t * d[1]!);
  const along = (pu: number, pv: number): number[] => {
    const a = pu * tx;
    const b = pv * ty;
    const v = [F[0]! + a * Rt[0]! + b * U[0]!, F[1]! + a * Rt[1]! + b * U[1]!, F[2]! + a * Rt[2]! + b * U[2]!];
    const l = Math.hypot(v[0]!, v[1]!, v[2]!);
    return v.map((x) => x / l);
  };
  const meets = (pu: number, pv: number): boolean => {
    const d = along(pu, pv);
    for (let t = 0.5; t < reach; t *= 1.4) if (above(t, d) < 0) return true;
    return false;
  };
  /** What a look's own box of the picture holds, its mean: one point of it took a whole twenty-fourth of the picture from
   * bright water to dull sand as the shore passed (Ixora's sea going, 29 Dec 2026). On the level of the ground it meets. */
  const part = (i: number, v0: number, v1: number, z: number) => {
    let [albedo, wet, of] = [0, 0, 0];
    for (let q = 0; q < PARTS; q++) {
      // No two at one height in the picture, nor across the six looks of a row: a straight shore passes them one by one.
      const d = along(((i + halton(q + 1, 2)) / 6) * 2 - 1, v0 + ((v1 - v0) * (q + (i + 0.5) / 6)) / PARTS);
      const t = (z - ez) / d[2]!;
      if (!(t > 0 && t < reach)) continue;
      const s = surfaceAt(ex + t * d[0]!, ey + t * d[1]!);
      ((albedo += s.albedo), (wet += s.wet ? 1 : 0), of++);
    }
    return of ? { albedo: albedo / of, wet: wet / of } : null;
  };
  /** What the view meets at the middle of column `i`'s box from `v0` to `v1` of the picture, -1 to 1. */
  const look = (i: number, v0: number, v1: number): ViewSample => {
    const [pu, pv] = [((i + 0.5) / 6) * 2 - 1, (v0 + v1) / 2];
    const d = along(pu, pv);
    let hit: ViewSample["hit"] = null;
    const met = cave?.(d);
    // Rock with all the daylight is an open cut's, which the sun reaches too.
    if (met && "n" in met) hit = { dist_m: met.dist_m, z_m: ez + met.dist_m * d[2]!, n: met.n, albedo: met.albedo, ...(met.share < 0.99 ? { share: met.share } : {}) };
    const from = met && "out_m" in met ? met.out_m : 0;
    let lo = from;
    for (let t = from + 0.5; !hit && t < reach; t *= 1.4) {
      if (above(t, d) < 0) {
        let hi = t;
        for (let k = 0; k < 4; k++) {
          const m = (lo + hi) / 2;
          if (above(m, d) < 0) hi = m;
          else lo = m;
        }
        const x = ex + hi * d[0]!;
        const y = ey + hi * d[1]!;
        const e = Math.max(1, 0.02 * hi);
        const gx = (groundZ(x + e, y) - groundZ(x - e, y)) / (2 * e);
        const gy = (groundZ(x, y + e) - groundZ(x, y - e)) / (2 * e);
        const nl = Math.hypot(gx, gy, 1);
        const sf = surfaceAt(x, y);
        const z = groundZ(x, y);
        const mean = part(i, v0, v1, z) ?? { albedo: sf.albedo, wet: sf.wet ? 1 : 0 };
        hit = { dist_m: hi, z_m: z, n: [-gx / nl, -gy / nl, 1 / nl], albedo: mean.albedo, ...(mean.wet > 0 ? { wet: mean.wet } : {}), ...(sf.kind !== undefined && sf.kind >= 0 ? { kind: sf.kind } : {}) };
        break;
      }
      lo = t;
    }
    return { d, hit };
  };
  const out: ViewSample[] = [];
  for (let i = 0; i < 6; i++) {
    const u = ((i + 0.5) / 6) * 2 - 1;
    // Each box of the grid is read at its middle; one that the line between ground and sky crosses is read in its two
    // parts. Read whole, a row of boxes crossing the horizon flipped at once and the picture jumped by as much as a quarter
    // (a glide, 29 Dec 2026).
    const read = (v0: number, v1: number) => {
      const v = (v0 + v1) / 2;
      const l = look(i, v0, v1);
      out.push({ ...l, w: (centreWeight(u, v) * (v1 - v0)) / 0.5 });
    };
    let line = -1;
    if (cave) line = Number.NaN;
    else {
      // Ground lies under sky all the way up a column, so the line is found by halving.
      for (let step = 1; step > 0.01; step /= 2) if (meets(u, line + step)) line += step;
    }
    for (let v0 = -1; v0 < 1; v0 += 0.5) {
      const v1 = v0 + 0.5;
      if (line > v0 && line < v1) {
        read(v0, line);
        read(line, v1);
      } else read(v0, v1);
    }
  }
  return out;
}

export const GROUND_AIR_REFS = [
  { what: "Diffraction carries half the extinction of grains much larger than the wavelength (extinction paradox)", cite: "van de Hulst 1957, Light Scattering by Small Particles, section 8.22; Bohren and Huffman 1983, section 4.4", url: "https://doi.org/10.1002/9783527618156" },
  { what: "The eye's adapted key falls with the adapting luminance", cite: "Krawczyk et al. 2005 (with Myszkowski and Seidel), Lightness perception in tone reproduction for HDR images, Computer Graphics Forum 24(3), 635", url: "https://doi.org/10.1111/j.1467-8659.2005.00888.x" },
  { what: "Exposure from the log-average luminance of the scene", cite: "Reinhard, Stark, Shirley and Ferwerda 2002, Photographic tone reproduction for digital images, ACM TOG 21(3), 267", url: "https://doi.org/10.1145/566654.566575" },
  { what: "Mars's blue sunset from forward scattering by dust", cite: "Ehlers et al. 2014, Applied Optics 53, 1808", url: "https://doi.org/10.1364/AO.53.001808" },
];

/**
 * The brightest the star's disc is drawn, in the drawing's units (its light at the top of the air is 1). A disc the
 * Sun's size from Earth is some 14,000 of them, which only fills the glare's sums; it is held to a fiftieth of that,
 * and a wider star, whose light is spread over more sky, is drawn at its own (fudge register, "The star's disc is held").
 */
export const DISC_MOST = 0.02 / (Math.PI * 0.0047 * 0.0047);

/** The least share of a star's light its disc is drawn with, so that the smallest is still a bright point (fudge register, as above). */
const POINT_LEAST = 1e-5;

/**
 * Radiance of a star's disc of angular radius `r` (radians), its light at the eye 1, as it is drawn. A star narrower
 * than a pixel is drawn wider, at `drawn`: the light its own disc is held to is spread over that, so its glare is that
 * of the star and not of the pixel, and a white dwarf is a point at every size of picture. `beside` is the brightest of
 * the night's stars drawn with it, whose light is not held: a world's own star is never drawn fainter than one of them.
 */
export function discRadiance(r: number, drawn = r, beside = 0): number {
  const share = Math.max(POINT_LEAST, Math.min(1, beside), Math.min(1, DISC_MOST * Math.PI * Math.sin(r) ** 2));
  return Math.min(DISC_MOST, share / (Math.PI * Math.sin(Math.max(r, drawn)) ** 2));
}

/** A star's disc's light over its light here with nothing held back: what its corona is told against. */
export const trueDisc = (r: number): number => 1 / (Math.PI * Math.sin(r) ** 2);

/** The corona shows its shape where it is brighter than white no nearer the edge than this, in the star's radii. */
export const CORONA_WHITE_AT = 1.2;
/** The most the picture is held down for it: five stops, so the land and the sky round it are not lost. */
const CORONA_HOLD = 1 / 32;

/** The exposure held down for the corona of a hidden star in the picture (fudge register, EC3-sky-from-the-ground). `radiance`: the corona's at CORONA_WHITE_AT, after the air. */
export function holdCorona(exposure: number, radiance: number): number {
  return Math.min(exposure, Math.max(CORONA_HOLD * exposure, 1 / Math.max(1e-12, radiance)));
}

/** Half widths from which a world in the picture is something with a face to look at, and wholly so, radians: a sixth and half a degree. */
const WORLD_COUNTS = [0.003, 0.009] as const;

/**
 * The exposure held down for a world wide enough to show a face, so that it is no white hole: as far as the day's own
 * (`day`) where the star is up, for there is nothing darker to see by; at night two stops, as the night land needs the rest.
 */
export function holdWorld(exposure: number, radiance: number, r: number, day: number, sunlit: boolean): number {
  const least = sunlit ? Math.min(exposure, day) : DISC_HOLD * exposure;
  const most = Math.max(least, FACE_WHITE / Math.max(1e-9, radiance));
  const u = Math.min(1, Math.max(0, (r - WORLD_COUNTS[0]) / (WORLD_COUNTS[1] - WORLD_COUNTS[0])));
  return exposure <= most ? exposure : exposure * (most / exposure) ** (u * u * (3 - 2 * u));
}

/** A star's disc this wide (its angular radius, radians) begins to be something to look at, and at the second fills the eye: 2 and 9 degrees. */
const DISC_COUNTS = [0.035, 0.16] as const;
/** The brightest a disc that fills the eye is exposed, against white. */
const DISC_WHITE = 1.5;
/** And the most it is held down for one, so the ground it lights is never lost: two stops. */
const DISC_HOLD = 1 / 4;

/**
 * The exposure held down for a star that fills the view: as a photographer holds a highlight that is the subject, so
 * that its face shows and is not a white hole (fudge register, GD1-disc-exposure). `radiance` is the disc's as it is
 * drawn, after the air. The Sun from Earth, a quarter of a degree, is left to burn as it does in any picture.
 */
export function holdDisc(exposure: number, radiance: number, r: number): number {
  const most = Math.max(DISC_HOLD * exposure, DISC_WHITE / Math.max(1e-9, radiance));
  return exposure <= most ? exposure : exposure * (most / exposure) ** fills(r);
}

/** How far along from `a` to `b` a radius is, 0 to 1, eased at both ends. */
function ramp(r: number, [a, b]: readonly [number, number]): number {
  const u = Math.min(1, Math.max(0, (r - a) / (b - a)));
  return u * u * (3 - 2 * u);
}
/** How far a disc this wide is the thing looked at, 0 to 1. */
const fills = (r: number): number => ramp(r, DISC_COUNTS);

/** A star's face is drawn with its middling part here against white, so that its brighter cells show too. */
const FACE_WHITE = 0.75;

/**
 * A disc the Sun's size from Earth (its angular radius, radians) burns into its own glare, as it does in any picture; one
 * twice as wide has an edge to be seen, and is drawn no brighter than `DISC_EDGED` of white once exposed. Brighter, its
 * glare stood several times wider than the disc and over the land in front, so a Sun going down behind Mercury's
 * horizon shrank and never sank (fudge register, GD1-star-disc-held).
 */
const DISC_EDGES = [0.0047, 0.0094] as const;
const DISC_EDGED = 12;

/**
 * What a wide star's face is dimmed by where the ground's exposure would still burn it out: first so that its edge shows
 * past its glare, and then, wide enough to fill the eye, to where the space views draw a star's face whatever they are
 * exposed for (fudge register, GD1-star-disc-held). `brightest` is the exposed radiance of its strongest colour. 1: not dimmed.
 */
export function faceDim(brightest: number, r: number): number {
  const edged = brightest <= DISC_EDGED ? 1 : (DISC_EDGED / brightest) ** ramp(r, DISC_EDGES);
  const left = brightest * edged;
  return edged * (left <= FACE_WHITE ? 1 : (FACE_WHITE / left) ** fills(r));
}
