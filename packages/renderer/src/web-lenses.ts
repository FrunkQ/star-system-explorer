// The cosmic web's lenses (Alex, 18 Dec 2026: "the lenses we'll use at this level would be structural, pointing out
// structures. And I guess any structures that are more likely to support life... the filters at these levels can
// probably get creative"). One render engine design (UR, section 9): a lens is a rule from a node's facts to its
// emitter's colour and weight, so both are data on the one light cloud (gpu-light-cloud.ts), never a second renderer.
// Presentation only: a lens recolours the light the camera meters; it never changes a fact.
//
// - Structure: every glow keeps its brightness and takes the colour of where its matter is (void, sheet, filament,
//   knot, as the kernel classes each parcel); every galaxy takes the colour of the parcel nearest it; and each group
//   and cluster (haloes from 10¹³ and 10¹⁴ M☉) is marked by a soft haze its own size (R₂₀₀), so the knots read as
//   the places clusters grow.
// - Life: brightness follows the planets that could host life rather than light. After Dayal et al. 2015 (ApJL 810,
//   L2), habitable planets go with a galaxy's stars and fall where supernovae sterilise them, which they do in
//   proportion to the star formation per star: so each galaxy counts its stellar mass times a safety share that falls
//   as its specific star formation passes the Milky Way's. Metallicity is left out (their favoured α = 0, after
//   Buchhave et al. 2012). Fudge register "web lens: where life is likelier".
import { constant } from "../../ui-contract/src/index.ts";
import { galaxyLight, type WebCubeData, type WebGalaxyData, type WebKind } from "./web-cube.ts";
import type { WebLightCloud } from "./web-light.ts";

export type WebLens = "structure" | "life";

export const WEB_LENS = {
  /** Each kind's colour in the structure lens, sRGB; drawn at the glow's own luminance. */
  kinds: { void: "#8a84ff", sheet: "#4fc3c8", filament: "#ffbf5e", knot: "#ff6b6b" } as Record<WebKind, string>,
  /** The haze marking a group or cluster: its colour, the haloes it marks (M☉), and its middle's brightness over the
   * typical knot glow's (a mark, so mapped: Alex's "pointing out structures"). */
  mark: { colour: "#ff5fa2", group_msun: 1e13, cluster_msun: 1e14, over_knots: 2 },
  /** The life lens's colour, sRGB. */
  life: "#5fe08a",
  /**
   * The Milky Way's specific star formation, per year: 1.65 M☉/yr over 6.08 × 10¹⁰ M☉ (Licquia and Newman 2015, ApJ
   * 806, 96). A galaxy forming stars this fast per star keeps half its habitable planets safe; ten times slower, nine
   * in ten. Editable.
   */
  ssfr_ref_yr: 1.65 / 6.08e10,
};

export const WEB_LENS_REFS = [
  "Dayal et al. 2015, ApJL 810, L2: the cosmic habitability of galaxies (stellar mass, metallicity, supernovae)",
  "Buchhave et al. 2012, Nature 486, 375: small planets form at every metallicity",
  "Licquia and Newman 2015, ApJ 806, 96: the Milky Way's stellar mass and star formation",
];

/** A sRGB colour as linear RGB scaled to a luminance of one, so it can carry any brightness. */
export function unitColour(hex: string): [number, number, number] {
  const lin = (i: number) => {
    const c = parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const c: [number, number, number] = [lin(0), lin(1), lin(2)];
  const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return [c[0] / y, c[1] / y, c[2] / y];
}
const luminance = (a: ArrayLike<number>, i: number) => 0.2126 * a[3 * i]! + 0.7152 * a[3 * i + 1]! + 0.0722 * a[3 * i + 2]!;

/** The share of a galaxy's habitable planets supernovae leave alone: one over one plus its specific star formation
 * over the Milky Way's. */
export function lifeSafety(g: Pick<WebGalaxyData, "stars_msun" | "sfr_msun_yr">): number {
  const ssfr = g.stars_msun > 0 ? Math.max(0, g.sfr_msun_yr) / g.stars_msun : Infinity;
  return 1 / (1 + ssfr / WEB_LENS.ssfr_ref_yr);
}

/** A halo's R₂₀₀ today, comoving Mpc: the radius inside which it is 200 times the critical density. */
export function r200Mpc(halo_msun: number): number {
  const h = constant("H0_si");
  const rho = (3 * h * h) / (8 * Math.PI * constant("G"));
  const m = halo_msun * constant("M_sun");
  return Math.cbrt((3 * m) / (4 * Math.PI * 200 * rho)) / (1e6 * constant("pc"));
}

/** The web's light seen through a lens: the same emitters recoloured, and (structure) the marks added after them. */
export interface WebLensLight {
  at: Float32Array;
  sigma: Float32Array;
  rgb: Float32Array;
  points: Float32Array;
  points_rgb: Float32Array;
  groups: number;
  clusters: number;
  /** Life: the share of the planets that could host life that lies below the listed galaxies (in the glow). */
  faint_share?: number;
}

/**
 * The web's light `w` (webLightCloud of `v` and `galaxies`, at `shrink`) through a lens. Structure keeps every
 * emitter's luminance and changes its colour; life moves the brightness from light to safe stellar mass, keeping the
 * whole (so the meter, and the exposure, stay where they were).
 */
export function webLensLight(w: WebLightCloud, v: WebCubeData, galaxies: readonly WebGalaxyData[] | null, lens: WebLens, shrink = 1, marks = lens === "structure"): WebLensLight {
  const out = lens === "life" ? lifeLight(w, galaxies) : structureLight(w, v, shrink);
  return marks ? withMarks(out, w, v, galaxies, shrink) : out;
}

function structureLight(w: WebLightCloud, v: WebCubeData, shrink: number): WebLensLight {
  const colours = Object.fromEntries(Object.entries(WEB_LENS.kinds).map(([k, h]) => [k, unitColour(h)])) as Record<WebKind, [number, number, number]>;
  const kindOf = (j: number): WebKind => (v.environment[w.index[j]!] as WebKind) ?? "sheet";
  const n = w.index.length;
  const rgb = new Float32Array(3 * n);
  for (let j = 0; j < n; j++) {
    const k = kindOf(j);
    const y = luminance(w.rgb, j);
    const c = colours[k] ?? colours.sheet;
    rgb[3 * j] = c[0] * y;
    rgb[3 * j + 1] = c[1] * y;
    rgb[3 * j + 2] = c[2] * y;
  }
  // Each galaxy in the colour of its nearest parcel, found through a grid of buckets two starting cells a side (a void
  // spreads its parcels to about one and a half).
  const side = (2 * v.extent * shrink) / Math.max(1, Math.round(Math.cbrt(v.environment.length)));
  const key = (x: number, y: number, z: number) => `${Math.floor(x / side)},${Math.floor(y / side)},${Math.floor(z / side)}`;
  const buckets = new Map<string, number[]>();
  for (let j = 0; j < n; j++) {
    const kk = key(w.at[3 * j]!, w.at[3 * j + 1]!, w.at[3 * j + 2]!);
    const b = buckets.get(kk);
    if (b) b.push(j);
    else buckets.set(kk, [j]);
  }
  const np = w.points_of.length;
  const prgb = new Float32Array(3 * np);
  for (let i = 0; i < np; i++) {
    const x = w.points[3 * i]!;
    const y = w.points[3 * i + 1]!;
    const z = w.points[3 * i + 2]!;
    let best = -1;
    let bd = Infinity;
    const [bx, by, bz] = [Math.floor(x / side), Math.floor(y / side), Math.floor(z / side)];
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++)
          for (const j of buckets.get(`${bx + a},${by + b},${bz + c}`) ?? []) {
            const d = (w.at[3 * j]! - x) ** 2 + (w.at[3 * j + 1]! - y) ** 2 + (w.at[3 * j + 2]! - z) ** 2;
            if (d < bd) ((bd = d), (best = j));
          }
    const c = best >= 0 ? colours[kindOf(best)] ?? colours.sheet : colours.sheet;
    const l = luminance(w.points_rgb, i);
    prgb[3 * i] = c[0] * l;
    prgb[3 * i + 1] = c[1] * l;
    prgb[3 * i + 2] = c[2] * l;
  }
  return { at: w.at, sigma: w.sigma, rgb, points: w.points, points_rgb: prgb, groups: 0, clusters: 0 };
}

/** The marks: a haze R₂₀₀ across round each group and cluster, its middle a set multiple of the typical knot's glow. */
function withMarks(l: WebLensLight, w: WebLightCloud, v: WebCubeData, galaxies: readonly WebGalaxyData[] | null, shrink: number): WebLensLight {
  const n = w.index.length;
  const np = w.points_of.length;
  const knots: number[] = [];
  for (let j = 0; j < n; j++) if (v.environment[w.index[j]!] === "knot") knots.push(luminance(w.rgb, j));
  knots.sort((a, b) => a - b);
  let typical = knots.length ? knots[knots.length >> 1]! : 0;
  if (!(typical > 0)) for (let j = 0; j < n; j++) typical = Math.max(typical, luminance(w.rgb, j));
  const mc = unitColour(WEB_LENS.mark.colour);
  const mAt: number[] = [];
  const mSig: number[] = [];
  const mRgb: number[] = [];
  let groups = 0;
  let clusters = 0;
  for (let i = 0; i < np; i++) {
    const g = galaxies?.[w.points_of[i]!];
    if (!g || g.halo_msun < WEB_LENS.mark.group_msun) continue;
    if (g.halo_msun >= WEB_LENS.mark.cluster_msun) clusters++;
    else groups++;
    mAt.push(w.points[3 * i]!, w.points[3 * i + 1]!, w.points[3 * i + 2]!);
    mSig.push((r200Mpc(g.halo_msun) / 2) * shrink);
    const y = typical * WEB_LENS.mark.over_knots;
    mRgb.push(mc[0] * y, mc[1] * y, mc[2] * y);
  }
  const join = <T extends Float32Array>(a: T, more: number[]) => {
    const out = new Float32Array(a.length + more.length);
    out.set(a);
    out.set(more, a.length);
    return out;
  };
  return { ...l, at: join(l.at, mAt), sigma: join(l.sigma, mSig), rgb: join(l.rgb, mRgb), groups, clusters };
}

function lifeLight(w: WebLightCloud, galaxies: readonly WebGalaxyData[] | null): WebLensLight {
  const green = unitColour(WEB_LENS.life);
  // Each listed galaxy: safe stellar mass per lumen of its light.
  const np = w.points_of.length;
  const per = new Float64Array(np);
  const listed: { stars: number; per: number; lm: number }[] = [];
  for (let i = 0; i < np; i++) {
    const g = galaxies?.[w.points_of[i]!];
    if (!g || !(w.points_lum[i]! > 0)) continue;
    per[i] = (g.stars_msun * lifeSafety(g)) / w.points_lum[i]!;
    listed.push({ stars: g.stars_msun, per: per[i]!, lm: w.points_lum[i]! });
  }
  // The light below the floor: as the faintest quarter of the listed galaxies (light-weighted), or an old population
  // forming as the Milky Way does when none are listed.
  listed.sort((a, b) => a.stars - b.stars);
  const faint = listed.slice(0, Math.max(1, Math.ceil(listed.length / 4)));
  const fl = faint.reduce((a, x) => a + x.lm, 0);
  let glowLm = 0;
  for (let j = 0; j < w.lum.length; j++) glowLm += w.lum[j]!;
  const lmPerLsun = w.glow_lsun > 0 ? glowLm / w.glow_lsun : 1;
  const glowPer = fl > 0 ? faint.reduce((a, x) => a + x.per * x.lm, 0) / fl : 0.5 / (galaxyLight({ stars_msun: 1, sfr_msun_yr: 0 }).l_sun * lmPerLsun);
  // Keep the whole: what was light is now safe stellar mass, scaled so the sums match and the meter reads the same.
  let lm = 0;
  let safe = 0;
  for (let j = 0; j < w.lum.length; j++) ((lm += w.lum[j]!), (safe += w.lum[j]! * glowPer));
  for (let i = 0; i < np; i++) ((lm += w.points_lum[i]!), (safe += w.points_lum[i]! * per[i]!));
  const k = safe > 0 ? lm / safe : 0;
  const n = w.lum.length;
  const rgb = new Float32Array(3 * n);
  for (let j = 0; j < n; j++) {
    const y = luminance(w.rgb, j) * glowPer * k;
    rgb[3 * j] = green[0] * y;
    rgb[3 * j + 1] = green[1] * y;
    rgb[3 * j + 2] = green[2] * y;
  }
  const prgb = new Float32Array(3 * np);
  for (let i = 0; i < np; i++) {
    const y = luminance(w.points_rgb, i) * per[i]! * k;
    prgb[3 * i] = green[0] * y;
    prgb[3 * i + 1] = green[1] * y;
    prgb[3 * i + 2] = green[2] * y;
  }
  let glowSafe = 0;
  for (let j = 0; j < n; j++) glowSafe += w.lum[j]! * glowPer;
  return { at: w.at, sigma: w.sigma, rgb, points: w.points, points_rgb: prgb, groups: 0, clusters: 0, faint_share: safe > 0 ? glowSafe / safe : 0 };
}
