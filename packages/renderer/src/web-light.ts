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
//   matter. Each parcel is a Gaussian of light the shape its matter has today: the second moment of the starting cell
//   as the Zel'dovich step has carried and deformed it ((c²/12) D Dᵀ, D the step's own deformation read from where
//   the neighbouring parcels went). Matter squeezed into a filament is a needle along it, in a sheet a disc, spread
//   through a void a wide faint haze: the strips are the matter's own shape, not drawn on. Seen through, the light
//   adds along the line of sight: a filament's brightness is its own column of stars.
//
// Fudge register "web light: the light below the floor": its share follows matter (a galaxy bias of 1, the
// peak-background split for haloes near the characteristic mass; Mo and White 1996), today's mean at every time, and
// one colour, the listed galaxies' light-weighted mix.
import type { Vec3 } from "./frames.ts";
import { galaxyLight, webParcelPlaces, type WebCubeData, type WebGalaxyData } from "./web-cube.ts";
import { aheadShare } from "./soft-volumes.ts";
import { lampRgb, luminousEfficacy } from "./lights.ts";
import { constant, longTimeWords } from "../../ui-contract/src/index.ts";

export const WEB_GLOW = {
  /**
   * The universe's mean visible light per comoving volume today, L☉ Mpc⁻³: (1.84 ± 0.04) × 10⁸ h L☉ Mpc⁻³ in the r
   * band at z = 0.1 (Blanton et al. 2003, ApJ 592, 819), at h = 0.674. Editable.
   */
  j_lsun_mpc3: 1.84e8 * 0.674,
  /** Light per matter by how crowded the matter is (1: light follows matter; Mo and White 1996). */
  bias: 1,
  /**
   * The narrowest a parcel's light is drawn along any axis, as a share of the cell it started in: added in quadrature
   * to its shape, since the field was smoothed before the step and no structure finer than that was read.
   */
  floor_share: 0.18,
  /**
   * How near a listed galaxy counts as a point, display Mpc: its light falls as 1/(d² + near²), drawn and metered
   * alike. A bare inverse square has no top, so on a flight in, a galaxy passing the camera flared across the frame
   * for one picture and pulled the meter down, dimming the whole web. From outside a cube it changes nothing to see.
   */
  near_mpc: 8,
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
  /** Each emitter's shape, its covariance in display units² (xx yy zz xy xz yz), as gpu-light-cloud.ts takes it. */
  shape: Float32Array;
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

  // Each parcel's light at its own place (no scatter: the Gaussian is the spread), shaped as its matter is.
  const { at, index, cell, shape } = webParcelPlaces(v, shrink, margin, { scatter: false });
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
  const floor2 = (WEB_GLOW.floor_share * cell * shrink) ** 2;
  for (let j = 0; j < n; j++) {
    // The shape with its floor; its width for the light's sum is the geometric mean, det^(1/6).
    const S = shape.subarray(6 * j, 6 * j + 6);
    for (let a = 0; a < 3; a++) S[a] = S[a]! + floor2;
    const det = S[0]! * (S[1]! * S[2]! - S[5]! * S[5]!) - S[3]! * (S[3]! * S[2]! - S[5]! * S[4]!) + S[4]! * (S[3]! * S[5]! - S[1]! * S[4]!);
    const s = Math.cbrt(Math.sqrt(Math.max(det, floor2 ** 3)));
    const lm = wsum > 0 ? (glow * SUN_LM * weight[j]!) / wsum : 0;
    // A round Gaussian's column over its middle: L / (2π σ²); luminance is that over 4π steradians (the shape keeps
    // the whole light: gpu-light-cloud.ts draws its projection).
    const sm = s * MPC_M;
    const i0 = lm / (4 * Math.PI * 2 * Math.PI * sm * sm);
    sigma[j] = s;
    rgb[3 * j] = c[0] * i0;
    rgb[3 * j + 1] = c[1] * i0;
    rgb[3 * j + 2] = c[2] * i0;
    lum[j] = lm;
  }
  return { at, sigma, rgb, shape, lum, points: Float32Array.from(pts), points_rgb: Float32Array.from(prgb), points_lum: Float64Array.from(plum), index, points_of: Uint32Array.from(pof), listed_lsun: listed, glow_lsun: glow, colour_k };
}

/**
 * What the camera's meter reads looking at the web, cd/m²: the light reaching the eye from everything in the frame
 * over the frame's solid angle (a meter's linear mean). `eye`, `forward`, `up` in display units, as drawn. What `fade`
 * leaves out of the picture is left out of the reading too.
 */
export function webGlowMeter(w: WebLightCloud, view: { eye: Vec3; forward: Vec3; up: Vec3; fovY: number; aspect: number }, fade: { centre: Vec3; radius: number; inside: number } | null = null): number {
  const { eye, forward: f, up: u } = view;
  const r: Vec3 = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
  const ty = Math.tan(view.fovY / 2);
  const tx = ty * view.aspect;
  let lux = 0;
  const near2 = WEB_GLOW.near_mpc ** 2;
  const add = (at: Float32Array, lum: Float64Array, sigma: Float32Array | null) => {
    for (let i = 0; i < lum.length; i++) {
      const x = at[3 * i]! - eye[0];
      const y = at[3 * i + 1]! - eye[1];
      const z = at[3 * i + 2]! - eye[2];
      const d = x * f[0] + y * f[1] + z * f[2];
      if (d <= 0) continue;
      // How much of it the frame holds: it crosses the edge over its own width, not in one step.
      const wide = sigma ? sigma[i]! : WEB_GLOW.near_mpc;
      const held = (past: number) => Math.max(0, Math.min(1, 0.5 + past / (2 * wide)));
      const seen = held(d * tx - Math.abs(x * r[0] + y * r[1] + z * r[2])) * held(d * ty - Math.abs(x * u[0] + y * u[1] + z * u[2]));
      // What comes level with the eye thins out rather than going in one step, as the glows are drawn to (`ahead`).
      const left = fade && (at[3 * i]! - fade.centre[0]) ** 2 + (at[3 * i + 1]! - fade.centre[1]) ** 2 + (at[3 * i + 2]! - fade.centre[2]) ** 2 < fade.radius ** 2 ? fade.inside : 1;
      const share = seen * left * aheadShare(d, wide);
      if (share <= 0) continue;
      // Inside a glow its light comes from all round: count it as seen from its own width. A point stops growing close by.
      const r2 = x * x + y * y + z * z;
      const d2 = (sigma ? Math.max(r2, sigma[i]! * sigma[i]!) : r2 + near2) * MPC_M * MPC_M;
      lux += (share * lum[i]!) / (4 * Math.PI * d2);
    }
  };
  add(w.at, w.lum, w.sigma);
  add(w.points, w.points_lum, null);
  const omega = 4 * Math.asin(Math.sin(Math.atan(tx)) * Math.sin(Math.atan(ty)));
  return lux / omega;
}

export { longTimeWords };
