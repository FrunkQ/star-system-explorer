// The Local stars level standing still, in True: the neighbourhood as the Grand Zoom flies through it (way-stars.ts), kept
// as a picture to turn and look into. The same kernel stars, each at its own place with its own light, under the same
// exposure rule (`wayExposure`), so the zoom and the screen it stops at show one sky.
//
// What is added is a second exposure. Most stars near any place are red dwarfs, thousands of times too faint for a picture
// that shows the bright stars far behind them, and they are what this level is about. So in the best-exposed view (Auto)
// the neighbourhood is given a longer exposure of its own over the sky behind, a composite that says so, as the sky behind
// a sunlit world and a galaxy's faint companions are. The camera's other modes show both at one exposure. No star's light
// or colour is changed against another's in the same list.
//
// Everything is along the sky's own axes about the centre, parsecs: x toward the galaxy's centre, z its north pole, which
// are the map's. Presentation only.
import { constant, SKY_BLUE, SKY_EYE, eyeAdapts, shareOfSun, tempFromBV, type KeptSky } from "../../ui-contract/src/index.ts";
import type { LightCloud } from "./gpu-light-cloud.ts";
import type { Vec3 } from "./frames.ts";
import { luxOfStar } from "./lights.ts";
import { glareLadder, glareTotal } from "./finish-glare.ts";
import { LONG_CLIP, starTint } from "./stars-behind.ts";
import { luxAtPc, wayExposure, type WayStars, type WayTarget } from "./way-stars.ts";

/** One of the neighbourhood: where it is from the centre, pc, and its star or stars (none known: a Sun, as the zoom has it). */
export interface NearStar {
  id: string;
  at_pc: Vec3;
  stars: readonly WayTarget[];
}

export interface LocalField {
  /** The neighbourhood, in the order given. */
  near: WayStars;
  /** The bright stars beyond it, one list for each step of the sky's reading, so each comes up as an eye adapts. */
  beyond: { stars: WayStars; at_ms: number }[];
  /** Both, for the exposure and the meter. */
  all: WayStars;
}

/** The farthest a star beyond is drawn, pc: one farther stands there with the light it has, which no turn of this view shows. */
const FAR_PC = 4000;
const SUN: WayTarget = { luminosity_lsun: 1, teff_k: constant("T_sun") };
const NO_LIGHT: Vec3 = [0, 0, 0];

function list(key: string, rows: readonly { a: string; at: Vec3; lux: Vec3 }[]): WayStars {
  return { key, n: rows.length, target_lux: NO_LIGHT, address: rows.map((r) => r.a), at_pc: Float32Array.from(rows.flatMap((r) => r.at)), lux_1pc: Float32Array.from(rows.flatMap((r) => r.lux)) };
}

/** The neighbourhood and the sky's stars beyond it. `known`: every star's address already on the map, whichever way it is drawn. */
export function localField(key: string, near: readonly NearStar[], sky: KeptSky | null, known: ReadonlySet<string> = new Set()): LocalField {
  const nears = near.map((s) => {
    const lux: Vec3 = [0, 0, 0];
    for (const x of s.stars.length ? s.stars : [SUN]) {
      const c = starTint(x.teff_k > 0 ? x.teff_k : SUN.teff_k);
      const l = luxAtPc({ luminosity_lsun: Math.max(0, x.luminosity_lsun), teff_k: x.teff_k > 0 ? x.teff_k : SUN.teff_k });
      for (let k = 0; k < 3; k++) lux[k]! += l * c[k]!;
    }
    return { a: s.id, at: s.at_pc, lux };
  });
  const beyond: LocalField["beyond"] = [];
  const all = [...nears];
  const V = sky?.points.mag[SKY_EYE];
  const vSun = sky?.sun_mag[SKY_EYE];
  if (sky && V && vSun !== undefined) {
    const p = sky.points;
    const B = p.mag[SKY_BLUE];
    const sun1 = luxOfStar();
    let from = 0;
    for (const step of sky.steps) {
      const rows: { a: string; at: Vec3; lux: Vec3 }[] = [];
      for (let i = from; i < Math.min(step.n, p.n); i++) {
        if (known.has(p.address[i]!)) continue;
        const d = Math.min(FAR_PC, p.distance_pc[i]!);
        const c = starTint(tempFromBV(B ? B[i]! - V[i]! : 0.65));
        const l = sun1 * shareOfSun(V[i]!, vSun) * d * d;
        rows.push({ a: p.address[i]!, at: [p.dir[3 * i]! * d, p.dir[3 * i + 1]! * d, p.dir[3 * i + 2]! * d], lux: [l * c[0], l * c[1], l * c[2]] });
      }
      from = Math.max(from, step.n);
      if (rows.length) beyond.push({ stars: list(`${key}:sky:${sky.key}:${step.limit_mag}`, rows), at_ms: step.at_ms });
      all.push(...rows);
    }
  }
  return { near: list(`${key}:near`, nears), beyond, all: list(`${key}:all`, all) };
}

/** Where in the neighbourhood, faintest last, the star stands that just shows as a clear point. */
const SHOWN_SHARE = 0.7;
/** The whole light of that one's spot, in pixels filled to white: the finish's curve shows less than a twelfth of white as black. */
const SHOWN_AT = 2;
/** The most light any one has, in pixels filled to white: past it a brighter star only blooms wider, and this near there is
 * always one that would fill the picture. A drawing's choice, as the zoom's `TARGET_CLIP` is. */
export const NEAR_CLIP = 600;
/** The soft spot's width (sigma) and the most in it, pixels: `wayClouds`' own reasons. */
const SPOT_PX = 0.8;
const SPOT_MOST = 20;

/** The scale (cd/m² to the picture's linear units) that shows the neighbourhood from `eye_pc`, never less than the sky's own. */
export function nearExposure(near: WayStars, eye_pc: Vec3, pixel_sr: number, sky_scale = 0): number {
  if (!near.n) return sky_scale;
  const l = new Float32Array(near.n);
  for (let i = 0; i < near.n; i++) l[i] = luxAt(near, i, eye_pc);
  l.sort();
  const v = l[Math.floor((1 - SHOWN_SHARE) * (near.n - 1))]!;
  return v > 0 ? Math.max(sky_scale, (SHOWN_AT * pixel_sr) / v) : sky_scale;
}
/** How far the longer exposure is given, 0 to 1: wholly from within `AMONG` [0] times the neighbourhood's own reach, not at
 * all from [1] times it (fudge UR5b-among). */
const AMONG = [5, 12] as const;
const reaches = new WeakMap<WayStars, number>();
function amongShare(near: WayStars, eye: Vec3): number {
  let r = reaches.get(near);
  if (r === undefined) {
    r = 0;
    for (let i = 0; i < near.n; i++) r = Math.max(r, Math.hypot(near.at_pc[3 * i]!, near.at_pc[3 * i + 1]!, near.at_pc[3 * i + 2]!));
    reaches.set(near, r);
  }
  if (!(r > 0)) return 1;
  const u = Math.max(0, Math.min(1, Math.log((AMONG[1] * r) / Math.max(1e-9, Math.hypot(...eye))) / Math.log(AMONG[1] / AMONG[0])));
  return u * u * (3 - 2 * u);
}
function luxAt(w: WayStars, i: number, eye: Vec3): number {
  const [x, y, z] = [w.at_pc[3 * i]! - eye[0], w.at_pc[3 * i + 1]! - eye[1], w.at_pc[3 * i + 2]! - eye[2]];
  return (w.lux_1pc[3 * i]! + w.lux_1pc[3 * i + 1]! + w.lux_1pc[3 * i + 2]!) / 3 / Math.max(1e-12, x * x + y * y + z * z);
}

/** The most rungs of glare a star has, and the buffers its cloud is written into. */
const RUNGS = 6;
interface Spots {
  at: Float32Array;
  sigma: Float32Array;
  rgb: Float32Array;
  stamp: number;
}
const kept = new WeakMap<WayStars, Spots>();
/** A rung whose middle is dimmer than this would not be seen. */
const DIM = 0.004;

/** The faintest star the unaided eye sees in a dark sky, V: each star here is a point, so the eye goes by its whole
 * light, not by how bright its pixel is, as the meter of a glow does. */
const EYE_LIMIT_MAG = 6;
/** The Sun's V from Earth, whose light `luxOfStar` is (Willmer 2018, the value the sky's own stars are read against). */
const SUN_V = -26.76;
/** The scale at which a star at the eye's limit just shows. */
export const eyeScale = (pixel_sr: number): number => (SHOWN_AT * pixel_sr) / (luxOfStar() * 10 ** (-0.4 * (EYE_LIMIT_MAG - SUN_V)));

/** How the picture is exposed: the neighbourhood longer than the sky ("lifted", Auto), both at one exposure ("one"), or as
 * the eye would see them ("eye"). */
export type LocalExposure = "lifted" | "one" | "eye";

export interface LocalLight {
  clouds: LightCloud[];
  /** The sky's scale, and how many times longer the neighbourhood's exposure is. */
  scale: number;
  times: number;
  /** For each of the neighbourhood, in its order, how near its light comes to what just shows as a clear point: 1 and over shows. */
  shown: Float32Array;
}

/**
 * The picture's light from an eye `eye_pc` from the centre. `now_ms`:
 * the clock the sky's steps arrived by. Each near star is a soft spot and its glare, a fixed size on the picture
 * whatever its distance, as the zoom draws the star it goes to.
 */
export function localLight(f: LocalField, eye_pc: Vec3, pixel_sr: number, how: LocalExposure, now_ms: number, from_ms = -Infinity): LocalLight {
  // With no star beyond read yet, the neighbourhood sets its own where there is one exposure for all. Where it has a longer
  // one of its own anyway, the rest waits at the eye's; and with the sky part read it fills no more stars than the sky has yet.
  // Set by a few hundred near stars, every one of them burned out.
  const beyond = f.all.n - f.near.n;
  const scale = how === "eye" || (how === "lifted" && !beyond) ? eyeScale(pixel_sr) : wayExposure(f.all, eye_pc, pixel_sr, how === "lifted" ? beyond : undefined);
  // From well outside it the neighbourhood is stars among the rest, not a lit ball of its own.
  const nearScale = how === "lifted" ? scale * (nearExposure(f.near, eye_pc, pixel_sr, scale) / scale) ** amongShare(f.near, eye_pc) : scale;
  const clouds: LightCloud[] = f.beyond.map(({ stars, at_ms }) => ({ key: stars.key, at: NONE, sigma: NONE, rgb: NONE, points: stars.at_pc, points_rgb: stars.lux_1pc, points_most: LONG_CLIP, origin: eye_pc, scale, pixel_sr, alpha: at_ms <= from_ms ? 1 : eyeAdapts(now_ms - at_ms) }));
  const shown = new Float32Array(f.near.n);
  if (f.near.n) {
    const ladder = glareLadder((Math.sqrt(pixel_sr) * 180) / Math.PI, RUNGS);
    const most = f.near.n * (1 + RUNGS);
    let s = kept.get(f.near);
    if (!s) kept.set(f.near, (s = { at: new Float32Array(3 * most), sigma: new Float32Array(most), rgb: new Float32Array(3 * most), stamp: 0 }));
    const sharp = 1 - glareTotal(ladder);
    const px = Math.sqrt(pixel_sr);
    let n = 0;
    const put = (i: number, d: number, sigma_px: number, light: number, of: number) => {
      const k = light / (2 * Math.PI * sigma_px * sigma_px) / of;
      s.sigma[n] = sigma_px * px * d;
      for (let c = 0; c < 3; c++) (s.at[3 * n + c] = f.near.at_pc[3 * i + c]!), (s.rgb[3 * n + c] = f.near.lux_1pc[3 * i + c]! * k);
      n++;
    };
    for (let i = 0; i < f.near.n; i++) {
      const full = (luxAt(f.near, i, eye_pc) * nearScale) / pixel_sr;
      if (!(full > 0)) continue;
      shown[i] = full / SHOWN_AT;
      const light = (full * NEAR_CLIP) / (full + NEAR_CLIP);
      const of = (f.near.lux_1pc[3 * i]! + f.near.lux_1pc[3 * i + 1]! + f.near.lux_1pc[3 * i + 2]!) / 3;
      const d = Math.max(1e-9, Math.hypot(f.near.at_pc[3 * i]! - eye_pc[0], f.near.at_pc[3 * i + 1]! - eye_pc[1], f.near.at_pc[3 * i + 2]! - eye_pc[2]));
      put(i, d, SPOT_PX, Math.min(light * sharp, SPOT_MOST), of);
      for (const r of ladder) {
        const sigma = Math.hypot(r.sigma_px, SPOT_PX);
        if ((light * r.weight) / (2 * Math.PI * sigma * sigma) > DIM) put(i, d, sigma, light * r.weight, of);
      }
    }
    clouds.push({ key: f.near.key, at: s.at, sigma: s.sigma, rgb: s.rgb, origin: eye_pc, scale: 1, pixel_sr, live: { stamp: ++s.stamp, count: n, dark: 0 } });
  }
  return { clouds, scale, times: scale > 0 ? nearScale / scale : 1, shown };
}
const NONE = new Float32Array(0);
/** A scale in cd/m² as the gain of the sky behind (stars-behind.ts): times the light that makes a white surface white under the Sun. */
export const skyGainOf = (scale: number): number => (luxOfStar() * scale) / Math.PI;
