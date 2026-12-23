// The camera bar (CB1; Alex, 10 to 11 Dec 2026, mock-up "Camera controls with shutter"): one bar and one shutter on
// every view, at every level from galactic filament to ground rocks, in True, Wireframe and Chart. The shutter takes a
// postcard, the only way to keep a view ("Everything is just a postcard"); the dials, guides and buttons are never on
// it. This file holds the sums only, pure and tested; chart-grammar CameraBar.svelte draws them.
//
// - What the bar holds follows the view style: True is a camera (mode, shutter, compensation, sensor, lens, HUD);
//   Wireframe and 3D are drawings (no exposure to set, so lens, HUD and shutter); a Chart is a diagram centred on its
//   level, so the bar is the shutter (with the HUD list where the chart has overlays to switch, such as the magnetic
//   field), a postcard of the chart being the way back to it and its reports.
// - Auto opens small, little more than the shutter, with More and Less (Alex 10 Dec 18:58).
// - A seat's screen can leave any part off (Play: "all these controls can be filtered off player views"), and a seat
//   with no sensors is never shown the sensor (`partsFor`). The seat filter is the hook; which crew role sees what
//   waits on the held player roles design.
// - When the picture is brighter than an eye would see it, the bar says by how much (Alex 11 Dec 00:56: "we are always
//   long exposure... we need to say so"), with a way to see it as the eye does.
// Presentation only: nothing here reaches the session or the state hash.
import { CAMERA_F, CAMERA_ISO, shutterWords, CAMERA_MODE_WORDS, SHUTTER_STEPS, exposureScale, mirrorFor, settingsFor, shutterInUse, telescopeWords, type CameraMetered, type CameraSetting } from "./camera.ts";
import { ZOOM_MM_MAX, ZOOM_MM_MIN, ZOOM_STOPS } from "./free-camera.ts";
import { EYE_LENS, lensViewBands, viewLensById, viewSpan, type ViewLens } from "./view-lens.ts";
import { BANDS, LINES } from "./light.ts";
import type { ViewStyle } from "./view-controls.ts";

/** The bar's parts, each of which a seat's screen may leave off. */
export const CAMERA_PARTS = ["shutter", "mode", "exposure", "sensor", "lens", "hud", "framing"] as const;
export type CameraPart = (typeof CAMERA_PARTS)[number];
export const CAMERA_PART_WORDS: Record<CameraPart, string> = {
  shutter: "Take a postcard",
  mode: "Camera mode",
  exposure: "Shutter and compensation",
  sensor: "Sensor",
  lens: "Lens (zoom)",
  hud: "HUD list",
  framing: "Framing",
};

/** How the bar is drawn: small (Auto's default, the shutter and a line of what it would take), or with every dial. */
export type BarSize = "small" | "more";

/** What a view style is to the camera: a picture of light, a drawing, or a diagram. */
export type BarKind = "camera" | "drawing" | "chart";
export function barKind(style: ViewStyle): BarKind {
  return style === "true" ? "camera" : style === "chart" ? "chart" : "drawing";
}

/**
 * The parts a bar shows: what the style offers, less what the seat leaves off. A chart shows the shutter, and the HUD
 * list only where the chart has overlays to switch (the magnetic field is a switch on every view, Alex 1 Dec 2026, and
 * a postcard of a chart keeps what was drawn over it); a drawing has no exposure, mode or sensor to set (Wireframe and 3D are drawn, not lit); a seat with no sensors is not
 * shown the sensor at all. `seat` absent: the GM's own screen, every part.
 */
export function partsFor(kind: BarKind, seat?: { parts?: readonly CameraPart[]; sensors?: number } | null): Set<CameraPart> {
  const offered: readonly CameraPart[] = kind === "chart" ? ["shutter", "hud"] : kind === "drawing" ? ["shutter", "lens", "hud", "framing"] : CAMERA_PARTS;
  const out = new Set<CameraPart>();
  for (const p of offered) {
    if (seat?.parts && !seat.parts.includes(p)) continue;
    if (p === "sensor" && seat && seat.sensors === 0) continue;
    out.add(p);
  }
  return out;
}

/** The size a bar opens at: small in Auto, every dial in Human eye and Manual (the viewer set those by hand). */
export function barOpens(mode: CameraSetting["mode"]): BarSize {
  return mode === "auto" ? "small" : "more";
}

/** What the mode button says: the camera's mode in True, the style's name on a drawing or a chart. */
export function barWord(kind: BarKind, style: ViewStyle, mode: CameraSetting["mode"]): string {
  if (kind === "camera") return CAMERA_MODE_WORDS[mode];
  return style === "wireframe" ? "Wireframe" : style === "3d" ? "3D" : "Chart";
}

/** Why a drawing has no exposure dials, in words. */
export const drawingSays = (style: ViewStyle): string => `${style === "3d" ? "3D" : "Wireframe"} is a drawing, so there is no exposure to set`;

/**
 * How many stops brighter than a human eye the picture is drawn (Auto and Manual), or null where that does not apply
 * (Human eye, no meter reading). `eye_scale` is the eye's exposure over Auto's for the scene (camera.ts `eyeOver`).
 * One function for the bar's note and anything else that says it.
 */
export function stopsOverEye(set: CameraSetting, metered: CameraMetered | null | undefined): number | null {
  if (set.mode === "eye" || !metered?.eye_scale || !(metered.eye_scale > 0)) return null;
  const k = exposureScale(set, metered.auto_s, metered.eye_scale) / metered.eye_scale;
  return k > 0 && Number.isFinite(k) ? Math.log2(k) : null;
}
/** The bar says so once the picture is a whole stop or more brighter than an eye would see it. */
export const LONG_NOTE_FROM_STOPS = 1;
export function longNote(stops: number | null): string | null {
  if (stops === null || stops < LONG_NOTE_FROM_STOPS - 0.5) return null;
  const n = Math.round(stops);
  return `Long exposure · ${n} ${n === 1 ? "stop" : "stops"} brighter than your eye`;
}

/** "about 2,600 times longer", to two figures. */
export function longerWords(times: number): string {
  if (times < 1.5) return "at the same exposure";
  const round = 10 ** Math.max(0, Math.floor(Math.log10(times)) - 1);
  return `about ${String(Math.round(times / round) * round).replace(/\B(?=(\d{3})+(?!\d))/g, ",")} times longer`;
}
/** How long an exposure runs, in the words people use for it: "30 s", "9 h", "12 days", "6.2 years". */
export function runsWords(t: number): string {
  const days = t / 86400;
  if (!(days >= 2)) return shutterWords(t);
  if (days < 730) return `${days < 10 ? Math.round(days * 10) / 10 : Math.round(days)} days`;
  const years = days / 365.25;
  return `${years < 10 ? Math.round(years * 10) / 10 : Math.round(years).toLocaleString("en-GB")} years`;
}
/** What the bar says of a picture made of several exposures (mode "multi"), or null in any other. */
export function multiNote(set: CameraSetting, metered: CameraMetered | null | undefined, hidden: readonly string[] = []): string | null {
  if (set.mode !== "multi" || !metered?.longer) return null;
  const n = metered.longer.length + 1;
  if (n === 1) return "Composite photo \u00b7 nothing fainter to bring out";
  const on = [SUBJECT, ...metered.longer.map((l) => l.id)].filter((id) => !hidden.includes(id)).length;
  return `Composite photo \u00b7 ${on < n ? `${on} of ${n}` : n} exposures`;
}
/** One exposure of a composite: what it was for, the camera's settings for it, and how it compares with the first. */
export interface ExposureRow {
  /** `SUBJECT`, or the faint kind's id: what a press switches off or on (`ViewChoice.hidden`). */
  id: string;
  what: string;
  shutter_s: number;
  f: number;
  iso: number;
  /** "the ordinary exposure", or "about 2,600 times longer". */
  says: string;
  /** The telescope that would photograph it in one night. */
  telescope: string;
}
/** The id of a composite's own subject, beside its faint kinds'. */
export const SUBJECT = "subject";
/** Every exposure in a composite, the subject's own first (mode "multi"); empty in any other mode or before the meter
 * has read. The settings hold the iris and the sensitivity past 30 s and let the time run, so that the exposures compare
 * (the bar's plate raises the sensitivity instead, `settingsFor`: here that would read ISO 638 094 783). */
export function exposureRows(set: CameraSetting, metered: CameraMetered | null | undefined): ExposureRow[] {
  const first = set.mode === "multi" && metered?.longer ? shutterInUse(set, metered.auto_s, metered.eye_scale) : null;
  if (!first) return [];
  const all = [{ id: SUBJECT, what: metered!.subject ?? "subject", times: 1, cd: metered!.La_cd ?? 0 }, ...metered!.longer!];
  const held = (t: number) => (t > 30 ? { shutter_s: t, f: CAMERA_F, iso: CAMERA_ISO } : settingsFor(t));
  return all.map((l, i) => ({
    id: l.id,
    what: l.what.charAt(0).toUpperCase() + l.what.slice(1),
    ...held(first * l.times),
    says: i === 0 ? "the ordinary exposure" : longerWords(l.times),
    telescope: telescopeWords(mirrorFor(l.cd, i > 0)),
  }));
}

// ---- Click-stop dials ----

/** One stop on a dial: what it says, a second line (a lens stop's name), whether a phone's camera could not give it. */
export interface DialStop<T> {
  value: T;
  label: string;
  sub?: string;
  /** A stop a phone's camera does not offer: marked amber (Alex 10 Dec: "silly stops they don't have"). */
  beyond?: boolean;
}

/** The longest exposure a phone's own camera offers, seconds (night modes stop at about 30 s). */
export const PHONE_LONGEST_S = 30;
/** The longest lens a phone carries, mm (35 mm equivalent; the longest periscope lenses are about 240 mm). */
export const PHONE_LONGEST_MM = 240;

/** The shutter's stops, a phone's beyond 30 s marked. */
export function shutterStops(words: (t: number) => string): DialStop<number>[] {
  return SHUTTER_STEPS.map((t) => ({ value: t, label: words(t).replace(/ s$/, t < 1 ? "" : " s"), ...(t > PHONE_LONGEST_S ? { beyond: true } : {}) }));
}

/** The lens's stops in mm: the named stops with the steps between, from the Zoom's range, a phone's beyond 240 mm marked. */
export const LENS_STOPS_MM: readonly number[] = [ZOOM_MM_MIN, 24, 35, 50, 70, 100, 150, 250, 500, 1000, ZOOM_MM_MAX];
export function lensStops(): DialStop<number>[] {
  return LENS_STOPS_MM.map((mm) => {
    const name = ZOOM_STOPS.find((s) => s.mm === mm)?.name;
    return { value: mm, label: String(mm), ...(name ? { sub: name } : {}), ...(mm > PHONE_LONGEST_MM ? { beyond: true } : {}) };
  });
}
/** The stop nearest a value, by ratio (as a dial's detent is felt). */
export function nearestStop(stops: readonly number[], v: number): number {
  if (!(v > 0) || !stops.length) return 0;
  let best = 0;
  for (let i = 1; i < stops.length; i++) if (Math.abs(Math.log(stops[i]! / v)) < Math.abs(Math.log(stops[best]! / v))) best = i;
  return best;
}
/** The window of a dial the bar shows: `span` stops either side of `at`, null where the dial runs out. */
export function dialWindow<T>(stops: readonly DialStop<T>[], at: number, span = 2): ({ stop: DialStop<T>; i: number } | null)[] {
  const out: ({ stop: DialStop<T>; i: number } | null)[] = [];
  for (let o = -span; o <= span; o++) {
    const i = at + o;
    out.push(i >= 0 && i < stops.length ? { stop: stops[i]!, i } : null);
  }
  return out;
}

// ---- The sensor ----

/**
 * The sensor's single bands in wavelength order, short to long (Desk A: the stepper on the bar). Visible is the eye's
 * own colours; a colour camera, the narrowband palettes and the blends are in the sensor panel.
 */
export const SENSOR_STEPS: readonly string[] = ["xray", "uv", EYE_LENS, "near-ir", "mid-ir", "radio"];

/** Where a lens stands on the stepper: its own place, or the place of the band it is seen in (a blend: Visible). */
export function sensorAt(l: ViewLens): number {
  const own = SENSOR_STEPS.indexOf(l.id);
  if (own >= 0) return own;
  const band = lensViewBands(l);
  if (band.length !== 1) return SENSOR_STEPS.indexOf(EYE_LENS);
  const of: Record<string, string> = { visible: EYE_LENS, infrared: "near-ir", ultraviolet: "uv", xray: "xray", radio: "radio" };
  return Math.max(0, SENSOR_STEPS.indexOf(of[band[0]!] ?? EYE_LENS));
}

/**
 * The next sensor along (`dir` +1 longer waves, −1 shorter) that this view can draw, or null at the end. From a lens
 * off the stepper (a palette, a blend) the first step either way lands on its own band's place, so the way back to
 * plain Visible is one press.
 */
export function sensorStep(l: ViewLens, dir: 1 | -1, ok: (l: ViewLens) => boolean): string | null {
  const own = SENSOR_STEPS.indexOf(l.id);
  for (let i = own >= 0 ? own + dir : sensorAt(l); i >= 0 && i < SENSOR_STEPS.length; i += dir) {
    const x = viewLensById(SENSOR_STEPS[i]!);
    if (x && x.id !== l.id && ok(x)) return x.id;
  }
  return null;
}

/** The sensor as the bar names it: the eye's own colours read "Visible"; every other lens by its own name. */
export function sensorName(l: ViewLens): string {
  return l.id === EYE_LENS ? "Visible" : l.name;
}

// ---- The spectrum (the sensor panel's full-width strip) ----

/** One stretch of light a lens takes, and the colour it lays it in on the picture ("natural": Visible's own colours). */
export interface LensSpan {
  from_m: number;
  to_m: number;
  colour: string;
  label: string;
}
/**
 * The light a lens takes, as stretches of the spectrum: a band, a view band's whole span, an emission line (a narrow
 * filter, drawn a hair wide) or a range. The eye takes visible light in its own colours; a field (the magnetic field)
 * is no light and takes none.
 */
export function lensSpans(l: ViewLens): LensSpan[] {
  if (l.mode === "eye" || l.mode === "symbols") return [{ from_m: VISIBLE_FROM_M, to_m: VISIBLE_TO_M, colour: "natural", label: l.mode === "eye" ? "Visible light, as a person sees it" : "The chart's own colours" }];
  const out: LensSpan[] = [];
  for (const x of l.layers) {
    const s = x.source;
    let r: { from_m: number; to_m: number } | undefined;
    if ("field" in s) continue;
    if ("view" in s) r = viewSpan(s.view);
    else if ("band" in s) r = BANDS.find((b) => b.id === s.band);
    else if ("line" in s) {
      const at = LINES.find((b) => b.id === s.line)?.at_m;
      r = at ? { from_m: at, to_m: at } : undefined;
    } else r = s;
    if (r) out.push({ from_m: r.from_m, to_m: r.to_m, colour: x.colour, label: x.label });
  }
  return out;
}

/** The strip's ends, metres: 0.01 nm to 10 m, short waves to long. */
export const SPECTRUM_FROM_M = 1e-11;
export const SPECTRUM_TO_M = 10;
/** Where a wavelength sits along the strip, 0 to 1 (log scale). */
export function spectrumAt(m: number): number {
  const a = Math.log10(SPECTRUM_FROM_M);
  const b = Math.log10(SPECTRUM_TO_M);
  return Math.max(0, Math.min(1, (Math.log10(Math.max(1e-30, m)) - a) / (b - a)));
}
/** Visible light's ends, metres (the close-up under the strip). */
export const VISIBLE_FROM_M = 3.8e-7;
export const VISIBLE_TO_M = 7.5e-7;
/** Where a wavelength sits in the visible close-up, 0 to 1 (linear), or null outside it. */
export function visibleAt(m: number): number | null {
  return m < VISIBLE_FROM_M || m > VISIBLE_TO_M ? null : (m - VISIBLE_FROM_M) / (VISIBLE_TO_M - VISIBLE_FROM_M);
}
/** The named regions along the strip, as the master sheet's light rows group them. */
export const SPECTRUM_REGIONS: readonly { name: string; from_m: number; to_m: number }[] = [
  { name: "X-ray", from_m: 1e-11, to_m: 1e-8 },
  { name: "Ultraviolet", from_m: 1e-8, to_m: VISIBLE_FROM_M },
  { name: "Visible", from_m: VISIBLE_FROM_M, to_m: VISIBLE_TO_M },
  { name: "Near infrared", from_m: VISIBLE_TO_M, to_m: 5e-6 },
  { name: "Thermal infrared", from_m: 5e-6, to_m: 2.5e-5 },
  { name: "Far infrared and microwaves", from_m: 2.5e-5, to_m: 1e-2 },
  { name: "Radio", from_m: 1e-2, to_m: SPECTRUM_TO_M },
];

