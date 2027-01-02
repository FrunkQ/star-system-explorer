// The standard view controls (interface style rule 12, Alex 22 Nov 2026): every diagram display offers the same two
// choices, in the same place, with the same words. **View style**: Chart (2D, and pressed again 3D), True, Wireframe. **Seen from**: Above,
// Tilted, Edge-on, Free. A view declares what it can draw (`ViewModule.controls`); what it cannot is still listed,
// quiet, with the reason, so the control never rearranges itself from one screen to the next. The choice belongs to
// the viewer (any seat), is kept on their device, and later per panel. Presentation only: never in the campaign.
import { SHEET_BANDS } from "./sheet.ts";
import { deviceMaxLayers, fitMix, type CompositeLayer } from "./composite.ts";
import { STEP_WORDS, type LensStep } from "./whole-body.ts";
import { HONESTY_WORDS } from "./light.ts";
import { DEFAULT_WIRE_LOOK, nextWireLook, readWireDetail, readWireLook, WIRE_DETAILS, wireframeLabel, WIRE_LOOK_SAYS, WIRE_LOOKS, type WireLook } from "./wire-look.ts";
import { CAMERA_MODE_WORDS, COMP_STEPS, SHUTTER_STEPS, compWords, shutterWords, type CameraMode, type CameraSetting } from "./camera.ts";
import { CAMERA_FILTERS, CONTRAST_STEPS, FILTER_AMOUNTS, gradeFor, gradeNote, type CameraFilter, type Grade } from "./camera-filters.ts";
import { DEFAULT_LENS, EYE_LENS, MAG_LENS, SYMBOLS_LENS, LEVEL_LENSES, checkViewLens, lensBand, lensHonesty, lensFromOld, lensLayers, lensViewBands, lensesInBand, nextLens, viewLensById, viewLenses, type ViewLens } from "./view-lens.ts";

export const VIEW_STYLES = ["chart", "3d", "true", "wireframe"] as const;
export type ViewStyle = (typeof VIEW_STYLES)[number];
export const SEEN_FROM = ["above", "tilted", "edge", "free"] as const;
export type SeenFrom = (typeof SEEN_FROM)[number];

/** Scale (Alex, 23 Nov 2026): Readable exaggerates sizes and spacing so everything can be seen (the default); Real
 * draws sizes and distances as they truly are. */
export const SCALES = ["readable", "real"] as const;
export type ViewScale = (typeof SCALES)[number];
export const SCALE_WORDS: Record<ViewScale, string> = { readable: "Readable", real: "Real" };

/** HUD (Alex, 23 Nov 2026): one switch for the clutter over a True view (orbit lines, names, outlines). Off looks
 * like a photograph, on like a heads-up overview. Off by default. */
export const HUD_WORDS: Record<"off" | "on", string> = { off: "Off", on: "On" };
/** Sky (Alex, 4 Dec 2026): the background stars and the galaxy's glow behind a True view, on or off. On by default;
 * off leaves black space, for a clean subject. A presentation choice beside the HUD, kept on a postcard with it. */
export const SKY_WORDS: Record<"off" | "on", string> = { off: "Off", on: "On" };
/** What stands behind a world with the Sky off (US3): black, or a plain colour a video editor can take out. */
export const BEHIND_COLOURS = [
  { id: "black", label: "Black", hex: "#000000" },
  { id: "green", label: "Green", hex: "#00b140" },
  { id: "blue", label: "Blue", hex: "#0047bb" },
] as const;
/** A plain colour as it is kept: "#rrggbb", lower case; null for black, which is what space is anyway, or for anything else. */
export function behindColour(v: unknown): string | null {
  const c = typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null;
  return c === "#000000" ? null : c;
}
export const WHY_NO_SKY = "The sky behind is drawn in True only, where the view draws it";
/** How True's faint light is drawn (visual polish design 16.7): at its true brightness ("eye"), where beside a sunlit
 * world the stars fade as they really do, or lifted by one stated ratio ("long", a composite that says so). The views
 * now draw "eye" always (Alex 9 Dec 2026 chose it over 24 Nov's "long exposure on by default"); the lift folded into
 * the camera (camera.ts), whose long shutter brings faint light out for real, so True offers one camera control, not
 * two. "long" stays a look recipe's setting (passes.ts) and the words for a picture that was made at one. */
export type ViewExposure = "long" | "eye";
export const VIEW_EXPOSURES: readonly ViewExposure[] = ["long", "eye"];
/**
 * How the sky behind a sunlit world is lit in True (Alex, 22 Dec 2026: the starfield always there, "starfield shoudl
 * always contain nebulae"). A sunlit world is some hundred million times brighter than the Milky Way, so at one
 * exposure the space behind it is black. "lifted": Auto, the best-exposed view, gives the sky its own exposure, a
 * composite that says so (`SKY_LIFT_SAYS`). "eye": Human eye, the sky at its real brightness in the eye's colours.
 * "camera": Manual, the same real brightness in a camera's colours, brought out by a long shutter.
 */
export type SkyLight = "lifted" | "eye" | "camera";
/** The sky's light for a camera mode (a postcard keeps its own; none kept is Auto). */
export const skyLightOf = (mode: CameraMode | undefined): SkyLight => (mode === "eye" ? "eye" : mode === "manual" ? "camera" : "lifted");
export const SKY_LIFT_SAYS = "The sky behind is lifted, a composite: Human eye shows it at its real brightness.";
/** Said until the sky behind is all in: a first visit's comes in behind the worlds, and is kept for every place seen after. */
export const SKY_FILLS_SAYS = "The sky behind is still filling in: its stars first, then the Milky Way.";
export const EXPOSURE_WORDS: Record<ViewExposure, string> = { long: "Long exposure", eye: "Eye" };
/** The exposure amount in True (design 3.7): stops either side of what the exposure gives, each doubling or halving the light. */
/** Compensation steps (camera.ts COMP_STEPS: thirds of a stop from −6 to +6). */
export const EV_STOPS: readonly number[] = COMP_STEPS;
const onStep = (steps: readonly number[], v: unknown): number | undefined => (typeof v === "number" ? steps.find((x) => Math.abs(x - v) < 1e-3 * Math.max(1e-3, Math.abs(x))) : undefined);
export const evWords = (ev: number): string => (ev === 0 ? "As exposed" : compWords(ev));
/** Raised relief (design 3.0; world pictures design WP4): how many times slopes are steepened for shading only; heights
 * never change. 1 is true slopes, the default everywhere. */
export const RELIEF_TIMES: readonly number[] = [1, 2, 5, 10];
export const reliefWords = (x: number): string => (x <= 1 ? "True slopes" : `Raised \u00d7${x}`);

/** Band (the instrument): what light, or field, the view is seen in. Visible by default. Mag replaces the picture with
 * the magnetic field (magnetic fields design, 22 Nov 2026). */
export const VIEW_BANDS = ["visible", "infrared", "ultraviolet", "xray", "radio", "mag"] as const;
export type ViewBand = (typeof VIEW_BANDS)[number];
/** Composite (design 6A, XO17): the last entry of the band switch on every view, several bands in one picture. */
export const COMPOSITE = "composite" as const;
/** What the band switch can be set to: one band, or Composite (a lens whose layers span several bands). */
export type BandPick = ViewBand | typeof COMPOSITE;
export const BAND_PICKS: readonly BandPick[] = [...VIEW_BANDS, COMPOSITE];
export const COMPOSITE_WORD = "Composite";
export const WHY_COMPOSITE_NEEDS_TWO = "Composite needs two bands drawn here";
export const WHY_COMPOSITE_NEXT = "Composite is coming to this view: it draws one band at a time for now";
// The band switch's words come from the master sheet's Bands table (RK10): its view rows, by `view_id`. The ids stay
// typed here so a missing row is a failed check (view-controls.test), never a blank button.
const sheetView = (b: ViewBand) => SHEET_BANDS.find((x) => x.kind === "view" && x.view_id === b);
export const VIEW_BAND_WORDS: Record<ViewBand, string> = Object.fromEntries(VIEW_BANDS.map((b) => [b, sheetView(b)?.name ?? b])) as Record<ViewBand, string>;
/** The band's name, with its plain words where they say more: "Infrared (heat light)", "Mag (magnetic field)", "X-ray". */
function bandSaid(b: ViewBand): string {
  const name = VIEW_BAND_WORDS[b];
  const plain = VIEW_BAND_PLAIN[b];
  const first = plain.split(" ")[0]!.toLowerCase();
  return first === name.toLowerCase() || first === `${name.toLowerCase()}s` ? name : `${name} (${plain})`;
}
/** A band in plain words, for sentences ("heat light", "magnetic field"). */
export const VIEW_BAND_PLAIN: Record<ViewBand, string> = Object.fromEntries(VIEW_BANDS.map((b) => [b, sheetView(b)?.plain ?? b])) as Record<ViewBand, string>;

export const VIEW_STYLE_WORDS: Record<ViewStyle, string> = { chart: "Chart", "3d": "3D", true: "True", wireframe: "Wireframe" };
export const SEEN_WORDS: Record<SeenFrom, string> = { above: "Above", tilted: "Tilted", edge: "Edge-on", free: "Free" };
/** How Free is worked, said the same way everywhere. */
export const FREE_HINT = "Free view: drag to turn and tilt, Shift-drag or two fingers to slide, wheel or pinch to zoom.";

/** `true`: the view draws it. A string: it does not, and this is why (shown as the option's title). */
export type Can = true | string;

export interface ViewControlsSpec {
  /** What the view draws in each style. A style left out is "not drawn this way yet". */
  styles: Partial<Record<ViewStyle, Can>>;
  /** Chart is drawn flat, seen from above (the system's log chart, a slice). Turning it switches to 3D when it can. */
  flat?: boolean;
  /**
   * Chart is laid in space here (one render engine design 18.10, Alex 19 Dec 2026: "a 3D chart and a 2D chart are the
   * same thing... maybe a lock switch to lock a single perspective, like overview"): Seen from Above is the flat page
   * (the locked overview), and Tilted, Edge-on and Free are the old 3D, drawn by the same view. Pressing Chart
   * again goes between the two (`chartFaces`); a choice kept as 3D (`style: "3d"`) is Chart seen from where it was seen, and turning Chart keeps it so.
   */
  chartTurns?: boolean;
  /** Which ways it can be seen from, in its turnable styles. Left out: all four. */
  seen?: Partial<Record<SeenFrom, Can>>;
  /** Which scales it draws. Left out: Readable only, Real "not drawn to scale here yet". */
  scale?: Partial<Record<ViewScale, Can>>;
  /** Which bands it is seen in. Left out: Visible only, the others "not seen in this band here yet". */
  bands?: Partial<Record<ViewBand, Can>>;
  /** In which styles it lays several bands into one picture (Composite, XO17). Left out: Composite is listed quiet
   * with the reason, and the view shows one band. */
  composite?: Partial<Record<ViewStyle, Can>>;
  /** Whether it has a HUD to turn off and on (one render engine design 19): one layer over every style it draws, never
   * said per style. Left out: it has none (the option is listed quiet with the reason, and the view shows its labels). */
  hud?: Can;
  /** The elements of the one HUD list (hud.ts `HUD_ITEMS`) it draws one by one, each turned off by its own tick. The
   * chip lists every element of the level; one not drawn here one by one is quiet with the reason. */
  hudDraws?: readonly string[];
  /** Why an element of the level is not drawn over this view, where that is not "drawn as one piece" (the default
   * reason, hud.ts `WHY_HUD_NOT_YET`): there is nothing of it here yet. */
  hudWhy?: Readonly<Record<string, string>>;
  /** What the view opens on each time it is opened, whatever the viewer last chose elsewhere (the size comparison
   * opens at Real, the point of the tool). The viewer can change it there; their own choice comes back when they leave. */
  opens?: { scale?: ViewScale };
  /** Whether True here can draw the sky's stars at a long exposure (VP2). Left out: it cannot. */
  long?: Can;
  /** Whether True here can turn the sky behind (background stars, galaxy glow) off (Alex, 4 Dec 2026). Left out: the
   * Sky switch is listed quiet with the reason, so it never promises what the picture does not do. */
  sky?: Can;
  /** How finely it draws each band it draws, in its turnable styles (one lens design 3.6, LN2): marks, whole body,
   * mapped or full. Every band a view says it draws names its step (view-steps.test). A flat chart draws marks. */
  steps?: Partial<Record<ViewBand, LensStep>>;
  /** Whether True here shades worlds by the lens's relief (raised relief, design 3.0). Left out: it draws true slopes
   * only and offers no Relief control, so the control never promises what the picture does not do. */
  relief?: boolean;
  /** Whether True here draws the camera's contrast wheel and filters (camera-filters.ts). Left out: they are not
   * offered, so the control never promises what the picture does not do. */
  grade?: boolean;
  /** The lens True opens on here in visible light, where that is not the eye: a galaxy is only ever seen through a
   * telescope (Alex, 22 Dec 2026: "this is what people expect to see"). The eye is one press away, and a viewer who
   * presses it keeps it at every such level (`ViewChoice.plain`). Left out: the eye. */
  lens?: string;
  /** Whether True here can lay two exposures into one picture (camera mode "multi"): the bright thing
   * at the ordinary exposure, the faint things round it far longer. Left out: the camera does not offer it. */
  multi?: boolean;
  /** Whether its Wireframe draws the four looks (WF1, wire-look.ts). Left out: it does wherever it draws Wireframe. A
   * string: it draws Lines only, and why; the button neither cycles nor names a look there. */
  wireLooks?: Can;
  /** Whether how many cells its Wireframe draws can be chosen (the ground's grid, wire-look.ts WIRE_DETAILS). */
  wireDetail?: boolean;
}

/** One element of the HUD: a tick box under the HUD chip. `can` is true, or why it is not drawn here yet. */
export interface HudElement {
  id: string;
  label: string;
  /** What it shows, as the tick's title. */
  says: string;
  can?: Can;
  /** Starts unticked (the Why? lines): ticked only when the viewer ticks it. */
  startsOff?: boolean;
}

/** The viewer's choice, kept on the device. */
export interface ViewChoice {
  style: ViewStyle;
  seen: SeenFrom;
  /** Readable when left out (choices kept before the Scale switch). */
  scale?: ViewScale;
  /** HUD on or off. Left out: on in every style, so things are labelled (Alex, 22 Dec 2026); once chosen it holds in
   * every style. A picture made from a view (a postcard's front) is without it unless it was chosen (`frontView`). */
  hud?: boolean;
  /** The HUD elements unticked (hud.ts `HUD_ITEMS` ids). Left out: every element ticked. Kept while the HUD
   * is off, so turning it on brings back the same set. */
  hudOff?: string[];
  /** The HUD elements that start unticked and that the viewer has ticked. */
  hudOn?: string[];
  /** Sky on or off: the background stars and galaxy glow behind True. Left out: on. */
  sky?: boolean;
  /** With the Sky off, the plain colour behind True ("#rrggbb", `behindColour`). Left out: black. */
  behind?: string;
  /** The lens (LN1): how the picture is seen, an id from the one list (view-lens.ts) or the id of the carried `blend`.
   * Left out: the chart's own colours, which 3D and True show as the eye sees. */
  lens?: string;
  /** At a level that opens on a lens of its own (`ViewControlsSpec.lens`), show the eye instead: the viewer pressed it
   * there. Left out: the level's own lens. */
  plain?: boolean;
  /** The lens last used under each entry of the band switch, so a press on a band comes back to it. */
  lenses?: Partial<Record<BandPick, string>>;
  /** Kept before LN1 (the Band switch): read, never written. A choice with a lens ignores it. */
  band?: BandPick;
  /** The blend in use when it is someone's own (made in the Sensors maker, CB3), carried whole so a postcard or kept
   * choice reopens in it anywhere, on any device, even where that blend is not on the list. Left out for a lens that
   * ships or comes in a pack (its id is enough). */
  blend?: ViewLens;
  /** Counts the times a fixed "Seen from" was picked (re-picking the one shown counts too): each pick puts the camera
   * back at that framing, undoing free look, zoom and slide (Alex, 24 Nov). A view watches the number, not its value. */
  framed?: number;
  /** The magnetic field drawn round each world, in any style (Mag): a diagram, not a light, so not a lens. Left out:
   * on when the lens kept is Mag (choices from before 1 Dec 2026), else off. */
  field?: boolean;
  /** True only: the camera's compensation in auto, stops (EV_STOPS, thirds from −6 to +6); 0 when left out. */
  ev?: number;
  /** True only: the camera's setting (camera.ts); Auto when left out (Alex, 9 Dec 2026: auto is built in, views open
   * in it). */
  camera?: "eye" | "manual" | "multi";
  /** Mode "multi": the exposures switched off (camera-bar.ts ExposureRow ids). Left out: every one is shown, so a viewer
   * knows they are there. */
  hidden?: string[];
  /** True only: Manual's shutter time, seconds (camera.ts SHUTTER_STEPS). */
  shutter_s?: number;
  /** True only: raised relief, times slopes are steepened for shading (RELIEF_TIMES); true slopes when left out. */
  relief?: number;
  /** True only: the contrast wheel's stop (camera-filters.ts CONTRAST_STEPS); left out, Natural. */
  contrast?: number;
  /** True only: the camera's filter, an id of CAMERA_FILTERS, and its strength (FILTER_AMOUNTS; whole when left out). */
  filter?: string;
  filterAmount?: number;
  /** Wireframe's look (WF1, wire-look.ts): Lines when left out. One device preference, laid over every recalled view
   * like the lens, so every Wireframe everywhere draws the same look. */
  wire?: WireLook;
  /** How many cells Wireframe draws, a step of WIRE_DETAILS. One device preference, as the look is. */
  wireDetail?: number;
  /** A postcard's only: the day's weather that was on the globe when it was taken, by its date (days, and seconds where
   * the campaign has a date), so its front is drawn with it again. A live view's weather is its own switch. */
  weather?: ShownWeather;
}

/** The date a world's weather was shown for: the campaign's day, and its seconds where the campaign has a date. */
export interface ShownWeather {
  day: number;
  at_s?: number;
}

function readShownWeather(v: unknown): ShownWeather | undefined {
  const w = v as Partial<ShownWeather> | null | undefined;
  if (typeof w !== "object" || w === null || typeof w.day !== "number" || !Number.isFinite(w.day)) return undefined;
  return { day: w.day, ...(typeof w.at_s === "number" && Number.isFinite(w.at_s) ? { at_s: w.at_s } : {}) };
}
export const DEFAULT_VIEW: ViewChoice = { style: "chart", seen: "tilted", scale: "readable" };

export interface ViewOption<T extends string> {
  value: T;
  label: string;
  unavailable?: string;
}

const NOT_YET = (s: ViewStyle) => `${VIEW_STYLE_WORDS[s]} is not drawn here yet`;
const can = (c: Can | undefined): c is true => c === true;

/** The style a view shows for a choice: the chosen one when it can, else Chart, else its first. */
export function shownStyle(spec: ViewControlsSpec, choice: ViewChoice): ViewStyle {
  if (can(spec.styles[choice.style])) return choice.style;
  if (can(spec.styles.chart)) return "chart";
  return VIEW_STYLES.find((s) => can(spec.styles[s])) ?? "chart";
}

/** What the control lists for this view and choice, and what is shown. Every option is always listed. */
/** What the band switch may offer this viewer: the bands their seat's sensors carry, and how many layers a
 * Composite may hold on this device (a phone: PHONE_LAYERS). Left out: every band the view draws, no limit. */
export interface BandLimits {
  seat?: readonly ViewBand[];
  maxLayers?: number;
}
export const WHY_NOT_SENSED = "Your sensors do not see this band";

/** What a view shows: every choice settled, the band as one band (for Composite, the bottom layer that a view
 * not yet drawing layers shows), plus the layers to draw (one for a single band). */
export type ShownView = Required<Omit<ViewChoice, "band" | "blend" | "lens" | "plain" | "lenses" | "field" | "ev" | "relief" | "contrast" | "filter" | "filterAmount" | "hudOff" | "hudOn" | "behind" | "wire" | "wireDetail" | "camera" | "hidden" | "shutter_s" | "weather">> & { ev: number; relief: number; /** The camera's contrast and filter for the picture; null for the picture as the light is. */ grade: Grade | null } & { band: ViewBand } & { wire: WireLook; wireDetail?: number } & { camera: CameraSetting } & { exposure: ViewExposure; skyLight: SkyLight } & { /** The plain colour behind with the Sky off; null for the sky or black. */ behind: string | null };

/** The lens a choice names: its own, else the one its old band meant, else the chart's own colours. */
export function chosenLens(choice: ViewChoice | undefined): ViewLens {
  const id = choice?.lens ?? lensFromOld(choice?.band);
  return viewLensById(id, choice?.blend) ?? viewLensById(DEFAULT_LENS)!;
}
/** The band switch entry a choice is on: its lens's band, or Composite. */
export function choiceBand(choice: ViewChoice | undefined): BandPick {
  return lensBand(chosenLens(choice));
}

/** The one band a choice comes down to where only one can be used (a view not yet drawing layers): the lens's band,
 * or for a composite its Visible layer, else its bottom layer. */
export function baseBand(choice: ViewChoice | undefined): ViewBand {
  const v = lensViewBands(chosenLens(choice));
  return v.includes("visible") ? "visible" : (v[0] ?? "visible");
}

/** Whether a view can draw a lens in a style: the chart's own colours only on a chart; every band it names drawn. */
function lensDrawn(l: ViewLens, style: ViewStyle, drawable: readonly ViewBand[], compositeWhy: string | undefined): boolean {
  if (l.mode === "symbols") return style === "chart";
  const v = lensViewBands(l);
  if (v.length > 1) return !compositeWhy && v.filter((b) => drawable.includes(b)).length > 0;
  return drawable.includes(v[0]!);
}

export function viewOptions(spec: ViewControlsSpec, choice: ViewChoice, limits: BandLimits = {}): { styles: (ViewOption<ViewStyle> & { hint?: string })[]; /** The entry of `styles` that is lit: Chart, flat or turned, is one. */ styleEntry: ViewStyle; /** Whether pressing Chart again turns it, or lays it flat. */ chartCycles: boolean; /** Which face of Chart is shown; null in the other styles. */ chartFace: "flat" | "turned" | null; seen: ViewOption<SeenFrom>[]; scales: ViewOption<ViewScale>[]; huds: ViewOption<"off" | "on">[]; skies: ViewOption<"off" | "on">[]; bands: ViewOption<BandPick>[]; shown: ShownView; layers: CompositeLayer[]; composite: boolean; drawable: ViewBand[]; maxLayers: number | undefined; turnable: boolean; lens: ViewLens; chosen: ViewLens; lensOk: (l: ViewLens) => boolean; step: LensStep | undefined; line: string; lensOn: boolean; fields: ViewOption<"off" | "on">[]; fieldOn: boolean; reliefs: ViewOption<string>[]; reliefOn: boolean; /** Whether the contrast wheel and filters are offered here. */ gradeOn: boolean; /** The wheel's stop, and the filter in use. */ contrast: number; filter: CameraFilter | undefined; filterAmount: number; /** What an enhanced picture is said to be (the bar, a postcard); null for Natural. */ enhanced: string | null } {
  const style = shownStyle(spec, choice);
  // Chart laid in space (18.10): kept as "3d" and seen from anywhere but above, it is the turned chart, not the page.
  const chartTurned = chartIsTurned(spec, choice);
  const flat = !!spec.flat && style === "chart" && !chartTurned;
  const turnTo = flat && (can(spec.styles["3d"]) || !!spec.chartTurns);
  const looksDrawn = spec.wireLooks === undefined || spec.wireLooks === true;
  const wire = looksDrawn ? readWireLook(choice.wire) : DEFAULT_WIRE_LOOK;
  // Chart is one entry, flat or turned (Alex, 1 Jan 2027): it says which once shown, and each press on it goes to the other.
  const faces = chartFaces(spec);
  const chartFace = style === "3d" || chartTurned ? "turned" : style === "chart" ? (faces.flat ? "flat" : "turned") : null;
  const styles = VIEW_STYLES.filter((s) => s !== "3d").map((s) => {
    const c = s === "chart" && faces.turned ? true : spec.styles[s];
    if (s === "chart" && can(c)) {
      const on = chartFace;
      return { value: s, label: on ? CHART_FACE_WORDS[on] : VIEW_STYLE_WORDS.chart, ...(faces.flat && faces.turned ? { hint: on ? CHART_FACE_SAYS[on] : CHART_OPENS_FLAT } : { hint: faces.turned ? "No flat chart here yet: drag to turn this one." : `No Chart 3D here: ${typeof spec.styles["3d"] === "string" ? spec.styles["3d"] : "it is drawn flat"}` }) };
    }
    // Wireframe says which look it is in once shown, and each press on it moves to the next (WF1).
    const label = s === "wireframe" && looksDrawn ? wireframeLabel(style === "wireframe", wire) : VIEW_STYLE_WORDS[s];
    return { value: s, label, ...(can(c) ? (s === "wireframe" ? { hint: looksDrawn ? WIRE_LOOK_SAYS[wire] : String(spec.wireLooks) } : {}) : { unavailable: c ?? NOT_YET(s) }) };
  });
  const seen = SEEN_FROM.map((s) => {
    const c = spec.seen ? spec.seen[s] : true;
    let why: string | undefined = c === true ? undefined : (c ?? `Not seen ${SEEN_WORDS[s].toLowerCase()} here yet`);
    if (!why && flat && s !== "above" && !turnTo) why = `This ${VIEW_STYLE_WORDS[style].toLowerCase()} is flat, seen from above`;
    return { value: s, label: SEEN_WORDS[s], ...(why ? { unavailable: why } : {}) };
  });
  const ok = (s: SeenFrom) => !seen.find((o) => o.value === s)!.unavailable;
  const shownSeen: SeenFrom = flat ? "above" : ok(choice.seen) ? choice.seen : (SEEN_FROM.find(ok) ?? "above");
  const scales = scaleOptions(spec);
  const want = choice.scale ?? "readable";
  // A flat chart that turns into 3D shows Real there (pickScale); one that cannot turn (a slice) draws Real itself
  // when it says it can.
  const shownScale: ViewScale = !(flat && can(spec.styles["3d"])) && scales.find((o) => o.value === want && !o.unavailable) ? want : "readable";
  // One HUD over every style (design 19): a view says once whether it has one.
  const hudWhy = spec.hud === true ? undefined : (spec.hud ?? "This view always shows its labels");
  const huds: ViewOption<"off" | "on">[] = (["off", "on"] as const).map((v) => ({ value: v, label: HUD_WORDS[v], ...(hudWhy ? { unavailable: hudWhy } : {}) }));
  const shownHud = hudWhy ? true : (choice.hud ?? true);
  const single: ViewOption<ViewBand>[] = VIEW_BANDS.map((b) => {
    const c = spec.bands ? spec.bands[b] : b === "visible" ? true : undefined;
    const drawn = c === true ? undefined : (c ?? `${bandSaid(b)} is not drawn here yet`);
    // Visible is never taken away: it is what a seat with no instruments sees.
    const why = drawn ?? (limits.seat && b !== "visible" && !limits.seat.includes(b) ? WHY_NOT_SENSED : undefined);
    return { value: b, label: VIEW_BAND_WORDS[b], ...(why ? { unavailable: why } : {}) };
  });
  const drawable = single.filter((o) => !o.unavailable).map((o) => o.value);
  const lays = spec.composite?.[style];
  const compositeWhy = drawable.length < 2 ? WHY_COMPOSITE_NEEDS_TWO : lays === true ? undefined : (lays ?? WHY_COMPOSITE_NEXT);
  // The Lens is True's alone (Alex, 1 Dec 2026; design 3.0): Chart, 3D and Wireframe are illustrative and keep their
  // own look. Mag is the field drawn round each world, a diagram in any style, so it is a switch of its own, not a lens.
  const lensOn = style === "true";
  const fieldWhy = single.find((o) => o.value === "mag")!.unavailable;
  const fields: ViewOption<"off" | "on">[] = (["off", "on"] as const).map((v) => ({ value: v, label: HUD_WORDS[v], ...(v === "on" && fieldWhy ? { unavailable: fieldWhy } : {}) }));
  const fieldOn = !fieldWhy && (choice.field ?? chosenLens(choice).id === MAG_LENS);
  const bands: ViewOption<BandPick>[] = [...single.filter((o) => o.value !== "mag"), { value: COMPOSITE, label: COMPOSITE_WORD, ...(compositeWhy ? { unavailable: compositeWhy } : {}) }];
  // The lens (LN1): the chosen one where this view can draw it in this style, else Visible's first that it can (the
  // chart's own colours on a chart, the eye elsewhere). Never another band under the chosen one's name.
  const chosen = chosenLens(choice);
  const lensOk = (l: ViewLens) => lensOn && l.id !== MAG_LENS && (!LEVEL_LENSES.includes(l.id) || spec.lens === l.id) && lensDrawn(l, style, drawable, compositeWhy);
  // The level's own lens (a telescope's, for a galaxy) in place of the eye, until the viewer asks for the eye there.
  const own = !choice.plain && (chosen.id === SYMBOLS_LENS || chosen.id === EYE_LENS) ? viewLensById(spec.lens) : undefined;
  const plain = viewLensById(style === "chart" ? SYMBOLS_LENS : EYE_LENS)!;
  // Human eye sees visible light as a person does, whatever sensor was chosen (camera bar, Desk A: the eye holds the
  // sensor at Visible); the chosen one is kept for when the camera leaves the eye.
  const asEye = lensOn && choice.camera === "eye";
  const lens = fieldOn ? viewLensById(MAG_LENS)! : !lensOn ? plain : asEye ? viewLensById(EYE_LENS)! : own && lensOk(own) ? own : lensOk(chosen) ? chosen : (lensesInBand("visible").find(lensOk) ?? plain);
  let layers: CompositeLayer[] = [];
  let composite = false;
  if (lensBand(lens) === COMPOSITE) {
    const max = limits.maxLayers ?? deviceMaxLayers();
    layers = fitMix({ layers: lensLayers(lens) }, { can: drawable, ...(max !== undefined ? { max } : {}) }).layers;
    composite = layers.length > 0;
  }
  const shownBand: ViewBand = composite ? (layers.find((l) => l.band === "visible") ?? layers[0]!).band : layers.length === 1 ? layers[0]!.band : lensViewBands(lens)[0]!;
  if (!composite) layers = lensLayers(lens).length === 1 ? lensLayers(lens) : [{ band: shownBand, colour: shownBand === "visible" ? "natural" : lensLayers(lens).find((l) => l.band === shownBand)!.colour }];
  // How finely the shown band is drawn here, and the one line under the picture that says so (LN2): the lens's name,
  // its honesty and the step. A composite says the step of each layer that is not drawn fully.
  const stepOf = (b: ViewBand): LensStep | undefined => (flat ? "marks" : spec.steps?.[b]);
  const step = stepOf(shownBand);
  // The contrast wheel and filters are a camera's, on visible light: Human eye shows what an eye sees, and where colours
  // are a key (false-colour infrared, matter) changing them would change what they say.
  const gradeOn = lensOn && !fieldOn && spec.grade === true && !asEye && lens.mode !== "mass" && lensViewBands(lens).every((b) => b === "visible");
  const contrast = gradeOn ? (onStep(CONTRAST_STEPS, choice.contrast) ?? 0) : 0;
  const filter = gradeOn ? CAMERA_FILTERS.find((f) => f.id === choice.filter) : undefined;
  const filterAmount = onStep(FILTER_AMOUNTS, choice.filterAmount) ?? 1;
  const grade = gradeFor(contrast, filter, filterAmount);
  const enhanced = gradeNote(contrast, filter, filterAmount);
  const honest = enhanced && lensHonesty(lens) === "actual" ? "actual-enhanced" : lensHonesty(lens);
  const stepped = composite ? [...new Set(layers.map((l) => stepOf(l.band)).filter((s): s is LensStep => !!s && s !== "full"))] : step && step !== "full" ? [step] : [];
  const line = !lensOn || fieldOn || lens.mode === "symbols" ? "" : [lens.name, honest ? HONESTY_WORDS[honest] : null, ...stepped.map((s) => STEP_WORDS[s])].filter(Boolean).join(" · ");
  // Faint light at its true brightness: the lift folded into the camera (ViewExposure).
  const shownExposure: ViewExposure = "eye";
  // The Sky switch is offered where True draws the sky behind and can leave it out (`spec.sky`); elsewhere it is
  // listed quiet. Off only by choice: where it is not offered it reads on, so nothing is hidden by a switch not shown.
  const skyWhy = style !== "true" ? WHY_NO_SKY : spec.sky === true ? undefined : (spec.sky ?? WHY_NO_SKY);
  const skies: ViewOption<"off" | "on">[] = (["off", "on"] as const).map((v) => ({ value: v, label: SKY_WORDS[v], ...(skyWhy ? { unavailable: skyWhy } : {}) }));
  const shownSky = skyWhy ? true : choice.sky !== false;
  // The amount and the relief are True's, with the lens (design 3.0, 3.7). Relief shows only where the view shades by it.
  const ev = lensOn ? (onStep(EV_STOPS, choice.ev) ?? 0) : 0;
  const manual = lensOn && choice.camera === "manual" && onStep(SHUTTER_STEPS, choice.shutter_s) !== undefined;
  // Two exposures in one picture, where the view draws it: in visible light, the band its meter reads.
  const multi = lensOn && choice.camera === "multi" && spec.multi === true && !composite && shownBand === "visible";
  const camera: CameraSetting = { mode: manual ? "manual" : lensOn && choice.camera === "eye" ? "eye" : multi ? "multi" : "auto", comp_ev: ev, shutter_s: manual ? onStep(SHUTTER_STEPS, choice.shutter_s)! : 1 / 125 };
  const reliefOn = lensOn && spec.relief === true;
  const relief = reliefOn && typeof choice.relief === "number" && RELIEF_TIMES.includes(choice.relief) ? choice.relief : 1;
  const reliefs: ViewOption<string>[] = RELIEF_TIMES.map((x) => ({ value: String(x), label: x === 1 ? "True" : `\u00d7${x}` }));
  const extras = [camera.mode === "manual" ? `Manual ${shutterWords(camera.shutter_s)}` : camera.mode === "eye" || camera.mode === "multi" ? CAMERA_MODE_WORDS[camera.mode] : ev !== 0 ? evWords(ev) : null, relief > 1 ? `${reliefWords(relief)}, shading only` : null, enhanced].filter(Boolean);
  const lineAll = [line, ...(line ? extras : [])].filter(Boolean).join(" \u00b7 ");
  return { styles, styleEntry: style === "3d" ? "chart" : style, chartCycles: faces.flat && faces.turned, chartFace, seen, scales, huds, skies, bands, shown: { style, seen: shownSeen, scale: shownScale, hud: shownHud, sky: shownSky, behind: shownSky ? null : behindColour(choice.behind), band: shownBand, framed: choice.framed ?? 0, exposure: shownExposure, skyLight: skyLightOf(camera.mode), ev, relief, grade, wire, ...(spec.wireDetail ? { wireDetail: readWireDetail(choice.wireDetail) } : {}), camera }, layers, composite, drawable, maxLayers: limits.maxLayers ?? deviceMaxLayers(), turnable: !flat || turnTo, lens, chosen, lensOk, step, line: lineAll, lensOn, fields, fieldOn, reliefs, reliefOn, gradeOn, contrast, filter, filterAmount, enhanced };
}

const NOT_TO_SCALE = "Not drawn to scale here yet";
function scaleOptions(spec: ViewControlsSpec): ViewOption<ViewScale>[] {
  return SCALES.map((s) => {
    const c = spec.scale ? spec.scale[s] : s === "readable" ? true : NOT_TO_SCALE;
    return { value: s, label: SCALE_WORDS[s], ...(c === true ? {} : { unavailable: c ?? NOT_TO_SCALE }) };
  });
}

/** Choosing a scale keeps the style, except that Real on a flat chart turns it into 3D (a flat log chart has no real scale). */
export function pickScale(spec: ViewControlsSpec, choice: ViewChoice, scale: ViewScale): ViewChoice {
  const style = shownStyle(spec, choice);
  if (scale === "real" && spec.flat && style === "chart" && can(spec.styles["3d"])) return { ...choice, style: "3d", seen: choice.seen === "above" ? "tilted" : choice.seen, scale };
  return { ...choice, scale };
}

/**
 * Whether Chart is shown turned where it is laid in space (`chartTurns`, 18.10): kept as "3d" and seen from anywhere
 * but above. Chart seen from Above is the flat page.
 */
export function chartIsTurned(spec: ViewControlsSpec, choice: ViewChoice): boolean {
  return !!spec.chartTurns && choice.style === "3d" && choice.seen !== "above" && shownStyle(spec, choice) === "chart";
}

/** Choosing a way to see it from: on a flat chart, anything but Above turns it into 3D (when the view has 3D). */
export function pickSeen(spec: ViewControlsSpec, choice: ViewChoice, seen: SeenFrom): ViewChoice {
  const style = shownStyle(spec, choice);
  const framed = (choice.framed ?? 0) + (seen === "free" ? 0 : 1);
  // Chart laid in space (18.10): Above locks it to the flat page; any other way turns the same chart.
  if (spec.chartTurns && style === "chart") return seen === "above" ? { ...choice, style: "chart", framed } : { ...choice, style: "3d", seen, framed };
  const flat = !!spec.flat && style === "chart";
  if (flat && seen !== "above" && can(spec.styles["3d"])) return { style: "3d", seen, framed };
  if (flat && seen === "above") return { ...choice, framed };
  return { ...choice, style, seen, framed };
}

/**
 * A press on an entry of the band switch (the Lens control, LN1). Another band: the lens last used there, else its
 * first this view draws. The lit band again: its next lens this view draws, round to the first, as Wireframe's looks
 * cycle. Composite with no mix yet starts on its first preset.
 */
export function pickLens(spec: ViewControlsSpec, choice: ViewChoice, band: BandPick, limits: BandLimits = {}): ViewChoice {
  const o = viewOptions(spec, choice, limits);
  const shownBand = lensBand(o.lens);
  const current = band === shownBand ? o.lens.id : undefined;
  const id = nextLens(band, current, o.lensOk, { ...(choice.lenses ? { last: choice.lenses } : {}), ...(choice.blend ? { carried: choice.blend } : {}) });
  if (!id) return choice;
  // Coming back to Visible from another band is not asking for the eye: a level with a lens of its own shows that.
  return withLens(choice, id, undefined, band === shownBand ? spec : undefined);
}
/** A choice with this lens, remembered as the last used in its band. The old band is dropped (the lens says it). */
/** The Field switch: the magnetic field drawn round each world, on or off, in any style that draws it. */
export function withField(choice: ViewChoice, on: boolean): ViewChoice {
  return { ...choice, field: on };
}

/**
 * A choice with this lens, remembered as the last used in its band. The old band is dropped (the lens says it). A blend
 * of the viewer's own (or one carried from a card) goes with the choice whole (`blend`); any other lens drops it.
 * `carried` names a blend not on the list (the Sensors maker's draft, a card's). `spec`, the view it was picked in: at a
 * level with a lens of its own, picking the eye there is kept as asking for the eye (`plain`), and picking that lens
 * takes it back; the lens itself is the level's, so elsewhere the choice stays the eye.
 */
export function withLens(choice: ViewChoice, id: string, carried?: ViewLens, spec?: ViewControlsSpec): ViewChoice {
  if (spec?.lens && (id === spec.lens || id === EYE_LENS)) {
    const { plain: _p, ...c } = withLens(choice, EYE_LENS);
    return id === EYE_LENS ? { ...c, plain: true } : c;
  }
  const { band: _old, blend: _was, ...rest } = choice;
  const from = carried ?? choice.blend;
  const l = viewLensById(id, from);
  if (!l) return choice;
  return { ...rest, lens: id, lenses: { ...choice.lenses, [lensBand(l)]: id }, ...(ownBlend(l) || l === from ? { blend: keptBlend(l) } : {}) };
}
/** Whether a lens is someone's own blend (made in the Sensors maker, or carried from their card), so it travels whole. */
export const ownBlend = (l: ViewLens): boolean => l.origin === "mine" || l.origin === "card";
/** A blend as a choice carries it: the record without where it came from, which the reader decides. */
export function keptBlend(l: ViewLens): ViewLens {
  const { origin: _o, ...rest } = l;
  return { ...rest, layers: l.layers.map((x) => ({ ...x, source: { ...x.source } })) };
}
/** A carried blend read back: sound, a blend (composite), as a card's; else undefined. */
export function readBlend(v: unknown): ViewLens | undefined {
  if (checkViewLens(v).length || (v as ViewLens).mode !== "composite") return undefined;
  return { ...keptBlend(v as ViewLens), origin: "card" };
}
/**
 * Chart's two faces (Alex, 1 Jan 2027: "Press the chart 2D, click it to chart 3D, and effectively you'll be able to
 * start swiveling it"). Which of them a view draws, from what it declares: the flat page (`flat`, or a Chart beside a
 * 3D), and the same chart turned in space (`chartTurns`, or a 3D). One rule for every level, so no view has a switch
 * of its own; a level with only one of them keeps it, and the button says which (Alex: "we just cope with that like we
 * usually do").
 */
export function chartFaces(spec: ViewControlsSpec): { flat: boolean; turned: boolean } {
  const chart = can(spec.styles.chart);
  return { flat: chart && (!!spec.flat || !spec.chartTurns), turned: can(spec.styles["3d"]) || (chart && !!spec.chartTurns) };
}
export const CHART_FACE_WORDS = { flat: "Chart 2D", turned: "Chart 3D" } as const;
const CHART_FACE_SAYS = { flat: "Flat, seen from straight above. Press Chart again to turn it in 3D.", turned: "Drag to turn and tilt it. Press Chart again to lay it flat." } as const;
const CHART_OPENS_FLAT = "The chart, flat. Press it again to turn it in 3D.";

/** Choosing a style keeps the way it is seen from. Chart pressed while it is shown turns it, or lays it flat. Wireframe pressed while it is shown (`shown`, the style the view
 * draws now) moves to its next look, round to the first (WF1). */
export function pickStyle(choice: ViewChoice, style: ViewStyle, shown?: ViewStyle, spec?: ViewControlsSpec): ViewChoice {
  const looks = !spec || spec.wireLooks === undefined || spec.wireLooks === true;
  if (style === "wireframe" && shown === "wireframe" && looks) return { ...choice, style, wire: nextWireLook(choice.wire) };
  if (style === "chart" && spec && (shown === "chart" || shown === "3d")) {
    const faces = chartFaces(spec);
    if (!faces.flat || !faces.turned) return choice;
    const framed = (choice.framed ?? 0) + 1;
    // Turned, it opens tilted unless it was last seen edge-on; a drag from there is Free.
    return shown === "3d" || chartIsTurned(spec, choice) ? { ...choice, style: "chart", framed } : { ...choice, style: "3d", seen: choice.seen === "edge" ? "edge" : "tilted", framed };
  }
  return { ...choice, style };
}
/** A screen's own press that shows its flat chart ("Show the map"), or turns it when that is what shows. */
export function pickChart(choice: ViewChoice, spec: ViewControlsSpec): ViewChoice {
  return viewOptions(spec, choice).chartFace === "flat" ? pickStyle(choice, "chart", "chart", spec) : { ...choice, style: "chart" };
}
/** A recalled view choice with the device's Wireframe look and detail laid over it (one look everywhere, like the lens). */
export function withDeviceWire(c: ViewChoice, kept: string | null | undefined, detail?: string | null): ViewChoice {
  if (detail) c = { ...c, wireDetail: readWireDetail(detail) };
  if (!kept) return c;
  const l = readWireLook(kept);
  return l === DEFAULT_WIRE_LOOK && !c.wire ? c : { ...c, wire: l };
}

/**
 * What a first visit opens in, before the viewer has chosen. Alpha setting (Alex, 27 Nov 2026: "true everywhere FOR
 * NOW... during alpha - phones WILL gate later when we have all the performance profiles aligned"): True on every
 * device. To gate by device again, set TRUE_FIRST_ON to the tiers that open in True (say ["high", "mid"]); a device
 * not on the list, or not yet measured, opens on Chart.
 */
export const TRUE_FIRST_ON: readonly string[] | "every-device" = "every-device";
export function firstView(tier?: string | null): ViewChoice {
  const onTrue = TRUE_FIRST_ON === "every-device" || (!!tier && TRUE_FIRST_ON.includes(tier));
  return { ...DEFAULT_VIEW, style: onTrue ? "true" : DEFAULT_VIEW.style };
}

/**
 * A kept choice, read back (a per-viewer convenience: anything odd falls back to the default). Nothing kept gives
 * `first` (the shell passes firstView()); a kept choice that is not readable still falls back to the default.
 */
export function readViewChoice(json: string | null, first: ViewChoice = DEFAULT_VIEW): ViewChoice {
  if (json === null) return { ...first };
  try {
    const v = JSON.parse(json) as Partial<ViewChoice> | null;
    if (v === null) return { ...first };
    // A blend of someone's own comes whole (CB3), so the lens it names is known even where it is not on the list.
    const blend = readBlend(v?.blend);
    return {
      style: (VIEW_STYLES as readonly string[]).includes(String(v?.style)) ? (v!.style as ViewStyle) : DEFAULT_VIEW.style,
      seen: (SEEN_FROM as readonly string[]).includes(String(v?.seen)) ? (v!.seen as SeenFrom) : DEFAULT_VIEW.seen,
      scale: (SCALES as readonly string[]).includes(String(v?.scale)) ? (v!.scale as ViewScale) : "readable",
      ...(typeof v?.hud === "boolean" ? { hud: v.hud } : {}),
      // Kept like the rest: dropped, a postcard taken with the Sky off opened with it on from another level (US3).
      ...(v?.sky === false ? { sky: false } : {}),
      ...(behindColour(v?.behind) ? { behind: behindColour(v?.behind)! } : {}),
      ...(Array.isArray(v?.hudOff) && v.hudOff.every((x) => typeof x === "string") ? { hudOff: [...v.hudOff] } : {}),
      ...(Array.isArray(v?.hudOn) && v.hudOn.every((x) => typeof x === "string") ? { hudOn: [...v.hudOn] } : {}),
      ...(typeof v?.lens === "string" && (v.lens === blend?.id || viewLenses().some((l) => l.id === v.lens)) ? { lens: v.lens, ...(blend && v.lens === blend.id ? { blend } : {}) } : (BAND_PICKS as readonly string[]).includes(String(v?.band)) ? { band: v!.band as BandPick } : {}),
      ...(readLenses(v?.lenses, blend) ? { lenses: readLenses(v?.lenses, blend)! } : {}),
      ...(v?.plain === true ? { plain: true } : {}),
      ...(typeof v?.field === "boolean" ? { field: v.field } : {}),
      ...(onStep(EV_STOPS, v?.ev) !== undefined ? { ev: onStep(EV_STOPS, v?.ev)! } : {}),
      ...(v?.camera === "eye" || v?.camera === "multi" ? { camera: v.camera } : {}),
      ...(Array.isArray(v?.hidden) && v.hidden.length && v.hidden.every((x) => typeof x === "string") ? { hidden: [...v.hidden] } : {}),
      ...(v?.camera === "manual" && onStep(SHUTTER_STEPS, v?.shutter_s) !== undefined ? { camera: "manual" as const, shutter_s: onStep(SHUTTER_STEPS, v?.shutter_s)! } : {}),
      ...(typeof v?.relief === "number" && RELIEF_TIMES.includes(v.relief) ? { relief: v.relief } : {}),
      ...(onStep(CONTRAST_STEPS, v?.contrast) ? { contrast: onStep(CONTRAST_STEPS, v?.contrast)! } : {}),
      ...(typeof v?.filter === "string" && CAMERA_FILTERS.some((f) => f.id === v.filter) ? { filter: v.filter, ...(onStep(FILTER_AMOUNTS, v?.filterAmount) !== undefined ? { filterAmount: onStep(FILTER_AMOUNTS, v?.filterAmount)! } : {}) } : {}),
      ...((WIRE_LOOKS as readonly unknown[]).includes(v?.wire) ? { wire: v!.wire as WireLook } : {}),
      ...(typeof v?.wireDetail === "number" && v.wireDetail in WIRE_DETAILS ? { wireDetail: v.wireDetail } : {}),
      ...(readShownWeather(v?.weather) ? { weather: readShownWeather(v?.weather)! } : {}),
    };
  } catch {
    return { ...DEFAULT_VIEW };
  }
}

function readLenses(v: unknown, blend?: ViewLens): Partial<Record<BandPick, string>> | undefined {
  if (!v || typeof v !== "object") return undefined;
  const out: Partial<Record<BandPick, string>> = {};
  for (const [k, id] of Object.entries(v as Record<string, unknown>)) if ((BAND_PICKS as readonly string[]).includes(k) && typeof id === "string" && (id === blend?.id || viewLenses().some((l) => l.id === id))) out[k as BandPick] = id;
  return Object.keys(out).length ? out : undefined;
}

/** The fixed views as an elevation, for views that orbit a camera: radians above the plane. Free keeps its own. */
export const SEEN_ELEVATION: Record<Exclude<SeenFrom, "free">, number> = { above: 1.45, tilted: 0.55, edge: 0.02 };

/** Shared reasons, so the same gap reads the same everywhere. */
export const WHY_TRUE_HELD = "True is coming: the photoreal views are held for now";
export const WHY_WIREFRAME_LATER = "Wireframe is coming with the view styles";
/** A diagram drawn flat for now: Chart only, seen from above. */
export function flatChart(why3d = "3D is not drawn here yet"): ViewControlsSpec {
  return { styles: { chart: true, "3d": why3d, true: WHY_TRUE_HELD, wireframe: WHY_WIREFRAME_LATER }, flat: true };
}

/** The lens layers a diagram hides when HUD is off: the overlay of scale, survey, distances, orbit lines and names. */
export const HUD_OVERLAY_LAYERS: readonly string[] = ["grid", "unsurveyed", "distances", "orbits", "labels", "range"];
/** Whether a lens layer is drawn under this HUD choice. */
export const hudShows = (hud: boolean, layer: string): boolean => hud || !HUD_OVERLAY_LAYERS.includes(layer);

/** The lens part of a choice, kept for each level (Alex, 22 Dec 2026: "each level may have a different lens default...
 * will be good if they are remembered by level"; until then one lens followed the viewer everywhere). */
export type DeviceLens = Pick<ViewChoice, "lens" | "plain" | "lenses" | "blend">;
export function deviceLens(c: ViewChoice): DeviceLens {
  const l = chosenLens(c);
  return { lens: l.id, ...(c.plain ? { plain: true } : {}), ...(c.lenses ? { lenses: c.lenses } : {}), ...(c.blend && c.blend.id === l.id ? { blend: keptBlend(c.blend) } : {}) };
}
/**
 * The device's kept lens (`lens`), read back. A device with none yet that kept the Light control's recipe
 * (`light.gm`, `{"recipe": id}`) and a view choice with a band before LN1 gets the lens they meant: the recipe if it is
 * in that band, else the band's first lens.
 */
export function readDeviceLens(kept: string | null, oldView?: string | null, oldLight?: string | null): DeviceLens | undefined {
  const parse = (j: string | null | undefined): Record<string, unknown> | null => {
    try {
      const v = j ? JSON.parse(j) : null;
      return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };
  const k = parse(kept);
  if (k) {
    const c = readViewChoice(JSON.stringify({ ...k, style: "chart", seen: "above" }));
    return c.lens ? { lens: c.lens, ...(c.plain ? { plain: true } : {}), ...(c.lenses ? { lenses: c.lenses } : {}), ...(c.blend ? { blend: c.blend } : {}) } : undefined;
  }
  const v = parse(oldView);
  const recipe = parse(oldLight)?.recipe;
  if (!v && typeof recipe !== "string") return undefined;
  const old = readViewChoice(JSON.stringify({ ...(v ?? {}), style: "chart", seen: "above" }));
  if (old.lens) return deviceLens(old);
  const id = lensFromOld(old.band ?? (typeof recipe === "string" ? (viewLensById(recipe) ? lensBand(viewLensById(recipe)!) : undefined) : undefined), typeof recipe === "string" ? recipe : undefined);
  return { lens: id };
}
/** A recalled view choice with the device's lens laid over it (a recalled choice's own lens or old band gives way). */
/** The key a level's lens is kept under, the same on every desk. */
export const levelLensKey = (level: string): string => `lens.${level}`;
/** The key of a lens picked where there is no level (the Workshop's Sensors maker): the next level opened takes it. */
export const LENS_PICKED = "lens";
/**
 * The lens a level opens on: one just picked in the Workshop, else the one last chosen at this level, else the level's
 * own default (`ViewControlsSpec.lens`, or the eye), never what was chosen at another level. `load` is the shell's
 * `loadPref`.
 */
export function levelLens(load: (key: string) => string | null, level: string): DeviceLens {
  return readDeviceLens(load(LENS_PICKED)) ?? readDeviceLens(load(levelLensKey(level))) ?? { lens: DEFAULT_LENS };
}
export function withDeviceLens(c: ViewChoice, lens: DeviceLens | undefined): ViewChoice {
  if (!lens?.lens) return c;
  const { band: _old, blend: _was, plain: _p, ...rest } = c;
  return { ...rest, ...lens };
}
