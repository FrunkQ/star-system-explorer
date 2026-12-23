// The camera every True view is seen through (Alex, 9 Dec 2026: "we have zoom, exposure and iris effectively
// modelled... that IS a camera"; "auto covers up a lot of sins and we can always show things in their best light...
// a user CAN mess with things afterwards for manual shots"; "we see the sliders adjust to show the best view").
// Presentation only: the camera never changes a fact, and a postcard keeps its settings in its view (PostcardView is
// a ViewChoice), so it draws the same again.
//
// Three settings (Alex, 9 Dec 2026: "human eye (has eye parameters - can add alien eyes later in 4.1), auto (the best
// exposed view) and manual (user controlled)"; views open in Auto, his pick the same day). Human eye sees as an eye
// adapted to the scene does, from the eye's numbers (EyeModel, one row per kind of eye): dim scenes read dim and below
// its night limit nothing shows. Auto is the best-exposed view. Manual holds the viewer's shutter time. The faint-glow
// lift that True once offered as "Long exposure" folds into this camera: a long shutter brings faint light out for real.
//
// The model is a real camera's: a reflected-light meter reads the scene (renderer camera.ts), auto picks the shutter
// time that puts the reading at middle grey, compensation moves that in stops, and Manual holds a shutter time the
// viewer chose. The iris and the sensitivity are held at f/8 and ISO 100: nothing here models depth of field or
// sensor noise, so a dial for them would only repeat the shutter's work (and a real camera's aperture and ISO change
// the picture in ways we do not draw). Exposure here is one number per frame, the renderer's `exposure`.

import { sayNumber } from "./figures.ts";
import { constant } from "./sheet.ts";
/** How the camera is set: an eye adapted to the scene; auto meters every frame for the best exposure; manual holds the
 * shutter time the viewer chose; multi lays several exposures into one picture, all picked by the meter: the bright
 * thing at auto's, and each kind of faint thing round it at a longer one (Alex, 23 Dec 2026). */
export type CameraMode = "eye" | "auto" | "manual" | "multi";
/** The settings every True view offers; "multi" is offered only where a view draws it (view-controls.ts `multi`). */
export const CAMERA_MODES: readonly CameraMode[] = ["eye", "auto", "manual"];
export const CAMERA_MODE_WORDS: Record<CameraMode, string> = { eye: "Human eye", auto: "Auto", manual: "Manual", multi: "Multi-exposure" };

/**
 * An eye, as numbers (a row: another species' eye is another row, Alex 9 Dec 2026, "alien eyes later in 4.1"). How it
 * draws: adapted to the scene's luminance La it maps the scene's average to a key that falls as the light falls
 * (`adaptedKey`), and below its night limit it cannot adapt further, so a darker scene draws darker still.
 */
export interface EyeModel {
  id: string;
  name: string;
  /** The pupil's diameter, mm, fully closed and fully open. */
  pupil_mm: readonly [number, number];
  /** The eye's focal length, mm (the pupil over it gives the eye's f-number). */
  focal_mm: number;
  /** The eye's integration time, s (its "shutter"; Bloch's law holds below it). */
  integration_s: number;
  /** The dimmest luminance the eye adapts to, cd/m² (its absolute threshold, dark-adapted). */
  floor_cd: number;
  /** The scene the eye's key is reckoned from, cd/m²: 18% grey under the Sun at 45° on Earth (about 9e4 lx). */
  day_cd: number;
}

export const HUMAN_EYE: EyeModel = { id: "human", name: "Human eye", pupil_mm: [2, 8], focal_mm: 17, integration_s: 0.1, floor_cd: 1e-6, day_cd: (0.18 * 9e4 * Math.SQRT1_2) / Math.PI };

/**
 * The middle grey an eye adapted to luminance La (cd/m²) maps the scene's average to (Krawczyk et al. 2005, after
 * Reinhard et al. 2002): about 0.7 by day, falling as the light falls, so dusk reads dimmer than noon and night dark
 * however open the eye is.
 */
export const adaptedKey = (La: number): number => Math.max(0.01, 1.03 - 2 / (2 + Math.log10(Math.max(0, La) + 1)));

/**
 * How bright an eye draws a scene whose meter reads La (cd/m²), over a perfect meter's exposure (which puts La at
 * middle grey): its key against its daylight key, and nothing more below its night limit. 1 for a daylit scene.
 */
export function eyeOver(La_cd: number, eye: EyeModel = HUMAN_EYE): number {
  if (!(La_cd > 0)) return 0;
  return Math.min(1, La_cd / eye.floor_cd) * (adaptedKey(La_cd) / adaptedKey(eye.day_cd));
}

/** The eye's pupil for an adapted luminance (Moon and Spencer 1944: D = 4.9 − 3 tanh(0.4 log10 L)), held in its range. */
export function pupilFor(La_cd: number, eye: EyeModel = HUMAN_EYE): number {
  const d = 4.9 - 3 * Math.tanh(0.4 * Math.log10(Math.max(1e-9, La_cd)));
  return Math.min(eye.pupil_mm[1], Math.max(eye.pupil_mm[0], d));
}

/** The fixed iris (f-number) and sensitivity (ISO) the shutter times are given at. */
export const CAMERA_F = 8;
export const CAMERA_ISO = 100;
/** A reflected-light meter's calibration constant, cd s m⁻² (ISO 2720: K = 12.5 for most makers). */
export const METER_K = 12.5;

/**
 * Shutter times a camera offers, seconds: whole stops from 1/8000 s to 30 s, then the long exposures a tripod and a
 * cable release give, to an hour (Alex: long exposures "to really bring out the background").
 */
export const SHUTTER_STEPS: readonly number[] = [1 / 8000, 1 / 4000, 1 / 2000, 1 / 1000, 1 / 500, 1 / 250, 1 / 125, 1 / 60, 1 / 30, 1 / 15, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8, 15, 30, 60, 120, 240, 480, 900, 1800, 3600];
/** Compensation in auto, stops: thirds from −6 to +6, a camera's dial widened (Alex asked for more than ±2). */
export const COMP_STEPS: readonly number[] = Array.from({ length: 37 }, (_, i) => Math.round((i / 3 - 6) * 1000) / 1000);

/** The shutter time auto picks for a metered luminance (cd/m²) at f/8, ISO 100: t = K N² / (L S). */
export function shutterFor(L_cd_m2: number): number {
  return L_cd_m2 > 0 ? (METER_K * CAMERA_F * CAMERA_F) / (L_cd_m2 * CAMERA_ISO) : Infinity;
}

/**
 * What a camera would be set to for an exposure time `t` at f/8, ISO 100 (the magical camera's honest numbers; Alex,
 * 9 Dec 2026): the shutter takes it where a real one can (1/8000 s to 30 s); past 30 s the sensitivity rises; under
 * 1/8000 s the iris closes. Nothing is capped, so a star's face reads f/1400 and a cave's dark ISO 4 000 000.
 */
export function settingsFor(t: number): { shutter_s: number; f: number; iso: number } {
  const lo = SHUTTER_STEPS[0]!;
  const hi = 30;
  if (!(t > 0) || !Number.isFinite(t)) return { shutter_s: hi, f: CAMERA_F, iso: CAMERA_ISO };
  if (t > hi) return { shutter_s: hi, f: CAMERA_F, iso: (CAMERA_ISO * t) / hi };
  if (t < lo) return { shutter_s: lo, f: CAMERA_F * Math.sqrt(lo / t), iso: CAMERA_ISO };
  return { shutter_s: t, f: CAMERA_F, iso: CAMERA_ISO };
}

/** A whole number with its thousands spaced ("4 000 000"), as a camera's display or a spec sheet writes it. */
function spaced(n: number): string {
  const s = String(Math.round(n));
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, "\u2009");
}
/** An f-number as a lens writes it: "f/8", "f/2.8", "f/1400". */
export function fWords(f: number): string {
  return `f/${f < 10 ? Math.round(f * 10) / 10 : spaced(f)}`;
}
/** A sensitivity as a camera writes it: "ISO 100", "ISO 4 000 000". */
export function isoWords(iso: number): string {
  return `ISO ${spaced(iso)}`;
}

/** The nearest offered shutter time (by stops). */
export function nearestShutter(t: number): number {
  if (!(t > 0) || !Number.isFinite(t)) return t > 0 ? SHUTTER_STEPS[SHUTTER_STEPS.length - 1]! : SHUTTER_STEPS[0]!;
  let best = SHUTTER_STEPS[0]!;
  for (const s of SHUTTER_STEPS) if (Math.abs(Math.log2(s / t)) < Math.abs(Math.log2(best / t))) best = s;
  return best;
}

/** What the camera is set to (from a ViewChoice: `camera`, `ev`, `shutter_s`). */
export interface CameraSetting {
  mode: CameraMode;
  /** Compensation in auto, stops (COMP_STEPS). */
  comp_ev: number;
  /** Manual's shutter time, seconds (SHUTTER_STEPS). */
  shutter_s: number;
}

/**
 * How much brighter than auto's own exposure the frame is drawn: 2^comp in auto; the eye's over auto's (`eye_scale`,
 * from the view's meter) for the eye; in manual the chosen time over the time auto would pick (`auto_s`). With no
 * meter reading the eye and manual draw as auto.
 */
export function exposureScale(set: CameraSetting, auto_s: number | null | undefined, eye_scale?: number | null): number {
  if (set.mode === "auto" || set.mode === "multi") return 2 ** set.comp_ev;
  if (set.mode === "eye") return eye_scale !== undefined && eye_scale !== null && Number.isFinite(eye_scale) ? eye_scale : 1;
  return auto_s && auto_s > 0 && Number.isFinite(auto_s) ? set.shutter_s / auto_s : 1;
}

/** The shutter time the frame is drawn at: auto's metered time moved by compensation, the time that would give the
 * eye's picture, or manual's own. */
export function shutterInUse(set: CameraSetting, auto_s: number | null | undefined, eye_scale?: number | null): number | null {
  if (set.mode === "manual") return set.shutter_s;
  if (!(auto_s && auto_s > 0 && Number.isFinite(auto_s))) return null;
  if (set.mode === "eye") return eye_scale && eye_scale > 0 ? auto_s * eye_scale : null;
  return auto_s * 2 ** set.comp_ev;
}

/** A shutter time as a camera writes it: "1/250 s", "1/2 s", "4 s", "2 min", "1 h". */
export function shutterWords(t: number | null | undefined): string {
  if (!t || !(t > 0) || !Number.isFinite(t)) return "—";
  if (t >= 3600) return `${Math.round(t / 360) / 10} h`;
  if (t >= 60) return `${Math.round(t / 6) / 10} min`;
  if (t >= 1) return `${t >= 10 ? Math.round(t) : Math.round(t * 10) / 10} s`;
  return `1/${Math.round(1 / t)} s`;
}

/** Compensation as a camera writes it, in thirds: "0 EV", "+1⅓ EV", "−⅔ EV". */
export function compWords(ev: number): string {
  if (Math.abs(ev) < 1e-6) return "0 EV";
  const thirds = Math.round(Math.abs(ev) * 3);
  const whole = Math.floor(thirds / 3);
  const frac = ["", "⅓", "⅔"][thirds % 3]!;
  return `${ev > 0 ? "+" : "−"}${whole || !frac ? whole : ""}${frac} EV`;
}

/** The lens's focal length on a full-frame camera (36 × 24 mm) for a vertical field of view, mm. */
export function focalForFov(fovY_deg: number): number {
  return 12 / Math.tan((fovY_deg * Math.PI) / 360);
}

/** What the view's meter last read, for the controls to show (the values move as auto picks them). */
/** One longer exposure in a composite, as the view that draws it tells it. */
export interface FaintExposure {
  id: string;
  what: string;
  times: number;
  cd: number;
}

export interface CameraMetered {
  /** Auto's shutter time for the scene (before compensation), seconds. */
  auto_s: number;
  /** The lens's vertical field of view, degrees, where the view knows it. */
  fov_deg?: number;
  /** The eye's exposure over auto's for the scene (`eyeOver`), where the view meters one. */
  eye_scale?: number;
  /** The luminance the meter read, cd/m² (the eye's pupil follows it). */
  La_cd?: number;
  /** Mode "multi": what the picture's subject is, and each kind of faint thing with an exposure of its own: how many
   * times longer than the subject's, and how bright its middle is (cd/m²). Told whether or not it is switched off. */
  subject?: string;
  longer?: readonly FaintExposure[];
}

/** A view's meter reading from the luminance it metered (cd/m²): auto's shutter and the eye's over auto's. */
export function meteredAt(La_cd: number, fov_deg?: number): CameraMetered {
  return { auto_s: shutterFor(La_cd), eye_scale: eyeOver(La_cd), La_cd, ...(fov_deg ? { fov_deg } : {}) };
}

/** Where the eye's numbers come from. */
export const EYE_REFS = [
  { what: "Pupil diameter against adapting luminance (D = 4.9 − 3 tanh(0.4 log10 L), about 2 to 8 mm)", cite: "Moon, P. and Spencer, D. E. 1944, On the Stiles-Crawford effect, J. Opt. Soc. Am. 34, 319; Watson, A. B. and Yellott, J. I. 2012, A unified formula for light-adapted pupil size, J. Vision 12(10):12", url: "https://doi.org/10.1167/12.10.12" },
  { what: "The adapted key: middle grey falls as the adapting luminance falls", cite: "Krawczyk, G., Myszkowski, K. and Seidel, H.-P. 2005, Perceptual effects in real-time tone mapping, SCCG '05", url: "https://doi.org/10.1145/1090122.1090154" },
  { what: "The dark-adapted eye's absolute threshold, about 1e-6 cd/m², and its integration time, about 0.1 s", cite: "Hood, D. C. and Finkelstein, M. A. 1986, Sensitivity to light, Handbook of Perception and Human Performance vol. 1, ch. 5", url: "https://www.worldcat.org/title/handbook-of-perception-and-human-performance/oclc/12081659" },
];

/**
 * The telescope that would photograph a glow of this brightness in one night (Alex, 23 Dec 2026: "show the telescope
 * needed"), were the galaxy as far from us as the Whirlpool galaxy: photon counting against a dark mountain sky.
 * Exposure times alone cannot say it, as a surface looks no fainter from further away; what a bigger mirror buys is more
 * light from each patch of it. A signal S and the sky B, in electrons, give a signal to noise of S / √(S + B)
 * (Howell 2006); the light needed fixes mirror area times time. A real picture also fights scattered light, so the size is the least that could do it.
 */
export const TELESCOPE_ASKS = {
  /** Photons/s/m² above the air from a star of magnitude 0 in a filter 88 nm wide at 0.55 µm (Bessell 1979). */
  zero: 8.8e9,
  /** The dark sky over a good mountain, V mag/arcsec² (Patat 2003). */
  sky_mag: 21.6,
  /** The share of the light that is counted, mirrors, filter and chip together. */
  counted: 0.5,
  /** Signal to noise over one patch, and the patch: detail on something bright, or a smear to be found at all, arcsec². */
  snr: 5,
  sharp_arcsec2: 1,
  smear_arcsec2: 100,
  /** One night, seconds. */
  night_s: 8 * 3600,
  /** The finest detail wanted, arcsec: sets the least mirror by diffraction. */
  detail_arcsec: 2,
} as const;
/** A surface's V magnitude in one square arcsecond from its luminance, cd/m² (the usual conversion: 1.08e5 cd/m² is 0). */
export const magPerArcsec2 = (cd: number): number => -2.5 * Math.log10(cd / 1.08e5);
/** The mirror's width, metres, that would do it; `smear`: found as a smear, not drawn in detail. */
export function mirrorFor(cd: number, smear = false): number {
  const T = TELESCOPE_ASKS;
  const least = (1.22 * 0.55e-6 * 206265) / T.detail_arcsec;
  if (!(cd > 0)) return Infinity;
  const rate = (mag: number) => T.zero * T.counted * 10 ** (-0.4 * mag);
  const s = rate(magPerArcsec2(cd));
  const area = (T.snr ** 2 * (s + rate(T.sky_mag))) / (s * s * (smear ? T.smear_arcsec2 : T.sharp_arcsec2) * T.night_s);
  return Math.max(least, Math.sqrt((4 * area) / Math.PI));
}
/** The telescope, in words: its mirror, and one people know of about that size. */
export function telescopeWords(m: number): string {
  if (!(m < 40)) return "Bigger than any telescope yet";
  const size = m < 1 ? `${Math.max(1, Math.round(m * 100))} cm` : `${m < 10 ? Math.round(m * 10) / 10 : Math.round(m)} m`;
  const like = m < 0.12 ? "a small telescope" : m < 0.5 ? "a back-garden telescope" : m < 1.5 ? "a university telescope" : m < 3 ? "one like Hubble's" : m < 7 ? "one like Webb's" : m < 11 ? "one of the world's largest" : "one like the giants being built";
  return `${size} mirror, ${like}`;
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
