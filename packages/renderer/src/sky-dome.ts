// The sky's dome (Y5d, sky backdrop design section 3 item 3): everything too faint or too wide to be a point, baked
// once per place into one small picture that every True view draws behind the stars. Two kernel facts go in: the glow
// of every star fainter than the sky's limit (`sky_glow` at the same place and limit, so no star's light is counted
// twice) and the galaxies (`sky_from_here` with `galaxies`), each spread over its own half-light size, tilt and
// position angle. Light is taken exactly as the stars' is (stars-behind.ts): a share of the Sun's light from 1 au in V,
// tinted by B − V, so a texel's value is radiance as a share of a white surface's (π · share per steradian), the same
// units as a star's pixel (π · share / Ω_pixel). The texture is an equirectangular map laid out as three.js's
// SphereGeometry lays its UVs, so a sphere drawn round the eye shows each texel in its own direction.
//
// Soft is right here (design section 3): the facts are in the lists, the dome is how they look. The galaxies' spread
// below a texel's size is presentation; their light is kept whole.
//
// Y5n2 (sky nebulae design section 5): the glowing regions round hot young stars go in last, in front of the band
// and the galaxies: each region's dusty shell first dims what lies behind it, then its glow (a lit ball) and its blue
// haze (light scattered off the shell, brightest at the rim) are added. Their light is kept whole; the wisps across
// them come from each region's own seed and are decoration only.
import { SKY_BLUE, SKY_EYE, skyStore, tempFromBV, type KeptSky, type SkyLight } from "../../ui-contract/src/index.ts";
import { glowSample, toSystem, toGalactic, type SystemFrame } from "./sky.ts";
import { starTint } from "./stars-behind.ts";

// DL4: the light of torn galaxies' strands in the glow is added up on the graphics card (three.js loaded only then).
skyStore.strandLight = async () => (await import("./strand-light.ts")).openStrandLight();

type V3 = [number, number, number];
type Frame = Pick<SystemFrame, "to_galactic">;

const SQUARE: Frame = { to_galactic: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] };
/** Square arcseconds in a steradian. */
const ARCSEC2_PER_SR = (180 / Math.PI) ** 2 * 3600 ** 2;

/** The glow is sampled at this many places round the sky and laid between them (its own pixels are 3.7 degrees across). */
const GLOW_ACROSS = 128;

/**
 * The dome's width in texels: 1024 by 512, 0.35 degrees a texel (4 MB on the GPU in half floats). The band is soft and
 * would do with half that; most nebulae are a degree or less across, and at 0.7 degrees a texel they were drawn as
 * squares (seen on the PC, 22 Dec 2026).
 */
export const DOME_WIDTH = 1024;

export interface SkyDome {
  key: string;
  width: number;
  height: number;
  /** RGBA, row 0 at the bottom (v = 0): linear radiance as a share of a white surface's. */
  data: Float32Array;
  /**
   * Y5n2: the same sky with the nebulae as the camera recipe sees them (nebulae and light design section 2: an
   * ordinary colour camera, light counted by its energy, so hydrogen shows pink-red), for the long exposure. Absent
   * when there are no nebulae: the long exposure then uses `data`.
   */
  camera?: Float32Array;
  /** The nebulae's own share of `camera` (what they add, dimmed by the dust in front): `longDome` keeps it whole. */
  nebula_light?: Float32Array;
  /** The light baked in, as a share of the Sun's from 1 au in V: the glow's, the galaxies' and the nebulae's. */
  glow_share: number;
  galaxy_share: number;
  nebula_share: number;
  /** The radiance the brightest hundredth of the sky reaches (mean of the channels): what a long exposure lifts. */
  bright: number;
}

/**
 * A long exposure's gain for the dome: enough that the brightest hundredth of the sky (the band's core) reaches
 * `DOME_LONG_WHITE` of white, whatever the stars' own gain (that one grows as a picture shrinks, and a small globe's sky
 * came out brighter than the same sky filling the screen). A camera choice like the stars' (`longGain`): a
 * photograph that shows the Milky Way saturates every naked-eye star, so the band gets its own exposure in the
 * composite, as a stacked sky photograph does. As the eye sees (gain 1) the band is as faint as it really is.
 * This is the level on the screen. It was 0.1, then 0.04 from Alex's look on 2 Dec ("drop the glow a bit, at least where
 * brightest"), both before the picture's tone curve, which showed 0.04 at under half of that and brown: behind Saturn
 * it filled the sky. Now the curve's toe is undone for it (`shown`; star-light.ts `toeTakes`), and it is set a little
 * under what the curve used to let through (fudge row "The sky's dome behind True").
 */
export const DOME_LONG_WHITE = 0.012;
export function domeGain(d: Pick<SkyDome, "bright">, starGain: number): number {
  return d.bright > 0 ? DOME_LONG_WHITE / d.bright : starGain;
}

/** The share of the sky, by solid angle, whose level a long exposure takes as its black: the darkest tenth. */
export const DOME_SKY_FLOOR = 0.1;
/** What a view needs of a dome to draw it. */
export type DrawnDome = Pick<SkyDome, "key" | "width" | "height" | "data" | "camera" | "nebula_light" | "bright">;
const longDomes = new WeakMap<object, SkyDome>();
/**
 * The dome a long exposure draws: the sky's even level taken off first, as a sky photograph subtracts its background,
 * so the band and the galaxies stand on black and the stars show between them. Each colour's level is the one the
 * darkest `DOME_SKY_FLOOR` of the sky reaches. It comes off the light behind the nebulae, never off their own: a cloud
 * whose dust hides the band shines fainter than the level, and was cut to a black hole. Presentation only (fudge row
 * "The sky's dome behind True"): as the eye sees, the whole glow is drawn.
 */
export function longDome<D extends DrawnDome>(d: D): D {
  const kept = longDomes.get(d);
  if (kept) return kept as unknown as D;
  const { width: w, height: h } = d;
  // A long exposure is a camera's: the nebulae in the camera recipe's colours (the band and galaxies are the same).
  const src = d.camera ?? d.data;
  const floor = [0, 1, 2].map((c) => level(src, w, h, c, DOME_SKY_FLOOR));
  const own = d.nebula_light;
  const data = new Float32Array(src.length);
  for (let o = 0; o < data.length; o += 4) {
    for (let c = 0; c < 3; c++) {
      const n = own ? own[o + c]! : 0;
      data[o + c] = Math.max(0, src[o + c]! - n - floor[c]!) + n;
    }
    data[o + 3] = 1;
  }
  const out = { ...d, key: `${d.key}|long`, data, bright: brightest(data, w, h) };
  longDomes.set(d, out as unknown as SkyDome);
  return out;
}

const cameraDomes = new WeakMap<object, DrawnDome>();
/** The dome through a camera at a real shutter time: the nebulae in the camera recipe's colours, nothing taken off. */
export function cameraDome<D extends DrawnDome>(d: D): D {
  if (!d.camera) return d;
  let c = cameraDomes.get(d);
  if (!c) cameraDomes.set(d, (c = { ...d, key: `${d.key}|camera`, data: d.camera }));
  return c as D;
}

/**
 * The dome a view draws, and its gain, for how its sky's light is shown (ui-contract `SkyLight`): the one rule for
 * every True view. `star_gain` is the stars' own. `dome_shown`: the gain gives the level on the screen, so a view that
 * draws through PBR Neutral puts back what its toe takes (star-light.ts `toeTakes`).
 */
export function domeFor<D extends DrawnDome>(d: D, light: SkyLight, star_gain: number): { dome: D; dome_gain: number; dome_shown?: true } {
  if (light === "lifted") {
    const dome = longDome(d);
    return { dome, dome_gain: domeGain(dome, star_gain), dome_shown: true };
  }
  return { dome: light === "camera" ? cameraDome(d) : d, dome_gain: star_gain };
}

/** The dome's radiance along a direction in its own frame (any length), blended between texels, into `out`. */
export function domeSample(d: Pick<SkyDome, "width" | "height" | "data">, x: number, y: number, z: number, out: [number, number, number]): void {
  const { width: w, height: h, data } = d;
  const r = Math.hypot(x, y, z) || 1;
  const fx = ((Math.atan2(z, -x) / (2 * Math.PI) + 1) % 1) * w - 0.5;
  const fy = Math.max(0, Math.min(h - 1, (1 - Math.acos(Math.max(-1, Math.min(1, y / r))) / Math.PI) * h - 0.5));
  const x0 = Math.floor(fx);
  const y0 = Math.min(h - 2, Math.floor(fy));
  const tx = fx - x0;
  const ty = fy - y0;
  const i0 = (x0 + w) % w;
  const i1 = (i0 + 1) % w;
  const a = (y0 * w + i0) * 4;
  const b = (y0 * w + i1) * 4;
  const c = a + w * 4;
  const e = b + w * 4;
  for (let k = 0; k < 3; k++) out[k] = (data[a + k]! * (1 - tx) + data[b + k]! * tx) * (1 - ty) + (data[c + k]! * (1 - tx) + data[e + k]! * tx) * ty;
}

/**
 * The nebulae alone, for a view that draws the glow itself (the Window and its sky panel, sky.ts `drawSky`): the light
 * they add and the share of what lies behind that their dust lets through, each an equirectangular picture laid out as
 * the dome's, in galactic directions. Null until the kept sky has its nebulae.
 */
export interface NebulaVeil {
  width: number;
  height: number;
  /** Radiance in the dome's units (RGBA). */
  light: Float32Array;
  /** 0 to 1 per channel (RGBA). */
  through: Float32Array;
}
const veils = new WeakMap<KeptSky, NebulaVeil>();
export function nebulaVeil(sky: KeptSky, width: number = DOME_WIDTH): NebulaVeil | null {
  const vSun = sky.sun_mag[SKY_EYE];
  if (!sky.nebulae || vSun === undefined) return null;
  const hit = veils.get(sky);
  if (hit?.width === width) return hit;
  const f = SQUARE as SystemFrame;
  const height = width / 2;
  // The bake is linear in what lies behind (out = in · through + light), so black gives the light and white the rest.
  const light = new Float32Array(width * height * 4);
  const through = new Float32Array(width * height * 4).fill(1);
  splatNebulae(sky, f, [{ data: light }, { data: through }], width, height, vSun);
  for (let i = 0; i < through.length; i++) through[i] = Math.max(0, Math.min(1, through[i]! - light[i]!));
  const veil = { width, height, light, through };
  veils.set(sky, veil);
  return veil;
}

/** The level one colour channel reaches over the darkest `share` of the sky, by solid angle. */
function level(data: Float32Array, w: number, h: number, c: number, share: number): number {
  return quantile(data, w, h, (o) => data[o + c]!, share);
}

/** Bins a quantile's histogram has across its range (log-spaced): close enough for an exposure, and O(n), no sort. */
const QUANTILE_BINS = 2048;
/**
 * The value below which `share` of the sky lies, by solid angle, of `at(texel offset)` over the dome: from a histogram
 * log-spaced between the smallest positive and the largest value (a bin is under 1% wide over six decades). Zero
 * and below count as the bottom. Sorting the 131,072 texels took most of a second in a browser (Y5h measure).
 */
function quantile(data: Float32Array, w: number, h: number, at: (o: number) => number, share: number): number {
  let lo = Infinity;
  let hi = 0;
  for (let o = 0; o < data.length; o += 4) {
    const x = at(o);
    if (x > 0 && x < lo) lo = x;
    if (x > hi) hi = x;
  }
  if (!(hi > 0)) return 0;
  if (!(lo < hi)) return hi;
  const llo = Math.log(lo);
  const span = Math.log(hi) - llo;
  const bins = new Float64Array(QUANTILE_BINS + 1);
  let zero = 0;
  for (let j = 0; j < h; j++) {
    const sr = texelSr(j, w, h);
    for (let i = 0; i < w; i++) {
      const x = at((j * w + i) * 4);
      if (!(x > 0)) zero += sr;
      else bins[Math.min(QUANTILE_BINS, Math.floor(((Math.log(x) - llo) / span) * QUANTILE_BINS))]! += sr;
    }
  }
  const want = 4 * Math.PI * share;
  let sr = zero;
  if (sr >= want) return 0;
  for (let b = 0; b <= QUANTILE_BINS; b++) {
    sr += bins[b]!;
    // The bin's upper edge: the level at or under which `share` of the sky lies.
    if (sr >= want) return Math.exp(llo + (Math.min(QUANTILE_BINS, b + 1) / QUANTILE_BINS) * span);
  }
  return hi;
}

/** A texel's direction in the drawing's frame, as three.js's SphereGeometry places u and v. */
export function domeDir(u: number, v: number): V3 {
  const phi = u * 2 * Math.PI;
  const theta = (1 - v) * Math.PI;
  return [-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta)];
}

/** The solid angle of a texel in row `j` of a `w` by `h` dome. */
export function texelSr(j: number, w: number, h: number): number {
  const t0 = (1 - j / h) * Math.PI;
  const t1 = (1 - (j + 1) / h) * Math.PI;
  return (2 * Math.PI * (Math.cos(t1) - Math.cos(t0))) / w;
}

const tints = new Map<number, [number, number, number]>();
/** A B − V colour index's tint (stars-behind.ts `starTint`), cached at 0.01 steps. */
function tintOf(bv: number): [number, number, number] {
  const q = Math.round(Math.max(-0.4, Math.min(2.5, bv)) * 100);
  let t = tints.get(q);
  if (!t) tints.set(q, (t = starTint(tempFromBV(q / 100))));
  return t;
}

const domes = new WeakMap<KeptSky, Map<string, SkyDome>>();

/**
 * The dome for a kept sky that has its glow (and, when they have arrived, its galaxies), in a frame, `width` texels
 * round. Baked once per kept sky, frame and size.
 */
export function skyDome(sky: KeptSky, frame: Frame | null = sky.frame, width: number = DOME_WIDTH): SkyDome | null {
  const glow = sky.glow;
  if (!glow) return null;
  const f = (frame ?? SQUARE) as SystemFrame;
  const fkey = `${width}|${f.to_galactic.flat().join(",")}`;
  let byFrame = domes.get(sky);
  const hit = byFrame?.get(fkey);
  if (hit) return hit;
  const w = width;
  const h = width / 2;
  const vSun = sky.sun_mag[SKY_EYE];
  const bSun = sky.sun_mag[SKY_BLUE] ?? vSun;
  if (vSun === undefined || bSun === undefined) return null;
  const data = new Float32Array(w * h * 4);
  // The glow as radiance (share of white) per HEALPix pixel, in V and B.
  const toRad = (mu: number, sun: number) => Math.PI * 10 ** (-0.4 * (mu - sun)) * ARCSEC2_PER_SR;
  const gv = glow.mag_arcsec2[SKY_EYE];
  const gb = glow.mag_arcsec2[SKY_BLUE];
  let glowShare = 0;
  if (gv) {
    const lv = Float32Array.from(gv, (m) => toRad(m, vSun));
    const lb = gb ? Float32Array.from(gb, (m) => toRad(m, bSun)) : null;
    // The glow's pixels are 3.7 degrees across (nside 16), so it is sampled on a grid GLOW_ACROSS wide and laid between
    // by bilinear steps: a small share of the lookups (the bake took a fifth of a second in Node, more in a page).
    const S = Math.max(1, w / GLOW_ACROSS);
    const gw = w / S + 1;
    const gh = h / S + 1;
    const grid = new Float32Array(gw * gh * 3);
    for (let gj = 0; gj < gh; gj++)
      for (let gi = 0; gi < gw; gi++) {
        const g = toGalactic(f, domeDir(Math.min(1, (gi * S) / w), Math.min(1, (gj * S) / h)));
        const v = glowSample(glow.nside, lv, g);
        const b = lb ? glowSample(glow.nside, lb, g) : v;
        const t = tintOf(b > 0 && v > 0 ? -2.5 * Math.log10(b / v) + (bSun - vSun) : 0.65);
        const q = (gj * gw + gi) * 3;
        grid[q] = v * t[0];
        grid[q + 1] = v * t[1];
        grid[q + 2] = v * t[2];
      }
    for (let j = 0; j < h; j++) {
      const sr = texelSr(j, w, h);
      const y = (j + 0.5) / S;
      const j0 = Math.min(gh - 2, Math.floor(y));
      const fy = y - j0;
      for (let i = 0; i < w; i++) {
        const x = (i + 0.5) / S;
        const i0 = Math.min(gw - 2, Math.floor(x));
        const fx = x - i0;
        const a = (j0 * gw + i0) * 3;
        const b = a + 3;
        const c = a + gw * 3;
        const d = c + 3;
        const o = (j * w + i) * 4;
        let sum = 0;
        for (let k = 0; k < 3; k++) {
          const val = (grid[a + k]! * (1 - fx) + grid[b + k]! * fx) * (1 - fy) + (grid[c + k]! * (1 - fx) + grid[d + k]! * fx) * fy;
          data[o + k] = val;
          sum += val;
        }
        data[o + 3] = 1;
        glowShare += ((sum / 3) * sr) / Math.PI;
      }
    }
  }
  const galaxyShare = sky.galaxies ? splatGalaxies(sky, f, data, w, h, vSun) : 0;
  // The camera's copy first (the band and galaxies as baked so far), then each gets its own nebulae.
  const camera = sky.nebulae ? data.slice() : undefined;
  const nebula_light = camera ? new Float32Array(data.length) : undefined;
  const nebulaShare = camera ? splatNebulae(sky, f, [{ data }, { data: camera, camera: true }, { data: nebula_light!, camera: true }], w, h, vSun) : 0;
  const dome: SkyDome = {
    key: `${sky.key}|${sky.galaxies ? "g" : "-"}${sky.nebulae ? "n" : "-"}|${fkey}`,
    width: w,
    height: h,
    data,
    ...(camera ? { camera, nebula_light } : {}),
    glow_share: glowShare,
    galaxy_share: galaxyShare,
    nebula_share: nebulaShare,
    bright: brightest(data, w, h),
  };
  if (!byFrame) domes.set(sky, (byFrame = new Map()));
  byFrame.set(fkey, dome);
  return dome;
}

/**
 * Each galaxy spread as an elliptical Gaussian with its half-light radius (σ = r½ / 1.177 on the long axis, times the
 * axis ratio on the short), at its position angle from galactic north toward increasing l, never narrower than about
 * a texel, and normalised over the texels it lands on so its light is kept whole. Returns the light added.
 */
function splatGalaxies(sky: KeptSky, f: SystemFrame, data: Float32Array, w: number, h: number, vSun: number): number {
  const g = sky.galaxies!;
  const V = g.mag[SKY_EYE];
  const B = g.mag[SKY_BLUE];
  if (!V) return 0;
  const texel = Math.PI / h;
  let total = 0;
  const cells: number[] = [];
  const weights: number[] = [];
  for (let n = 0; n < g.n; n++) {
    const share = 10 ** (-0.4 * (V[n]! - vSun));
    if (!(share > 0)) continue;
    const bv = B ? B[n]! - V[n]! : 0.65;
    const tint = tintOf(bv);
    const dg: V3 = [g.dir[n * 3]!, g.dir[n * 3 + 1]!, g.dir[n * 3 + 2]!];
    // The galaxy's long and short axes on the sky, in galactic terms, then in the drawing's frame.
    const north = tangent(dg, [0, 0, 1]) ?? tangent(dg, [1, 0, 0])!;
    const east = cross(north, dg);
    const pa = (g.position_angle_deg[n]! * Math.PI) / 180;
    const major = toSystem(f, add(scale(north, Math.cos(pa)), scale(east, Math.sin(pa))));
    const minor = toSystem(f, add(scale(north, -Math.sin(pa)), scale(east, Math.cos(pa))));
    const d = toSystem(f, dg);
    const rHalf = (g.half_light_arcmin[n]! / 60) * (Math.PI / 180);
    const sa = Math.max(rHalf / 1.177, 0.6 * texel);
    const sb = Math.max((rHalf * Math.max(0.05, g.axis_ratio[n]!)) / 1.177, 0.6 * texel);
    const reach = 3.5 * Math.max(sa, sb);
    const theta = Math.acos(Math.max(-1, Math.min(1, d[1])));
    const phi = Math.atan2(d[2], -d[0]);
    const j0 = Math.max(0, Math.floor(((Math.PI - theta - reach) / Math.PI) * h));
    const j1 = Math.min(h - 1, Math.floor(((Math.PI - theta + reach) / Math.PI) * h));
    const sinT = Math.sin(theta);
    const wide = sinT < reach * 1.5 ? w : Math.ceil(((reach / sinT) / (2 * Math.PI)) * w) * 2 + 2;
    const ic = Math.floor((((phi / (2 * Math.PI)) % 1) + 1) % 1 * w);
    cells.length = 0;
    weights.length = 0;
    let sum = 0;
    for (let j = j0; j <= j1; j++) {
      const sr = texelSr(j, w, h);
      for (let k = 0; k < Math.min(wide, w); k++) {
        const i = wide >= w ? k : (((ic - (wide >> 1) + k) % w) + w) % w;
        const t = domeDir((i + 0.5) / w, (j + 0.5) / h);
        const along = dot(t, d);
        if (along <= 0) continue;
        const x = dot(t, major) / along;
        const y = dot(t, minor) / along;
        const q = Math.exp(-0.5 * ((x * x) / (sa * sa) + (y * y) / (sb * sb)));
        if (q < 1e-4) continue;
        cells.push(j * w + i);
        weights.push(q * sr);
        sum += q * sr;
      }
    }
    if (sum <= 0) continue;
    for (let c = 0; c < cells.length; c++) {
      // Radiance: π · share spread over the solid angle its weights cover.
      const row = Math.floor(cells[c]! / w);
      const rad = (Math.PI * share * weights[c]!) / sum / texelSr(row, w, h);
      const o = cells[c]! * 4;
      data[o] = data[o]! + rad * tint[0];
      data[o + 1] = data[o + 1]! + rad * tint[1];
      data[o + 2] = data[o + 2]! + rad * tint[2];
      data[o + 3] = 1;
    }
    total += share;
  }
  return total;
}

/** How thick a region's dusty shell is, as a share of its radius (a picture's choice: the kernel's shell is thin). */
export const SHELL_DEPTH = 0.2;
/** Magnitudes per unit optical depth. */
const MAG_PER_TAU = 2.5 / Math.LN10;

/** Path through a shell from radius 1 − SHELL_DEPTH to 1 at projected radius q (both walls), in units of the radius. */
function shellPath(q: number): number {
  const inner = 1 - SHELL_DEPTH;
  return 2 * (Math.sqrt(Math.max(0, 1 - q * q)) - Math.sqrt(Math.max(0, inner * inner - q * q)));
}

/** A hash of two integers and a seed, in [0, 1). */
function hash(ix: number, iy: number, s: number): number {
  let x = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(s, 2246822519 | 0)) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
function noise(x: number, y: number, s: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, s);
  const b = hash(ix + 1, iy, s);
  const c = hash(ix, iy + 1, s);
  const d = hash(ix + 1, iy + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Wisps: three octaves of value noise, mean about 1, from 0.3 to 1.7. Decoration, never a fact. */
export function wisps(x: number, y: number, seed: number): number {
  const n = 0.5 * noise(x, y, seed) + 0.3 * noise(2 * x + 7.1, 2 * y, seed + 1) + 0.2 * noise(4 * x, 4 * y + 3.3, seed + 2);
  return 0.3 + 1.4 * n;
}

function meanOne(rgb: Float32Array, n: number): [number, number, number] {
  const c: [number, number, number] = [rgb[n * 3]!, rgb[n * 3 + 1]!, rgb[n * 3 + 2]!];
  const m = (c[0] + c[1] + c[2]) / 3;
  return m > 0 ? [c[0] / m, c[1] / m, c[2] / m] : [1, 1, 1];
}

/**
 * The share of the band's light that comes from beyond a distance, along a sight line in the galaxy's disc: starlight
 * and dust spread evenly dim the far part by e^(-kd), so a cloud's dust hides only that share and the stars in front of
 * it still glow. k is the solar neighbourhood's mean 1.8 mag/kpc in V (Whittet 2003, Dust in the Galactic Environment).
 * An estimate for every place and direction (fudge row "A region's haze and dark rim").
 */
const DISC_MAG_PER_PC = 1.8e-3;
export const shareBeyond = (distance_pc: number): number => Math.exp((-DISC_MAG_PER_PC * Math.max(0, distance_pc)) / MAG_PER_TAU);

/** A region narrower than this many texels in radius is drawn as a soft round spot: its shape cannot be shown. */
const SPOT_TEXELS = 3;
/** From this many texels in radius a region shows its whole structure; between the two it fades in. */
const SHAPE_TEXELS = 6;
/** A soft round spot that reaches nothing at q = 1. */
const spot = (q: number): number => (q < 1 ? Math.exp(-3 * q * q) * (1 - q * q) ** 2 : 0);
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** How far a region's outline wanders from a circle, as a share of its radius: a glow's, and a shell's, whose swept
 * front keeps its rim (decoration, from its seed). */
const OUTLINE = 0.45;
const SHELL_OUTLINE = 0.15;
const SWEPT_OUTLINE = 0.4;
/** How narrow a swept region's cloud is across its longer way, from the narrowest to the roundest. */
const SWEPT_NARROW = [0.5, 0.8] as const;
/**
 * The cloud a young cluster lights is what it has swept aside: longer one way, thick on one side and open on the other
 * (the Pleiades', M78). Drawn as round shells they looked like little balls hung in the sky (seen on the PC, 27 Dec 2026).
 * Decoration from the region's seed: it stays within the kernel's radius and moves light and dust about, adding none.
 * Gives the place squashed to the cloud's shape, and how thick it lies there (about 1 on average).
 */
function swept(x: number, y: number, seed: number, out: { x: number; y: number; thick: number }): void {
  const a = 2 * Math.PI * hash(3, 5, seed);
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const narrow = SWEPT_NARROW[0] + (SWEPT_NARROW[1] - SWEPT_NARROW[0]) * hash(7, 1, seed);
  const u = x * c + y * s;
  const v = (y * c - x * s) / narrow;
  out.x = u;
  out.y = v;
  // Thick toward a side of its own and patchy, and lit most near the stars in its middle.
  const b = 2 * Math.PI * hash(2, 9, seed);
  const lean = 0.5 + 0.5 * Math.max(-1, Math.min(1, u * Math.cos(b) + v * Math.sin(b)));
  const patch = noise(2.3 * u + 11.3, 2.3 * v + 4.9, seed + 71);
  out.thick = 0.1 + 3.4 * lean * lean * (0.3 + 1.4 * patch);
}
/** Where a point stands in a region with a ragged outline: 1 at the edge, which lies within the region's own radius. */
function ragged(x: number, y: number, q: number, seed: number, outline: number): number {
  const n = 0.5 * noise(x * 1.9 + 3.1, y * 1.9, seed + 41) + 0.3 * noise(x * 4.3, y * 4.3 + 5.7, seed + 42) + 0.2 * noise(x * 9.1 + 1.3, y * 9.1, seed + 43);
  return q * (1 + 2 * outline * Math.max(0, n - 0.2));
}
/**
 * Threads of brighter gas over the wisps: ridges of two octaves of noise, their places bent by a third and each turned
 * off the noise's own lattice, whose lines showed as a grid. Decoration, as the wisps are.
 */
function threads(x: number, y: number, seed: number): number {
  const bx = x + 1.1 * (noise(x * 0.9 + 5.3, y * 0.9, seed + 61) - 0.5);
  const by = y + 1.1 * (noise(x * 0.9, y * 0.9 + 8.7, seed + 62) - 0.5);
  const a = 1 - Math.abs(2 * noise(0.86 * bx + 0.51 * by, 0.86 * by - 0.51 * bx + 2.9, seed + 51) - 1);
  const b = 1 - Math.abs(2 * noise(2.1 * bx - 1.7 * by + 4.1, 2.1 * by + 1.7 * bx, seed + 52) - 1);
  return wisps(x, y, seed) * (0.35 + 0.9 * a * a * (0.4 + 0.9 * b * b));
}

/**
 * Each region from the kernel's list: its shell's dust dims what is already baked and lies beyond it (`shareBeyond` of
 * the band and the galaxies), then its glow and haze are added, each normalised over the texels it lands on so its
 * light is kept whole. Its outline and wisps are decoration. A region too small for the dome to shape is a soft round
 * spot, its dust hiding as much light as its own face does. The shapes are worked once and laid into every `into` (the
 * eye's and the camera's differ only in light and colour). Returns the eye's light added.
 */
function splatNebulae(sky: KeptSky, f: SystemFrame, into: readonly { data: Float32Array; camera?: boolean }[], w: number, h: number, vSun: number): number {
  const nb = sky.nebulae!;
  const texel = Math.PI / h;
  let total = 0;
  const cells: number[] = [];
  const glowW: number[] = [];
  const hazeW: number[] = [];
  const dims: number[] = [];
  const spots: number[] = [];
  const deg = Math.PI / 180;
  const lies = { x: 0, y: 0, thick: 1 };
  const shareOf = (mag: number) => (mag < 90 ? 10 ** (-0.4 * (mag - vSun)) : 0);
  for (let n = 0; n < nb.n; n++) {
    const dg: V3 = [nb.dir[n * 3]!, nb.dir[n * 3 + 1]!, nb.dir[n * 3 + 2]!];
    const d = toSystem(f, dg);
    const north = toSystem(f, tangent(dg, [0, 0, 1]) ?? tangent(dg, [1, 0, 0])!);
    const east = cross(north, d);
    const rShell = nb.shell_radius_deg[n]! * deg;
    const tauWall = nb.shell_a_v[n]! / MAG_PER_TAU;
    const glows = nb.glow_mag[n]! < 90 || nb.glow_camera_mag[n]! < 90;
    const hazes = nb.haze_mag[n]! < 90 || nb.haze_camera_mag[n]! < 90;
    const seed = nb.seed[n]! | 0;
    const shellGlow = nb.glow_shell?.[n] === 1;
    const gR = Math.max(nb.glow_radius_deg[n]! * deg, SPOT_TEXELS * texel);
    const sR = Math.max(rShell, SPOT_TEXELS * texel);
    const gShape = smooth(SPOT_TEXELS, SHAPE_TEXELS, gR / texel);
    const sShape = smooth(SPOT_TEXELS, SHAPE_TEXELS, sR / texel);
    // Only as far as something is drawn: many regions' gas is dark, and reaches over half the sky.
    const reach = Math.max(glows ? gR : 0, hazes || tauWall > 0 ? sR : 0);
    if (!(reach > 0)) continue;
    const beyond = shareBeyond(nb.distance_pc[n]!);
    // A spot's dust: as much light hidden as the shell's own face hides (4 walls' worth, its volume over its face).
    const hides = Math.PI * rShell * rShell * (1 - Math.exp(-4 * tauWall));
    const theta = Math.acos(Math.max(-1, Math.min(1, d[1])));
    const phi = Math.atan2(d[2], -d[0]);
    const j0 = Math.max(0, Math.floor(((Math.PI - theta - reach) / Math.PI) * h));
    const j1 = Math.min(h - 1, Math.floor(((Math.PI - theta + reach) / Math.PI) * h));
    const sinT = Math.sin(theta);
    const wide = sinT < reach * 1.5 ? w : Math.ceil(((reach / sinT) / (2 * Math.PI)) * w) * 2 + 2;
    const ic = Math.floor(((((phi / (2 * Math.PI)) % 1) + 1) % 1) * w);
    cells.length = 0;
    glowW.length = 0;
    hazeW.length = 0;
    dims.length = 0;
    spots.length = 0;
    let gSum = 0;
    let hSum = 0;
    let spotSum = 0;
    for (let j = j0; j <= j1; j++) {
      const sr = texelSr(j, w, h);
      for (let k = 0; k < Math.min(wide, w); k++) {
        const i = wide >= w ? k : (((ic - (wide >> 1) + k) % w) + w) % w;
        const t = domeDir((i + 0.5) / w, (j + 0.5) / h);
        const along = dot(t, d);
        if (along <= 0) continue;
        const x = dot(t, east) / along;
        const y = dot(t, north) / along;
        const p = Math.hypot(x, y);
        if (p > reach) continue;
        let gw = 0;
        const gq = p / gR;
        if (glows && gq < 1) {
          gw = (1 - gShape) * spot(gq);
          if (gShape > 0) {
            // Hot gas breaks out where the cloud round it is thin, so a region is brighter to one side; a shed shell is not.
            if (!shellGlow) swept(x / gR, y / gR, seed + 5, lies);
            const thick = shellGlow ? 1 : 0.4 + 0.6 * lies.thick;
            const q = ragged(x / gR, y / gR, gq, seed, shellGlow ? SHELL_OUTLINE : OUTLINE);
            // A ball glows most through its middle; a thin shell (a planetary nebula, a remnant's front) at its rim.
            if (q < 1) gw += gShape * (shellGlow ? shellPath(q) : Math.sqrt(1 - q * q)) * (1 - smooth(shellGlow ? 0.82 : 0.15, 1, q)) * thick * (1 - smooth(0.85, 1, gq)) * threads((x / gR) * 2.5, (y / gR) * 2.5, seed);
          }
          gw *= sr;
        }
        let hw = 0;
        // Dust: the shell's optical depth along this sight line, through both walls.
        let hidden = 0;
        let dust = 0;
        const sq = p / sR;
        if (sq < 1) {
          swept(x / sR, y / sR, seed, lies);
          const lq = Math.hypot(lies.x, lies.y);
          const small = lq < 1 ? (lies.thick * (1 - lq * lq) ** 2) / (1 + 12 * lq * lq) : 0;
          const round = (1 - sShape) * small;
          let path = 0;
          if (sShape > 0) {
            const q = ragged(lies.x, lies.y, lq, seed + 7, SWEPT_OUTLINE);
            // Its outer edge thins away over the last of it, as a cloud's does.
            if (q < 1) path = shellPath(q) * lies.thick * (1 - smooth(0.6, 1, q)) * (1 - smooth(0.75, 1, sq));
          }
          if (hazes) hw = (round + (path > 0 ? ((sShape * path) / (0.3 + lq * lq)) * threads((x / sR) * 3, (y / sR) * 3, seed + 11) : 0)) * sr;
          if (tauWall > 0) {
            // The dust in wisps too (decoration: the mean depth is the kernel's).
            if (path > 0) hidden = sShape * (1 - Math.exp((-tauWall * path * wisps((x / sR) * 3, (y / sR) * 3, seed + 23)) / SHELL_DEPTH));
            spotSum += small * sr;
            dust = small;
          }
        }
        if (gw <= 0 && hw <= 0 && hidden <= 0 && !(tauWall > 0 && sq < 1)) continue;
        cells.push(j * w + i);
        glowW.push(gw);
        hazeW.push(hw);
        dims.push(hidden);
        spots.push(dust);
        gSum += gw;
        hSum += hw;
      }
    }
    // What the dust leaves of the light behind: the shaped part, and the spot's share now that its sum is known.
    const each = spotSum > 0 ? ((1 - sShape) * hides) / spotSum : 0;
    for (let c = 0; c < dims.length; c++) dims[c] = 1 - beyond * Math.min(1, dims[c]! + each * spots[c]!);
    for (const { data, camera } of into) {
      const glowShare = shareOf((camera ? nb.glow_camera_mag : nb.glow_mag)[n]!);
      const hazeShare = shareOf((camera ? nb.haze_camera_mag : nb.haze_mag)[n]!);
      // The kernel's colours are of unit luminance; the stars' tints (and so the dome's) have a channel mean of 1.
      const gr = meanOne(camera ? nb.glow_camera_rgb : nb.glow_rgb, n);
      const hr = meanOne(camera ? nb.haze_camera_rgb : nb.haze_rgb, n);
      for (let c = 0; c < cells.length; c++) {
        const sr = texelSr(Math.floor(cells[c]! / w), w, h);
        const o = cells[c]! * 4;
        const g = gSum > 0 ? (Math.PI * glowShare * glowW[c]!) / gSum / sr : 0;
        const hz = hSum > 0 ? (Math.PI * hazeShare * hazeW[c]!) / hSum / sr : 0;
        for (let k = 0; k < 3; k++) data[o + k] = data[o + k]! * dims[c]! + g * gr[k]! + hz * hr[k]!;
        data[o + 3] = 1;
      }
    }
    if (gSum > 0) total += shareOf(nb.glow_mag[n]!);
    if (hSum > 0) total += shareOf(nb.haze_mag[n]!);
  }
  return total;
}

/** The radiance that the brightest hundredth of the sky, by solid angle, reaches (mean of the channels). */
function brightest(data: Float32Array, w: number, h: number): number {
  return quantile(data, w, h, (o) => (data[o]! + data[o + 1]! + data[o + 2]!) / 3, 0.99);
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** `up`'s part across `d`, unit length (null when `up` lies along `d`). */
function tangent(d: V3, up: V3): V3 | null {
  const k = dot(up, d);
  const t: V3 = [up[0] - k * d[0], up[1] - k * d[1], up[2] - k * d[2]];
  const n = Math.hypot(t[0], t[1], t[2]);
  return n > 1e-9 ? scale(t, 1 / n) : null;
}
