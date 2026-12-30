// The sky's stars behind a True view (VP2, visual polish design 5.2; Y5c, sky backdrop design section 3 item 2): the
// one conversion from the sky store's stars (ui-contract sky-store.ts) to light a picture can draw. Each star's light is
// its V magnitude from the kernel, through its own dust, taken against the Sun's from 1 au in V (`sun_mag`, the same
// kernel sum): a share of the light that makes a white surface read white in True (the "solar constant" exposure). Its
// colour is its B − V, so a reddened star is drawn red. No light is worked out here: the system's True, the globe,
// Land, the Window and the black hole all draw these same numbers, so one star is equally bright in each by
// construction (test/stars-behind.test.ts). At that exposure most stars are far too faint to show beside a sunlit
// world, which is real (question 9); a long exposure lifts them and says it is a composite (`longGain`).
import { SKY_BLUE, SKY_EYE, eyeAdapts, shareOfSun, stepOf, thermalColour, tempFromBV, type KeptSky } from "../../ui-contract/src/index.ts";
import { toSystem, type SystemFrame } from "./sky.ts";

type V3 = [number, number, number];
type Frame = Pick<SystemFrame, "to_galactic">;

const decode = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** A temperature's colour as linear light, scaled so its channels sum to 3 (the light, not its brightness). */
export function starTint(teff_k: number): [number, number, number] {
  const h = (thermalColour(teff_k).match(/[0-9a-f]{2}/gi) ?? ["ff", "ff", "ff"]).map((x) => decode(parseInt(x, 16) / 255));
  const s = (h[0]! + h[1]! + h[2]!) / 3 || 1;
  return [h[0]! / s, h[1]! / s, h[2]! / s];
}

/** A star seen: its galactic direction and its light per colour channel as a share of the Sun's from 1 au. */
export interface SeenLight {
  dir: V3;
  share: V3;
}

/** The stars' light, worked once per kept sky (each step is a new kept sky). */
const lit = new WeakMap<KeptSky, { dirs: Float32Array; share: Float32Array }>();

/**
 * Every kept star's galactic direction and light: share = 10^(−0.4 (V − V_sun)), tinted by the temperature its B − V
 * reads as (a colour index, so dust's reddening shows). Brightest first, as the store keeps them.
 */
export function skyLight(sky: KeptSky): { dirs: Float32Array; share: Float32Array } {
  const hit = lit.get(sky);
  if (hit) return hit;
  const p = sky.points;
  const V = p.mag[SKY_EYE];
  const B = p.mag[SKY_BLUE];
  const vSun = sky.sun_mag[SKY_EYE];
  const share = new Float32Array(p.n * 3);
  for (let i = 0; i < p.n; i++) {
    const f = V && vSun !== undefined ? shareOfSun(V[i]!, vSun) : 0;
    const bv = B && V ? B[i]! - V[i]! : 0.65;
    const c = starTint(tempFromBV(bv));
    share[i * 3] = f * c[0];
    share[i * 3 + 1] = f * c[1];
    share[i * 3 + 2] = f * c[2];
  }
  const out = { dirs: p.dir, share };
  lit.set(sky, out);
  return out;
}

/** The kept stars as a list (the black hole's and Land's form). */
export function seenLights(sky: KeptSky): SeenLight[] {
  const { dirs, share } = skyLight(sky);
  const out: SeenLight[] = [];
  for (let i = 0; i < sky.points.n; i++) out.push({ dir: [dirs[i * 3]!, dirs[i * 3 + 1]!, dirs[i * 3 + 2]!], share: [share[i * 3]!, share[i * 3 + 1]!, share[i * 3 + 2]!] });
  return out;
}

const SQUARE: Frame = { to_galactic: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] };

/**
 * The stars in the system's frame (the store's own frame for the system, else laid square on it: fudge register),
 * with each one's light as a share of the exposure's white, per channel.
 */
export function starsBehind(sky: KeptSky, frame: Frame | null = sky.frame): { dirs: Float32Array; share: Float32Array } {
  const { dirs: g, share } = skyLight(sky);
  const f = (frame ?? SQUARE) as SystemFrame;
  const dirs = new Float32Array(g.length);
  for (let i = 0; i < g.length; i += 3) dirs.set(toSystem(f, [g[i]!, g[i + 1]!, g[i + 2]!]), i);
  return { dirs, share };
}

/**
 * Each star's weight as the eye adapts (ui-contract settle.ts `eyeAdapts`): the stars of each step fade up from when
 * that step arrived, brightest first. A step that arrived before `from_ms` (the view opened on a place already kept)
 * shows at once. `weight` is absent once every step has settled, and `settled` says so, so a view stops redrawing;
 * `version` changes only when a weight has moved.
 */
export function adaptingWeights(sky: KeptSky, now_ms: number, from_ms = -Infinity): { weight?: Float32Array; version: string; settled: boolean; dome: number } {
  const fade = (at: number) => (at <= from_ms ? 1 : eyeAdapts(now_ms - at));
  const w = sky.steps.map((s) => fade(s.at_ms));
  // Y5d: the dome eases in from when its glow arrived, after the stars, so the band comes last (its galaxies, about a
  // thousandth of its light, join it unfaded).
  const dome = sky.glow ? fade(sky.glow.at_ms) : 0;
  const settled = w.every((x) => x >= 1) && (!sky.glow || dome >= 1);
  if (w.every((x) => x >= 1)) return { version: "", settled, dome };
  const weight = new Float32Array(sky.points.n);
  for (let i = 0; i < weight.length; i++) weight[i] = w[stepOf(sky.steps, i)] ?? 1;
  return { weight, version: w.map((x) => Math.round(x * 64)).join(","), settled, dome };
}

/** The brightest a star's pixel may be at a long exposure, as a share of white. */
export const LONG_CLIP = 4;

/**
 * The gain a long exposure takes: enough that the `n`th brightest star fills its pixel to white (π · share / Ω_pixel
 * times the gain is 1), never below 1. A camera choice, not the eye's (camera effect grade). `LONG_STARS` is the
 * number filled: 600, so the fainter stars stand out of the band and the sky stays full behind a world. It was 40 until
 * Alex's look on 2 Dec ("boost stars"), then 150, at which a film of Varrow and Ixora read as empty (30 Dec 2026).
 */
export const LONG_STARS = 600;
export function longGain(share: Float32Array, pixel_rad: number, n = LONG_STARS): number {
  const lum: number[] = [];
  for (let i = 0; i < share.length; i += 3) lum.push((share[i]! + share[i + 1]! + share[i + 2]!) / 3);
  lum.sort((a, b) => b - a);
  const f = lum[Math.min(n, lum.length) - 1] ?? 0;
  const k = Math.PI / (pixel_rad * pixel_rad);
  return f > 0 ? Math.max(1, 1 / (k * f)) : 1;
}

/**
 * Y5e: the kept galaxies in the system's frame, with each one's half-light radius in radians, for a press on the
 * sky to find (the same turn as the stars').
 */
export function galaxiesBehind(sky: KeptSky, frame: Frame | null = sky.frame): { dirs: Float32Array; radius_rad: Float32Array } {
  const g = sky.galaxies;
  if (!g) return { dirs: new Float32Array(0), radius_rad: new Float32Array(0) };
  const f = (frame ?? SQUARE) as SystemFrame;
  const dirs = new Float32Array(g.dir.length);
  for (let i = 0; i < g.dir.length; i += 3) dirs.set(toSystem(f, [g.dir[i]!, g.dir[i + 1]!, g.dir[i + 2]!]), i);
  return { dirs, radius_rad: Float32Array.from(g.half_light_arcmin, (a) => (a * Math.PI) / (180 * 60)) };
}
