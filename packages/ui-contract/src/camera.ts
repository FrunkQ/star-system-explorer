// The camera every True view is seen through (Alex, 9 Dec 2026: "we have zoom, exposure and iris effectively
// modelled... that IS a camera"; "auto covers up a lot of sins and we can always show things in their best light...
// a user CAN mess with things afterwards for manual shots"; "we see the sliders adjust to show the best view").
// Presentation only: the camera never changes a fact, and a postcard keeps its settings in its view (PostcardView is
// a ViewChoice), so it draws the same again.
//
// The model is a real camera's: a reflected-light meter reads the scene (renderer camera.ts), auto picks the shutter
// time that puts the reading at middle grey, compensation moves that in stops, and Manual holds a shutter time the
// viewer chose. The iris and the sensitivity are held at f/8 and ISO 100: nothing here models depth of field or
// sensor noise, so a dial for them would only repeat the shutter's work (and a real camera's aperture and ISO change
// the picture in ways we do not draw). Exposure here is one number per frame, the renderer's `exposure`.

/** How the camera is set: auto meters every frame; manual holds the shutter time the viewer chose. */
export type CameraMode = "auto" | "manual";
export const CAMERA_MODES: readonly CameraMode[] = ["auto", "manual"];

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
 * How much brighter than auto's own exposure the frame is drawn: 2^comp in auto; in manual the chosen time over the
 * time auto would pick (`auto_s`, from the view's meter). With no meter reading manual draws as auto.
 */
export function exposureScale(set: CameraSetting, auto_s: number | null | undefined): number {
  if (set.mode === "auto") return 2 ** set.comp_ev;
  return auto_s && auto_s > 0 && Number.isFinite(auto_s) ? set.shutter_s / auto_s : 1;
}

/** The shutter time the frame is drawn at: auto's metered time moved by compensation, or manual's own. */
export function shutterInUse(set: CameraSetting, auto_s: number | null | undefined): number | null {
  if (set.mode === "manual") return set.shutter_s;
  return auto_s && auto_s > 0 && Number.isFinite(auto_s) ? auto_s * 2 ** set.comp_ev : null;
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
export interface CameraMetered {
  /** Auto's shutter time for the scene (before compensation), seconds. */
  auto_s: number;
  /** The lens's vertical field of view, degrees, where the view knows it. */
  fov_deg?: number;
}
