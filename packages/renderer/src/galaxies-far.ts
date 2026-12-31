// The galaxies nearby in 3D by quick type (UR4; one render engine design 18.3; Alex, 19 Dec 2026: "you only need to do a
// quick assessment of elliptical spiral, etc. to do that view"). Each galaxy the kernel's sky knows is a handful of soft
// emitters at its own place, in real units, made by rule from its type, size, tilt, colour and star formation: the same
// rules as its type picture (galaxy-types.ts). They are drawn by the one Light mechanism (gpu-light-cloud.ts), so far off
// a galaxy is one spot of its whole light and near to it is a disc with arms, with nothing swapped between.
//
// The profiles are the Sersic laws of galaxy-types.ts as sums of Gaussians (Emsellem, Monnet and Bacon 1994, A&A 285,
// 723), fitted here to each law weighted by its light out to 6 (exponential) and 10 (n = 4) half-light radii.
import { colourOutside, constant, nearbyAt, type NearGalaxy } from "../../ui-contract/src/index.ts";
import type { Vec3 } from "./frames.ts";
import { seedOf } from "./galaxy-light.ts";
import { bvTemperature, GALAXY_LIGHT, GALAXY_TYPES, youngShare } from "./galaxy-types.ts";
import { lampRgb, luminousEfficacy } from "./lights.ts";
import { galaxyLight } from "./web-cube.ts";

/** Widths in half-light radii and shares of the light. The two laws' whole light is 1. */
export const PROFILE = {
  disc: { sigma: [0.2, 0.5, 0.95, 1.5], share: [0.0315, 0.2612, 0.4578, 0.2496] },
  bulge: { sigma: [0.03, 0.12, 0.4, 1.1, 3.0], share: [0.0264, 0.1214, 0.2697, 0.3108, 0.2716] },
} as const;

/** Stand-ins (fudge GZ-F14, with the type pictures'): a disc's thickness over its width, the clumps an arm is laid as and
 * their width and reach in half-light radii, and the clumps of a broken galaxy. */
export const FAR_SHAPES = { thick: 0.12, arm_clumps: 11, arm_from: 0.35, arm_to: 2.3, arm_wide: 0.16, lumps: 7, lump_wide: 0.3 } as const;

/** The Sun in V (Willmer 2018, ApJS 236, 47, Vega). */
const SUN_V = 4.81;
const SUN_LM = constant("L_sun") * luminousEfficacy(constant("T_sun"));
const MPC_M = 1e6 * constant("pc");

/** Every galaxy's emitters, places in Mpc from home (the observer), brightness in cd/m² (`LightCloud`). */
export interface FarGalaxies {
  at: Float32Array;
  sigma: Float32Array;
  rgb: Float32Array;
  shape: Float32Array;
  /** Which galaxy each emitter is of, an index into `galaxies`. */
  of: Uint32Array;
  galaxies: readonly NearGalaxy[];
  /** Each galaxy's own middle, Mpc. */
  middle: readonly Vec3[];
  /** What the camera is set by: the light-weighted mean of the galaxies' own brightness, cd/m². */
  typical_cd: number;
}

/** Its visible light, L☉: the kernel's own magnitude where it gave one, else by the quick rates the web's light uses. */
export const farLight = (g: Pick<NearGalaxy, "abs_v" | "stellar_mass_msun" | "sfr_msun_yr">): number =>
  g.abs_v !== null ? 10 ** (-0.4 * (g.abs_v - SUN_V)) : galaxyLight({ stars_msun: g.stellar_mass_msun, sfr_msun_yr: g.sfr_msun_yr }).l_sun;

/** Mean brightness inside its half-light radius seen face on, cd/m². */
const meanCd = (l_sun: number, re_mpc: number) => (l_sun * SUN_LM) / 2 / (4 * Math.PI * Math.PI * (re_mpc * MPC_M) ** 2);

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** A galaxy's own axes from how it lies on our sky: its long axis, the other axis of its disc, and its pole. */
export function farAxes(g: Pick<NearGalaxy, "dir" | "inclination_deg" | "position_angle_deg" | "address">): { long: Vec3; across: Vec3; pole: Vec3 } {
  const d = unit(g.dir);
  const flat = Math.hypot(d[0], d[1]);
  const north: Vec3 = flat < 1e-6 ? [1, 0, 0] : unit([-d[2] * d[0], -d[2] * d[1], 1 - d[2] * d[2]]);
  // The position angle runs from up toward the left as we look out.
  const left = cross(north, d);
  const pa = (g.position_angle_deg * Math.PI) / 180;
  const mix = (a: number, x: Vec3, b: number, y: Vec3): Vec3 => [a * x[0] + b * y[0], a * x[1] + b * y[1], a * x[2] + b * y[2]];
  const long = unit(mix(Math.cos(pa), north, Math.sin(pa), left));
  const short = cross(d, long);
  // Which of its two sides leans toward us the sky does not say: a keyed toss.
  const i = ((g.inclination_deg * Math.PI) / 180) * (seedOf(g.address) & 1 ? 1 : -1);
  const pole = unit(mix(-Math.cos(i), d, Math.sin(i), short));
  return { long, across: cross(pole, long), pole };
}

/** A keyed run of numbers from 0 to 1. */
function run(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One soft part of a galaxy, in its own axes and half-light radii: where, how wide along each axis, how far the first
 * two are turned, its share of the light, and whether young stars give it. */
interface Bit {
  x: number;
  y: number;
  wide: readonly [number, number, number];
  turn: number;
  share: number;
  young: boolean;
}

/** The parts of a galaxy by its type; their shares sum to 1. */
export function farParts(g: Pick<NearGalaxy, "address" | "morphology" | "stellar_mass_msun" | "sfr_msun_yr">): Bit[] {
  const T = GALAXY_TYPES[g.morphology] ?? GALAXY_TYPES.dwarf!;
  const S = FAR_SHAPES;
  const next = run(seedOf(g.address));
  const out: Bit[] = [];
  const put = (share: number, wide: Bit["wide"], x = 0, y = 0, turn = 0, young = false) => share > 0 && out.push({ x, y, wide, turn, share, young });
  // An elliptical is a spheroid as round as it looks to be; a bulge is nearly round.
  for (const [k, s] of PROFILE.bulge.sigma.entries()) {
    const w = s * T.bulge_re;
    put(T.bulge * PROFILE.bulge.share[k]!, [w, w, w * (T.bulge >= 1 ? 0.7 : 0.8)]);
  }
  const disc = 1 - T.bulge;
  if (!(disc > 0)) return out;
  const young = Math.min(0.6, youngShare(g.stellar_mass_msun, g.sfr_msun_yr));
  const arms = T.arms > 0 ? Math.max(young, 0.35 * T.arm_contrast) : 0;
  const lumps = T.arms > 0 ? 0 : Math.max(young * 0.8, T.lumps * 0.6);
  const bar = T.bar > 0 ? 0.18 : 0;
  const smooth = disc * (1 - arms - lumps - bar);
  for (const [k, s] of PROFILE.disc.sigma.entries()) put(smooth * PROFILE.disc.share[k]!, [s, s, s * S.thick]);
  const phase = 2 * Math.PI * next();
  if (bar > 0) put(disc * bar, [T.bar * 0.5, T.bar * 0.5 * GALAXY_LIGHT.bar_width, T.bar * 0.5 * GALAXY_LIGHT.bar_width], 0, 0, phase);
  if (arms > 0) {
    const from = Math.max(S.arm_from, T.bar);
    const wind = Math.tan((T.pitch_deg * Math.PI) / 180);
    const laid: { r: number; a: number; w: number }[] = [];
    for (let arm = 0; arm < T.arms; arm++)
      for (let k = 0; k < S.arm_clumps; k++) {
        const u = (k + 0.5 * next()) / S.arm_clumps;
        const r = from * (S.arm_to / from) ** u;
        // As much light as the disc has there, thinning at the arm's end.
        laid.push({ r, a: phase + (2 * Math.PI * arm) / T.arms + Math.log(r / from) / wind, w: r * r * Math.exp(-1.678 * r) * (1 - u ** 4) * (0.7 + 0.6 * next()) });
      }
    const all = laid.reduce((s, l) => s + l.w, 0);
    for (const l of laid) {
      const step = (l.r * Math.log(S.arm_to / from)) / S.arm_clumps / Math.sin(Math.atan(wind));
      const wide = S.arm_wide * (0.6 + 0.5 * l.r);
      put((disc * arms * l.w) / all, [Math.max(wide, 0.55 * step), wide, wide * 0.4], l.r * Math.cos(l.a), l.r * Math.sin(l.a), l.a + Math.PI / 2 - Math.atan(wind), next() < Math.min(1, young / arms));
    }
  }
  if (lumps > 0) {
    const w = Array.from({ length: S.lumps }, () => 0.3 + next());
    const all = w.reduce((s, x) => s + x, 0);
    for (const x of w) {
      const r = 1.3 * Math.sqrt(next());
      const a = 2 * Math.PI * next();
      const wide = S.lump_wide * (0.5 + next());
      put((disc * lumps * x) / all, [wide, wide * (0.6 + 0.4 * next()), wide * 0.4], r * Math.cos(a), r * Math.sin(a), Math.PI * next(), next() < Math.min(1, young / lumps));
    }
  }
  return out;
}

/**
 * The galaxies' emitters. `size`: how many times its own size each is drawn (a readable chart), with the brightness of
 * its face kept. `keep`: a share of its light by galaxy, for one another drawing shows or one at the catalogue's edge.
 */
export function farGalaxies(gs: readonly NearGalaxy[], o: { size?: number; keep?(g: NearGalaxy): number } = {}): FarGalaxies {
  const size = o.size ?? 1;
  const laid = gs.map((g) => farParts(g));
  const n = laid.reduce((a, b) => a + b.length, 0);
  const out = { at: new Float32Array(3 * n), sigma: new Float32Array(n), rgb: new Float32Array(3 * n), shape: new Float32Array(6 * n), of: new Uint32Array(n) };
  const blue = lampRgb(GALAXY_LIGHT.young_k);
  const middle = gs.map((g) => nearbyAt(g) as Vec3);
  let [lights, bright] = [0, 0];
  let i = 0;
  for (const [k, g] of gs.entries()) {
    const re = Math.max(0.05, g.half_light_kpc) / 1e3;
    const l = farLight(g);
    lights += l;
    bright += l * meanCd(l, re);
    const lm = l * SUN_LM * size * size * (o.keep?.(g) ?? 1);
    const ax = farAxes(g);
    const old = lampRgb(bvTemperature(colourOutside(g)));
    const m = middle[k]!;
    const R = re * size;
    for (const b of laid[k]!) {
      const [c, s] = [Math.cos(b.turn), Math.sin(b.turn)];
      const e1 = [0, 1, 2].map((q) => c * ax.long[q]! + s * ax.across[q]!);
      const e2 = [0, 1, 2].map((q) => c * ax.across[q]! - s * ax.long[q]!);
      const v = b.wide.map((w) => (w * R) ** 2) as [number, number, number];
      const S = (p: number, q: number) => v[0] * e1[p]! * e1[q]! + v[1] * e2[p]! * e2[q]! + v[2] * ax.pole[p]! * ax.pole[q]!;
      const sigma = R * Math.cbrt(b.wide[0] * b.wide[1] * b.wide[2]);
      const cd = (lm * b.share) / (8 * Math.PI ** 2 * (sigma * MPC_M) ** 2);
      const tint = b.young ? blue : old;
      for (let q = 0; q < 3; q++) {
        out.at[3 * i + q] = m[q]! + R * (b.x * ax.long[q]! + b.y * ax.across[q]!);
        out.rgb[3 * i + q] = tint[q]! * cd;
      }
      out.shape.set([S(0, 0), S(1, 1), S(2, 2), S(0, 1), S(0, 2), S(1, 2)], 6 * i);
      out.sigma[i] = sigma;
      out.of[i] = k;
      i++;
    }
  }
  return { ...out, galaxies: gs, middle, typical_cd: lights > 0 ? bright / lights : 0 };
}

/**
 * The same emitters with each galaxy moved by its own step, Mpc (`by` gives the step at a galaxy's index, null for none):
 * the web sets a galaxy down a few megaparsecs from where the sky's catalogue has it, and on the way in it goes from the
 * one place to the other, so what was a spot in the web is the galaxy it becomes.
 */
export function movedGalaxies(f: FarGalaxies, by: (i: number) => Vec3 | null, share: number, out: Float32Array = new Float32Array(f.at.length)): Float32Array {
  out.set(f.at);
  let last = -1;
  let step: Vec3 | null = null;
  for (let i = 0; i < f.of.length; i++) {
    if (f.of[i] !== last) step = by((last = f.of[i]!));
    if (step) for (let q = 0; q < 3; q++) out[3 * i + q] = f.at[3 * i + q]! + share * step[q]!;
  }
  return out;
}

/** A galaxy's middle grey in the picture, and the size, Mpc, under which it is a point: a pixel wider than that gathers
 * less of its light than it is bright, so the exposure is longer by as much (fudge UR4-galaxies-nearby-in-3d). */
export const FAR_EXPOSURE = { grey: 0.18, point_mpc: 1.2e-3, most: 1000 } as const;

/** How many times longer a camera exposes for galaxies when a pixel is `pixel_mpc` across: 1 near, more once they are points. */
export const farLonger = (pixel_mpc: number): number => Math.min(FAR_EXPOSURE.most, 1 + (pixel_mpc / FAR_EXPOSURE.point_mpc) ** 2);
