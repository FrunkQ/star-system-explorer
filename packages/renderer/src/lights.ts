// One light system (track LT; Alex 6 Dec 2026: "User has a light. Ships may have BIGGER lights. Should work in thick
// atmospheres and caves in the same way", "Just lighting in general... One system for all", "A light would just be a
// minor PoI maybe attached to a bigger one. Like lights on a ship"). Design: handover/design/SSE4-one-light-design.md.
//
// A light is one record wherever it comes from: a lamp someone placed (the campaign record's `set_light`, a deed), a
// ship's light parts (base-parts kind "light", the lander's floodlights among them), a walker's own carried lamp
// (base-parts `carried`), a city's lights rolled into one (`spread_m`). Each carries the same real numbers: the light
// given out in lumens, the beam's half-angle, its colour (absent: white) and where it stands and points. This file
// turns those numbers into light at a point and light scattered by the air on its way, in the drawing's own units,
// with no number chosen for the look:
//
// - **Intensity.** A beam of half-angle β spreads its lumens over the solid angle Ω = 2π(1 − cos β) (4π all round),
//   so I = Φ / Ω candela inside it; its edge falls off over a tenth of β each side (the beam profile is a stand-in,
//   docs/fudges.md "A lamp's beam edge").
// - **Fall-off.** Illuminance at distance d is I cos θ / d² (lux); a city's many lamps spread over a radius s give
//   I cos θ / (d² + s²) (the stand-in for a sum over its lamps, same register).
// - **Air.** Light goes through the air between lamp and ground, and from there to the eye, by exp(−β_ext d), with
//   the air's own extinction at that height (air-luts.ts `AirShape`: Rayleigh scattering per colour and the weather's
//   haze, the same numbers the sky is drawn from). On the way the air sends some of the beam to the eye: single
//   scattering along the eye's line, with Rayleigh's phase for the gas and Henyey-Greenstein's for the haze. So a
//   lamp in thick air (a Venus-like surface, a dust storm, deep under cloud) shows its beam and dims fast, and in
//   vacuum it shows no beam at all.
// - **Units.** The drawing's light is the star's at the top of the air (1 in the ground view). A lamp's lux are put in
//   those units by the star's own lux there: its flux at the top of the air times its luminous efficacy, worked out
//   from its temperature by integrating Planck's law against the CIE eye curve. So a 1,000 lumen torch is as bright
//   against a red dwarf's day as it really is.
// - **Colour.** White means the screen's own white (sRGB's D65), so under a white lamp the ground shows its own
//   reflectance colours, whatever the local sun and sky would do to them: Alex's "see the colour chart" in normal
//   light. A colour temperature gives a thermal source's colour instead, at the same luminance.
//
// No lamp casts a shadow yet: the ground's shadow lookup (ground-up-close design GU6, photoreal audit L3) is the place
// for that, and the light from a lamp behind a hill reaches the far slope until it lands (docs/fudges.md "Lamps cast
// no shadows").
import type { AirShape } from "./air-luts.ts";
import { constant, planck } from "../../ui-contract/src/index.ts";
import { cieXyz, lineRgb } from "./line-colour.ts";
import { starRgb } from "./sky.ts";

type V3 = readonly [number, number, number];
export type Rgb = [number, number, number];

/** One light, in the frame of the layer that draws it (site metres for the ground; display units for a world layer). */
export interface LampLight {
  kind: "lamp";
  /** Its address (a placed light, a ship's part) or a local id (the walker's own lamp). */
  id: string;
  at: V3;
  /** Unit direction the beam points; absent: all round. */
  aim?: V3;
  flux_lm: number;
  /** What it burns at when lit, for one that flashes: it keeps its place among the lamps drawn through its dark half. */
  lit_lm?: number;
  /** The beam's half-angle, degrees; 180 all round. */
  beam_deg: number;
  /** Colour temperature, kelvin; absent: white. */
  colour_k?: number;
  /** A coloured lamp's own wavelength, nm, in place of a temperature. */
  colour_nm?: number;
  /** Many lamps spread over this radius, metres (a city); absent or 0: one lamp. */
  spread_m?: number;
  on: boolean;
}

/**
 * The star(s) lighting a True scene, as the world stage passes them through (stage interface `lights`, thread "Build
 * one world stage in the renderer"): `at` a point in the frame, else `from` a direction; `ambient` a fill only where an
 * illustrative look names one (gpu.ts `GpuLight`).
 */
export interface StarLight {
  kind: "star";
  at?: V3;
  from?: V3;
  ambient?: number;
}

/** What a scene's `lights` list holds: the star(s) and every lamp, one list for every layer. */
export type StageLight = StarLight | LampLight;

/** The share of a beam's half-angle over which its edge falls off, each side (docs/fudges.md "A lamp's beam edge"). */
export const BEAM_EDGE = 0.1;

/** The solid angle a beam of half-angle β (degrees) fills, steradians. */
export function beamSolidAngle(beam_deg: number): number {
  const b = Math.min(180, Math.max(1e-3, beam_deg));
  return 2 * Math.PI * (1 - Math.cos((b * Math.PI) / 180));
}

/** A lamp's intensity inside its beam, candela (lumens per steradian). */
export function lampCandela(l: Pick<LampLight, "flux_lm" | "beam_deg">): number {
  return l.flux_lm / beamSolidAngle(l.beam_deg);
}

/** The cosines of the beam's full-light and dark edges (inner > outer); all round: both below −1. */
export function beamEdges(beam_deg: number): [number, number] {
  if (beam_deg >= 180) return [-2, -3];
  const b = (beam_deg * Math.PI) / 180;
  return [Math.cos(Math.max(0, b * (1 - BEAM_EDGE))), Math.cos(Math.min(Math.PI, b * (1 + BEAM_EDGE)))];
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How much of the beam's intensity goes along unit direction d from the lamp (1 inside, 0 outside, a soft edge). */
export function beamShare(l: Pick<LampLight, "aim" | "beam_deg">, d: V3): number {
  if (!l.aim || l.beam_deg >= 180) return 1;
  const [inner, outer] = beamEdges(l.beam_deg);
  const c = l.aim[0] * d[0] + l.aim[1] * d[1] + l.aim[2] * d[2];
  return smooth(outer, inner, c);
}

/** The colour of a lamp's light at unit luminance (linear sRGB, Y = 1): white, a thermal source's colour, or a coloured lamp's own. */
export function lampRgb(colour_k?: number, colour_nm?: number): Rgb {
  if (colour_nm !== undefined) {
    // A coloured lamp: its own wavelength, as near as a screen shows it.
    const c = lineRgb(colour_nm * 1e-9);
    const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] || 1;
    return [c[0] / y, c[1] / y, c[2] / y];
  }
  if (colour_k === undefined) return [1, 1, 1];
  const c = starRgb(colour_k);
  const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] || 1;
  return [c[0] / y, c[1] / y, c[2] / y];
}

/** Luminous efficacy at 555 nm, lm/W (the SI definition of the candela). */
export const KM_LM_PER_W = 683;
const KM = KM_LM_PER_W;
/** The hottest source the sum is taken for: a newborn white dwarf is near 200,000 K. */
const LAMP_HOTTEST_K = 300_000;
const effCache = new Map<number, number>();
/**
 * The luminous efficacy of a thermal source's whole output, lm/W: 683 ∫ B_λ(T) ȳ(λ) dλ over ∫ B_λ dλ = σT⁴/π, the eye
 * curve from cieXyz (Wyman et al. 2013), summed every 2 nm from 360 to 830 nm. The Sun (5772 K) gives about 93 lm/W.
 */
export function luminousEfficacy(t_k: number): number {
  const t = Math.round(Math.max(500, Math.min(LAMP_HOTTEST_K, t_k)));
  const hit = effCache.get(t);
  if (hit !== undefined) return hit;
  let seen = 0;
  for (let nm = 360; nm <= 830; nm += 2) {
    seen += planck(nm * 1e-9, t) * cieXyz(nm)[1] * 2e-9;
  }
  const v = (KM * seen) / ((constant("sigma_SB") * t ** 4) / Math.PI);
  effCache.set(t, v);
  return v;
}

/** The star's illuminance at the top of a world's air, lux: its flux there (W/m²) times its luminous efficacy. */
export function starLuxAtTop(flux_w_m2: number, star_k: number): number {
  return flux_w_m2 > 0 ? flux_w_m2 * luminousEfficacy(star_k) : 0;
}

/** A star's light at a world as the eye weighs it, lux: its flux and temperature (aurora.ts `starFluxAt`), or, where
 * they are unknown, the Sun's at Earth (callers say so in their words). */
export function luxOfStar(star?: { flux_w_m2: number; t_k: number } | null): number {
  return star ? starLuxAtTop(star.flux_w_m2, star.t_k) : starLuxAtTop(constant("S_sun"), constant("T_sun"));
}

/** The air at a height, per metre and per colour (red, green, blue): what it takes out and what it scatters. */
export interface AirHere {
  ext: Rgb;
  /** Rayleigh's scattering by the gas. */
  gas: Rgb;
  /** The haze's scattering (its extinction times its single-scattering albedo). */
  haze: Rgb;
  /** The haze's Henyey-Greenstein asymmetry. */
  g: number;
}

export const NO_AIR: AirHere = { ext: [0, 0, 0], gas: [0, 0, 0], haze: [0, 0, 0], g: 0 };

/**
 * The air at height z (m) on a world of radius R: the sky's own numbers (air-luts.ts `AirShape`, per radius at the
 * ground, falling off with the one scale height), turned into per metre. None: vacuum.
 */
export function airHere(shape: AirShape | null | undefined, radius_m: number, z_m: number): AirHere {
  if (!shape || !(radius_m > 0)) return NO_AIR;
  const rho = Math.exp(-Math.max(0, z_m) / Math.max(1, shape.scale_height * radius_m));
  const hz = shape.haze && shape.haze.tau > 0 ? shape.haze.tau / shape.scale_height : 0;
  const gas = shape.beta.map((b) => (b * rho) / radius_m) as Rgb;
  const haze = [0, 1, 2].map((c) => (hz * (shape.haze?.albedo[c] ?? 1) * rho) / radius_m) as Rgb;
  const ext = [0, 1, 2].map((c) => gas[c]! + ((shape.absorb?.[c] ?? 0) * rho) / radius_m + (hz * rho) / radius_m) as Rgb;
  return { ext, gas, haze, g: shape.haze?.g ?? 0 };
}

/** Rayleigh's phase function and Henyey-Greenstein's, per steradian, at cosine ν. */
export const rayleighPhase = (nu: number) => (3 / (16 * Math.PI)) * (1 + nu * nu);
export function hgPhase(g: number, nu: number): number {
  const b = Math.max(1e-4, 1 + g * g - 2 * g * nu);
  return (1 - g * g) / (4 * Math.PI * b * Math.sqrt(b));
}

const sub = (a: V3, b: V3): Rgb => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);

/**
 * Illuminance a lamp puts on a surface at p with unit normal n, per colour, lux (its colour at unit luminance times
 * the lux), through air of extinction `air.ext` over the distance. The shader does the same sum (gpu-lights.ts).
 */
export function lampLux(l: LampLight, p: V3, n: V3, air: AirHere = NO_AIR): Rgb {
  if (!l.on) return [0, 0, 0];
  const v = sub(p, l.at);
  const d = Math.max(1e-3, len(v));
  const dir: V3 = [v[0] / d, v[1] / d, v[2] / d];
  const cosT = Math.max(0, -dot(n, dir));
  const s = l.spread_m ?? 0;
  const e = (lampCandela(l) * beamShare(l, dir) * cosT) / (d * d + s * s);
  const rgb = lampRgb(l.colour_k, l.colour_nm);
  return [0, 1, 2].map((c) => rgb[c]! * e * Math.exp(-air.ext[c]! * d)) as Rgb;
}

/**
 * Light a lamp's beam sends toward an eye at `eye` along unit direction `dir` over a length `far` (m), per colour, in
 * lux per steradian (cd/m² for a lamp of unit colour): single scattering, ∫ σ_s(c) P(ν) I(ŝ) / r² · e^(−β(r + t)) dt.
 * Marched by angle seen from the lamp (equiangular steps, Kulla and Fajardo 2012): with t = t_c + h tan θ the inverse
 * square cancels against dt, so a few steps hold the bright part near the lamp as well as many even ones. A city's
 * spread lifts the lamp off the line by its radius. Nothing in vacuum. The shader marches the same (gpu-lights.ts).
 */
export function lampGlow(l: LampLight, eye: V3, dir: V3, far: number, air: AirHere, steps = 6): Rgb {
  const out: Rgb = [0, 0, 0];
  if (!l.on || far <= 0 || air.gas[1] + air.haze[1] <= 0) return out;
  const I = lampCandela(l);
  const rgb = lampRgb(l.colour_k, l.colour_nm);
  const q = sub(l.at, eye);
  const tc = dot(q, dir);
  const h0 = len(sub(q, [dir[0] * tc, dir[1] * tc, dir[2] * tc]));
  const h = Math.max(1e-3, Math.hypot(h0, l.spread_m ?? 0));
  const a = Math.atan((0 - tc) / h);
  const b = Math.atan((far - tc) / h);
  const dth = (b - a) / steps;
  for (let i = 0; i < steps; i++) {
    const th = a + (i + 0.5) * dth;
    const t = tc + h * Math.tan(th);
    const p: V3 = [eye[0] + dir[0] * t, eye[1] + dir[1] * t, eye[2] + dir[2] * t];
    const v = sub(p, l.at);
    const r = Math.max(1e-3, len(v));
    const from: V3 = [v[0] / r, v[1] / r, v[2] / r];
    // ν: the angle between the light's way (lamp to point) and on to the eye (back along dir).
    const nu = -dot(from, dir);
    const e = (I * beamShare(l, from) * dth) / h;
    for (let c = 0; c < 3; c++) out[c] = out[c]! + rgb[c]! * e * (air.gas[c]! * rayleighPhase(nu) + air.haze[c]! * hgPhase(air.g, nu)) * Math.exp(-air.ext[c]! * (r + t));
  }
  return out;
}

/**
 * The brightest beam glow a lamp can put in view (the light's own units, as `lampGlow`, luminance-weighted): its glow
 * along rays every 30 degrees round the eye and every 20 from 60 below to 60 above, each 10 km long. A glow under
 * the bottom display step at the frame's exposure (hot-glow.ts GLOW_FLOOR, the one floor for glows) is not marched
 * on the GPU; in thick air it always shows.
 */
export function glowPeak(l: LampLight, eye: V3, air: AirHere): number {
  if (!l.on || air.gas[1] + air.haze[1] <= 0) return 0;
  let best = 0;
  for (let az = 0; az < 12; az++)
    for (let el = -3; el <= 3; el++) {
      const a = (az * Math.PI) / 6;
      const e = (el * Math.PI) / 9;
      const g = lampGlow(l, eye, [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)], 1e4, air);
      best = Math.max(best, 0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2]);
    }
  return best;
}

/** How far a lamp's light is worth drawing: where its lux on a face-on surface fall to `floor_lux` (inverse square). */
export function lampReach(l: Pick<LampLight, "flux_lm" | "beam_deg">, floor_lux = 1e-3): number {
  return Math.sqrt(lampCandela(l) / floor_lux);
}

/** The most lamps drawn at once (the nearest and brightest), and how many of those show their beam in the air. */
export const MAX_LAMPS = 8;
export const MAX_GLOWS = 4;

/**
 * The lamps a frame draws: those switched on, brightest at the eye first (candela over the square of the distance),
 * at most MAX_LAMPS. Ties keep the list's order, so the pick is stable frame to frame.
 */
export function lampsToDraw(lights: readonly StageLight[], eye: V3): LampLight[] {
  const lamps = lights.filter((l): l is LampLight => l.kind === "lamp" && l.on && l.flux_lm > 0);
  const score = (l: LampLight) => lampCandela(l.lit_lm === undefined ? l : { ...l, flux_lm: l.lit_lm }) / (Math.max(0.1, len(sub(l.at, eye))) ** 2 + (l.spread_m ?? 0) ** 2);
  return lamps
    .map((l, i) => ({ l, i, s: score(l) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, MAX_LAMPS)
    .map((x) => x.l);
}

/** A light part's numbers (base-parts kind "light", ui-contract `PartLight`). */
export interface LightNumbers {
  flux_lm: number;
  beam_deg: number;
  colour_k?: number;
  /** A coloured lamp's own wavelength, nm, in place of a temperature. */
  colour_nm?: number;
}

/** A lamp from a part's or a record's numbers, placed at `at` and aimed along `aim` (unit; absent all round). */
export function lampOf(id: string, n: LightNumbers, at: V3, aim?: V3, on = true, spread_m?: number): LampLight {
  return { kind: "lamp", id, at, ...(aim && n.beam_deg < 180 ? { aim } : {}), flux_lm: n.flux_lm, beam_deg: n.beam_deg, ...(n.colour_k !== undefined ? { colour_k: n.colour_k } : {}), ...(n.colour_nm !== undefined ? { colour_nm: n.colour_nm } : {}), ...(spread_m ? { spread_m } : {}), on };
}

/** Where a walker holds their own lamp: a little to the right of and below the eye, metres (a picture choice). */
export const CARRIED_AT_M: readonly [number, number] = [0.25, -0.3];

/**
 * The walker's own carried lamp (base-parts `hand-lamp`): held by the eye, pointing where the eye looks. Its light
 * comes from just beside the eye, so the beam's glow in the air is seen nearly end-on, as a real torch's is.
 */
export function carriedLamp(n: LightNumbers, eye: V3, forward: V3, on: boolean): LampLight {
  const f = len(forward) > 0 ? forward : ([1, 0, 0] as V3);
  const fl = len(f);
  const fw: V3 = [f[0] / fl, f[1] / fl, f[2] / fl];
  // Right of the eye on level ground: forward × up.
  const rl = Math.hypot(fw[1], fw[0]) || 1;
  const right: V3 = [fw[1] / rl, -fw[0] / rl, 0];
  const at: V3 = [eye[0] + right[0] * CARRIED_AT_M[0], eye[1] + right[1] * CARRIED_AT_M[0], eye[2] + CARRIED_AT_M[1]];
  return lampOf("carried", n, at, fw, on);
}

/** A placed light's aim, `{az_deg, el_deg}` (bearing from north toward east, height above the level), as east-north-up. */
export function aimOf(a: { az_deg: number; el_deg: number } | undefined, beam_deg: number): V3 | undefined {
  if (beam_deg >= 180) return undefined;
  if (!a) return [0, 0, -1];
  const az = (a.az_deg * Math.PI) / 180;
  const el = (a.el_deg * Math.PI) / 180;
  return [Math.cos(el) * Math.sin(az), Math.cos(el) * Math.cos(az), Math.sin(el)];
}

/**
 * Where the eye settles under its own lamp: the light a grey card (reflectance 0.18, the photographer's mid grey) gets
 * where the brightest lamp's beam meets level ground ahead, as it would get it face-on, in the drawing's units. The
 * view adapts to whichever is brighter, this or the sky, so a lamp at night reads like a lamp and what it lights shows
 * its own colours (night-sky.ts adapts to the sky the same way).
 */
/**
 * Where each lamp's beam lands, as looks for the camera's meter (camera.ts): the pool's middle on level ground at
 * `ground_z` (or a few metres off for a lamp aimed level or up), its luminance in the drawing's units (ground of
 * `albedo`, lit by the lamp, seen through the air), and its share of the frame (the pool's solid angle over the
 * view's), for pools in the frame. The meter's grid of looks is too coarse to find a lamp's pool, so each lamp says
 * where its light went. Empty without lamps or a unit.
 */
export function lampPoolLooks(lamps: readonly LampLight[], view: { eye: V3; forward: V3; up: V3; fovY: number; aspect: number }, ground_z: number, lux_per_unit: number, air: AirHere = NO_AIR, albedo = 0.18): { L: number; share: number }[] {
  if (!(lux_per_unit > 0)) return [];
  const fl = len(view.forward) || 1;
  const F: V3 = [view.forward[0] / fl, view.forward[1] / fl, view.forward[2] / fl];
  const r0: V3 = [F[1] * view.up[2] - F[2] * view.up[1], F[2] * view.up[0] - F[0] * view.up[2], F[0] * view.up[1] - F[1] * view.up[0]];
  const rl = len(r0) || 1;
  const R: V3 = [r0[0] / rl, r0[1] / rl, r0[2] / rl];
  const U: V3 = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]];
  const ty = Math.tan(view.fovY / 2);
  const tx = ty * view.aspect;
  const frame = 4 * tx * ty;
  const out: { L: number; share: number }[] = [];
  for (const l of lamps) {
    if (!l.on) continue;
    const down = l.aim && l.aim[2] < -0.05 ? l.aim : null;
    const t = down ? Math.min(30, Math.max(1, (ground_z - l.at[2]) / down[2])) : 5;
    const aim = down ?? l.aim ?? ([0, 0, -1] as V3);
    const p: V3 = down ? [l.at[0] + t * aim[0], l.at[1] + t * aim[1], ground_z] : [l.at[0] + t * (aim[0] || 0), l.at[1] + t * (aim[1] || 0), ground_z];
    const v = sub(p, view.eye);
    const de = len(v);
    if (!(de > 0.05)) continue;
    const d: V3 = [v[0] / de, v[1] / de, v[2] / de];
    const z = dot(d, F);
    if (!(z > 0)) continue;
    const a = dot(d, R) / z;
    const b = dot(d, U) / z;
    if (Math.abs(a) > tx || Math.abs(b) > ty) continue;
    const lux = lampLux(l, p, [0, 0, 1], air)[1] * Math.exp(-air.ext[1] * de);
    // The pool's radius on the ground: the beam's half-angle at the distance it travelled, plus a city's spread.
    const half = (Math.min(80, l.beam_deg) * Math.PI) / 180;
    const r = Math.hypot(len(sub(p, l.at)) * Math.tan(half), l.spread_m ?? 0);
    const omega = (Math.PI * r * r * Math.abs(d[2])) / (de * de);
    out.push({ L: (albedo * lux) / lux_per_unit / Math.PI, share: Math.min(1, omega / (z * z) / frame) });
  }
  return out;
}

export function lampSceneLight(lamps: readonly LampLight[], eye: V3, ground_z: number, lux_per_unit: number, air: AirHere = NO_AIR): number {
  if (!(lux_per_unit > 0)) return 0;
  let best = 0;
  for (const l of lamps) {
    if (!l.on) continue;
    const down = l.aim && l.aim[2] < -0.05 ? l.aim : null;
    // Where the beam lands on level ground ahead; a lamp aimed level or up lights what stands a few metres off.
    const t = down ? Math.min(30, Math.max(1, (ground_z - l.at[2]) / down[2])) : 5;
    const d = Math.hypot(t, l.spread_m ?? 0);
    const e = (lampCandela(l) / (d * d)) * Math.exp(-air.ext[1] * (d + len(sub(eye, l.at))));
    best = Math.max(best, e);
  }
  return (0.18 * best) / lux_per_unit / Math.PI;
}
