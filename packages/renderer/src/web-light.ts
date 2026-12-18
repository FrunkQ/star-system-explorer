// The cosmic web's own light in True (Alex, 18 Dec 2026: "strips of light in the blackness, like an ultra-faint
// highway... our mythical camera... gets ridiculous frame settings and times, but it gives people a really good
// impression of how dim it is"). Presentation only: where the light is comes from the kernel's cube (parcels of
// matter where the Zel'dovich step has moved them, and the galaxies its haloes hold); how much from a cited mean.
//
// Two parts, both in real units so the camera's meter reads them as it reads a world's ground:
// - The galaxies the kernel lists (above its mass floor) are point sources: each its own visible light (galaxyLight),
//   drawn as flux over one pixel.
// - Everything below the floor (the dwarfs too faint and too many to list, and the light between them) is the
//   universe's mean visible light per volume less what the listed galaxies carry, shared among the parcels of
//   matter. Each parcel is a soft Gaussian of light the size of the room it takes today, so matter squeezed into a
//   filament is a bright narrow strip and matter spread through a void a wide faint haze. Seen through, the light
//   adds along the line of sight: a filament's brightness is its own column of stars.
//
// Fudge register "web light: the light below the floor": its share follows matter (a galaxy bias of 1, the
// peak-background split for haloes near the characteristic mass; Mo and White 1996), today's mean at every time, and
// one colour, the listed galaxies' light-weighted mix.
import type { Vec3 } from "./frames.ts";
import { galaxyLight, webParcelPlaces, type WebCubeData, type WebGalaxyData } from "./web-cube.ts";
import { lampRgb, luminousEfficacy } from "./lights.ts";
import { constant, sayNumber } from "../../ui-contract/src/index.ts";

export const WEB_GLOW = {
  /**
   * The universe's mean visible light per comoving volume today, L☉ Mpc⁻³: (1.84 ± 0.04) × 10⁸ h L☉ Mpc⁻³ in the r
   * band at z = 0.1 (Blanton et al. 2003, ApJ 592, 819), at h = 0.674. Editable.
   */
  j_lsun_mpc3: 1.84e8 * 0.674,
  /** Light per matter by how crowded the matter is (1: light follows matter; Mo and White 1996). */
  bias: 1,
  /** A parcel's glow: its Gaussian width as a share of the side of the room it takes today. */
  width_share: 0.3,
  /** The widest and narrowest glow, as shares of the cell it started in. */
  width_range: [0.18, 1.6] as const,
};

export const WEB_GLOW_REFS = [
  "Blanton et al. 2003, ApJ 592, 819: the galaxy luminosity function and luminosity density at z = 0.1",
  "Mo and White 1996, MNRAS 282, 347: halo bias, the peak-background split",
];

/** The Sun's visible output, lumens (its watts times the luminous efficacy of its own light, about 93 lm/W). */
const SUN_LM = constant("L_sun") * luminousEfficacy(constant("T_sun"));
/** A megaparsec, metres (IAU 2015 B2). */
const MPC_M = 1e6 * constant("pc");

/** The web's light, ready for the GPU (gpu-light-cloud.ts) and the meter. Positions in display units (Mpc). */
export interface WebLightCloud {
  /** Soft emitters: centre (x y z), width sigma (display units), central luminance cd/m² (r g b, linear). */
  at: Float32Array;
  sigma: Float32Array;
  rgb: Float32Array;
  /** Point sources: place (x y z) and r g b of their luminous intensity over a megaparsec squared, lux at 1 Mpc. */
  points: Float32Array;
  points_rgb: Float32Array;
  /** Each emitter's and point's whole luminous output, lumens (the meter's sum; 64-bit, as a galaxy's passes 3e38). */
  lum: Float64Array;
  points_lum: Float64Array;
  /** Which parcel of the cube each emitter is (index into its lists), and which of the galaxies given each point is:
   * what a lens (web-lenses.ts) reads to recolour them. */
  index: Uint32Array;
  points_of: Uint32Array;
  /** L☉: what the listed galaxies give, and what the glow carries. */
  listed_lsun: number;
  glow_lsun: number;
  colour_k: number;
}

/**
 * The web's light from the cube and its galaxies. `shrink` as the cube is drawn (Real: the scale factor); sizes and
 * brightness are worked out in display units, so a shrunk young cube glows brighter per area, as its matter was.
 */
export function webLightCloud(v: WebCubeData, galaxies: readonly WebGalaxyData[] | null, shrink = 1, margin = 0.02): WebLightCloud {
  const lim = (v.extent / 2) * (1 + 2 * margin);
  const pts: number[] = [];
  const prgb: number[] = [];
  const plum: number[] = [];
  const pof: number[] = [];
  let listed = 0;
  let tw = 0;
  let tk = 0;
  for (const [gi, g] of (galaxies ?? []).entries()) {
    const { l_sun, colour_k } = galaxyLight(g);
    if (!(l_sun > 0)) continue;
    const p: Vec3 = [g.position[0] - v.centre[0], g.position[1] - v.centre[1], g.position[2] - v.centre[2]];
    if (Math.abs(p[0]) > lim || Math.abs(p[1]) > lim || Math.abs(p[2]) > lim) continue;
    listed += l_sun;
    tw += l_sun;
    tk += l_sun * colour_k;
    const lm = l_sun * SUN_LM;
    const c = lampRgb(colour_k);
    const k = lm / (4 * Math.PI * MPC_M * MPC_M);
    pts.push(p[0] * shrink, p[1] * shrink, p[2] * shrink);
    prgb.push(c[0] * k, c[1] * k, c[2] * k);
    plum.push(lm);
    pof.push(gi);
  }
  const colour_k = tw > 0 ? tk / tw : 5000;
  const total = WEB_GLOW.j_lsun_mpc3 * v.extent ** 3;
  const glow = Math.max(0, total - listed);

  const { at, index, cell } = webParcelPlaces(v, shrink, margin);
  const n = index.length;
  const weight = new Float64Array(n);
  let wsum = 0;
  for (let j = 0; j < n; j++) {
    const room = Math.max(1e-3, Math.abs(v.room?.[index[j]!] ?? 1));
    // Light per volume ∝ 1 + b δ, δ = 1/room − 1; per parcel, times its room.
    const w = Math.max(0, room * (1 + WEB_GLOW.bias * (1 / room - 1)));
    weight[j] = w;
    wsum += w;
  }
  const c = lampRgb(colour_k);
  const sigma = new Float32Array(n);
  const rgb = new Float32Array(3 * n);
  const lum = new Float64Array(n);
  const [lo, hi] = WEB_GLOW.width_range;
  for (let j = 0; j < n; j++) {
    const room = Math.max(1e-3, Math.abs(v.room?.[index[j]!] ?? 1));
    const s = cell * Math.min(hi, Math.max(lo, WEB_GLOW.width_share * Math.cbrt(room))) * shrink;
    const lm = wsum > 0 ? (glow * SUN_LM * weight[j]!) / wsum : 0;
    // A Gaussian's column over its middle: L / (2π σ²); luminance is that over 4π steradians.
    const sm = s * MPC_M;
    const i0 = lm / (4 * Math.PI * 2 * Math.PI * sm * sm);
    sigma[j] = s;
    rgb[3 * j] = c[0] * i0;
    rgb[3 * j + 1] = c[1] * i0;
    rgb[3 * j + 2] = c[2] * i0;
    lum[j] = lm;
  }
  return { at, sigma, rgb, lum, points: Float32Array.from(pts), points_rgb: Float32Array.from(prgb), points_lum: Float64Array.from(plum), index, points_of: Uint32Array.from(pof), listed_lsun: listed, glow_lsun: glow, colour_k };
}

/**
 * What the camera's meter reads looking at the web, cd/m²: the light reaching the eye from everything in the frame
 * over the frame's solid angle (a meter's linear mean). `eye`, `forward`, `up` in display units, as drawn.
 */
export function webGlowMeter(w: WebLightCloud, view: { eye: Vec3; forward: Vec3; up: Vec3; fovY: number; aspect: number }): number {
  const { eye, forward: f, up: u } = view;
  const r: Vec3 = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
  const ty = Math.tan(view.fovY / 2);
  const tx = ty * view.aspect;
  let lux = 0;
  const add = (at: Float32Array, lum: Float64Array, sigma: Float32Array | null) => {
    for (let i = 0; i < lum.length; i++) {
      const x = at[3 * i]! - eye[0];
      const y = at[3 * i + 1]! - eye[1];
      const z = at[3 * i + 2]! - eye[2];
      const d = x * f[0] + y * f[1] + z * f[2];
      if (d <= 0) continue;
      if (Math.abs(x * r[0] + y * r[1] + z * r[2]) > d * tx || Math.abs(x * u[0] + y * u[1] + z * u[2]) > d * ty) continue;
      // Inside a glow its light comes from all round: count it as seen from its own width.
      const d2 = Math.max(x * x + y * y + z * z, sigma ? sigma[i]! * sigma[i]! : 0) * MPC_M * MPC_M;
      lux += lum[i]! / (4 * Math.PI * d2);
    }
  };
  add(w.at, w.lum, w.sigma);
  add(w.points, w.points_lum, null);
  const omega = 4 * Math.asin(Math.sin(Math.atan(tx)) * Math.sin(Math.atan(ty)));
  return lux / omega;
}

/** A shutter time in words a person can hold: "1/60 s", "40 s", "3 hours", "25 years", "4 million years". */
export function longTimeWords(t: number): string {
  if (!(t > 0) || !Number.isFinite(t)) return "forever";
  if (t < 1) return `1/${Math.round(1 / t)} s`;
  const n = (x: number) => sayNumber(x, 2);
  if (t < 60) return `${n(t)} s`;
  const day = constant("day");
  const year = constant("yr_julian");
  if (t < 3600) return `${n(t / 60)} minutes`;
  if (t < day) return `${n(t / 3600)} hours`;
  if (t < year) return `${n(t / day)} days`;
  const y = t / year;
  if (y < 1e6) return `${n(y)} years`;
  if (y < 1e9) return `${n(y / 1e6)} million years`;
  return `${n(y / 1e9)} billion years`;
}
