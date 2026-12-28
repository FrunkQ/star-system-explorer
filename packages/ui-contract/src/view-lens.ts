// The one lens (one lens design, LN1; Alex 30 Nov 2026, "All suggestions look sensible"): how a picture is seen,
// which light, mapped to which colours. One record, one list, kept in the view choice so a bookmark and a postcard
// carry it. It replaces the two lists that answered one question: the Light control's band recipes (which painted only
// the flat chart's marks) and Composite's presets (which worked only in 3D and True).
//
// - A lens is layers: each a source (a light band of the master sheet's Bands table, a view band's whole span, an
//   emission line, a wavelength range, or a field such as the magnetic field) and the colour it is laid in.
// - Its honesty (actual, actual enhanced, mapped) is worked out from how it turns light to colour, never typed.
// - Every lens lives under one entry of the band switch (Visible, Infrared, ..., Composite), read off the view bands
//   its layers fall in. Pressing the lit entry again steps through the lenses in that band (`nextLens`).
// - The list is data (view-lenses.json): a pack or Orac adds more with `withViewLenses`.
//
// Presentation only: a lens never reaches the session, so it cannot move the state hash. (In code, "lens" alone still
// names the See as presets of lens.ts until that is renamed; this module's names say "view lens".)
import doc from "./view-lenses.json" with { type: "json" };
import { SHEET_BANDS } from "./sheet.ts";
import { BANDS, LINES, LIGHT_SCHEMA, type BandRecipe, type Channel, type Honesty, type Source } from "./light.ts";
import type { BandPick, ViewBand } from "./view-controls.ts";
import type { CompositeLayer } from "./composite.ts";

export const VIEW_LENS_SCHEMA = "sse.view-lens/0" as const;

/** Where a layer's light comes from: light (as a band recipe names it), a view band's whole span, or a field. */
export type LensSource = Source | { view: ViewBand } | { field: string };
export interface LensLayer {
  source: LensSource;
  /** "#rrggbb", or "natural": Visible's own colours. */
  colour: string;
  label: string;
}
/**
 * How the layers are turned to colour. symbols: not at all, the chart's own colours (a diagram's key). eye: CIE colour
 * matching, what a person would see. camera: an RGB sensor's broad filters, saturation raised. composite: each layer's
 * light scaled to its own brightest, laid in its colour. single: one band on a ramp, faint to bright. mass: not light at
 * all: what matter is there, most of it dark, in colours laid on it.
 */
export type LensMode = "symbols" | "eye" | "camera" | "composite" | "single" | "mass";
export interface ViewLens {
  id: string;
  name: string;
  mode: LensMode;
  layers: LensLayer[];
  /** single: decades of brightness the ramp spans. */
  decades?: number;
  /** single: "heat" colours by temperature on the one infrared ramp (heat-ramp.ts), not along the layer's colour. */
  ramp?: "heat";
  /** camera: how far saturation is raised (1 = none). */
  saturation?: number;
  legend: string;
  why: string;
  /** Where it came from: shipped, a pack, the viewer's own (made in the Sensors maker, CB3), or carried on a postcard
   * or kept choice from someone else's maker. Not saved in packs. */
  origin?: "shipped" | "pack" | "mine" | "card";
}

/** The chart's own colours: the default on a diagram, where its symbology is its key. */
export const SYMBOLS_LENS = "symbols";
/** What a choice opens on when nothing is chosen. */
export const DEFAULT_LENS = SYMBOLS_LENS;
/** The lens the eye gives: what Visible shows where the chart's own colours are not a picture (3D, True). */
export const EYE_LENS = "eye";
/** A space telescope's filters: what a level seen only through telescopes opens on (`ViewControlsSpec.lens`), and
 * offered only there. */
export const TELESCOPE_LENS = "telescope";
/** Dark matter in blue and hot gas in orange (V9w6; Alex, 23 Dec 2026): what the web opens on. */
export const DARK_MATTER_LENS = "dark-matter";
/** Lenses a level must offer itself (`ViewControlsSpec.lens`): they are drawn by that level's own rule, not by band. */
export const LEVEL_LENSES: readonly string[] = [TELESCOPE_LENS, DARK_MATTER_LENS];
/** The magnetic field drawn round each world: kept in the list for its colours, shown by the view controls' Field switch, never as a lens. */
export const MAG_LENS = "mag";
export const WHY_SYMBOLS_CHART_ONLY = "Chart colours are a chart's own key: 3D and True show what the eye sees";

const VIEW_IDS = SHEET_BANDS.filter((b) => b.kind === "view").map((b) => b.view_id as ViewBand);
/** The view band a sheet row (light or channel) is seen in. */
const VIEW_OF: Record<string, ViewBand> = Object.fromEntries(SHEET_BANDS.filter((b) => b.kind !== "view" && b.view).map((b) => [b.id, SHEET_BANDS.find((v) => v.kind === "view" && v.id === b.view)?.view_id as ViewBand]));
const viewAt = (m: number): ViewBand => VIEW_OF[BANDS.find((b) => m >= b.from_m && m < b.to_m)?.id ?? "visible"] ?? "visible";
/** A view band's whole span of light, from the sheet's light rows seen in it. Undefined for a band with no light (Mag). */
export function viewSpan(v: ViewBand): { from_m: number; to_m: number } | undefined {
  const rows = BANDS.filter((b) => VIEW_OF[b.id] === v);
  if (!rows.length) return undefined;
  return { from_m: Math.min(...rows.map((b) => b.from_m)), to_m: Math.max(...rows.map((b) => b.to_m)) };
}

/** The view band a layer's source is seen in. */
export function sourceView(s: LensSource): ViewBand | undefined {
  if ("view" in s) return VIEW_IDS.includes(s.view) ? s.view : undefined;
  if ("field" in s) return VIEW_OF[s.field];
  if ("band" in s) {
    const b = BANDS.find((x) => x.id === s.band);
    return b ? viewAt(Math.sqrt(b.from_m * b.to_m)) : undefined;
  }
  if ("line" in s) {
    const l = LINES.find((x) => x.id === s.line);
    return l ? viewAt(l.at_m) : undefined;
  }
  return viewAt(Math.sqrt(s.from_m * s.to_m));
}

/** The view bands a lens's layers fall in, once each, in layer order. The eye, the chart's own colours and a camera
 * (whose filters make one natural picture, though one may reach a little past red) are Visible. */
export function lensViewBands(l: ViewLens): ViewBand[] {
  if (l.mode === "symbols" || l.mode === "eye" || l.mode === "camera" || l.mode === "mass" || !l.layers.length) return ["visible"];
  const out: ViewBand[] = [];
  for (const x of l.layers) {
    const v = sourceView(x.source);
    if (v && !out.includes(v)) out.push(v);
  }
  return out.length ? out : ["visible"];
}

/** The band switch entry a lens lives under: its one view band, or Composite when its layers span several. */
export function lensBand(l: ViewLens): BandPick {
  const v = lensViewBands(l);
  return v.length > 1 ? "composite" : v[0]!;
}

/** How honest its colours are, from how it turns light to colour; null for the chart's own colours (not light). */
export function lensHonesty(l: ViewLens): Honesty | null {
  if (l.mode === "symbols") return null;
  if (l.mode === "eye") return "actual";
  if (l.mode === "camera") return "actual-enhanced";
  return "mapped";
}

/** The starting colour of each band laid in a composite (observatory habit). Visible is natural. */
export const LENS_COLOURS: Record<ViewBand, string> = { visible: "natural", ...(doc.colours as Record<Exclude<ViewBand, "visible">, string>) };

/**
 * The layers a view draws for a lens: one per view band, in its colour. A single band keeps its band's starting colour
 * (how 3D, True and the black hole tint a band today); a composite takes each layer's own colour.
 */
export function lensLayers(l: ViewLens): CompositeLayer[] {
  const bands = lensViewBands(l);
  if (bands.length === 1) return [{ band: bands[0]!, colour: LENS_COLOURS[bands[0]!] }];
  return bands.map((band) => {
    const c = l.layers.find((x) => sourceView(x.source) === band)?.colour;
    return { band, colour: band === "visible" ? "natural" : c && HEX.test(c) ? c.toLowerCase() : LENS_COLOURS[band] };
  });
}

const HEX = /^#[0-9a-f]{6}$/i;

/** The band recipe that paints a chart's marks under this lens (light.ts `paint`), or null where there is no light to
 * paint (the chart's own colours, a field). A view band's span becomes its wavelength range. */
export function lensRecipe(l: ViewLens): BandRecipe | null {
  const honesty = lensHonesty(l);
  if (!honesty || l.mode === "mass") return null;
  const channels: Channel[] = [];
  for (const x of l.layers) {
    const s = x.source;
    if ("field" in s) continue;
    const src: Source | undefined = "view" in s ? viewSpan(s.view) : s;
    if (!src) continue;
    channels.push({ source: src, colour: x.colour === "natural" ? "#ffffff" : x.colour, label: x.label });
  }
  if (l.mode !== "eye" && !channels.length) return null;
  // A composite whose light falls in one layer is painted as that band alone.
  const mode = l.mode === "composite" && channels.length < 2 ? "single" : (l.mode as BandRecipe["mode"]);
  return {
    schema: LIGHT_SCHEMA,
    id: l.id,
    name: l.name,
    honesty,
    mode,
    channels: mode === "single" ? channels.slice(0, 1) : channels,
    ...(mode === "single" ? { decades: l.decades ?? 8, ...(l.ramp ? { ramp: l.ramp } : {}) } : {}),
    ...(l.saturation !== undefined ? { saturation: l.saturation } : {}),
    legend: l.legend,
    why: l.why,
  };
}

const MODES: readonly LensMode[] = ["symbols", "eye", "camera", "composite", "single", "mass"];
/** What is wrong with a lens, in words; empty when it is sound. */
export function checkViewLens(x: unknown): string[] {
  const out: string[] = [];
  const l = x as Partial<ViewLens>;
  if (!l || typeof l !== "object") return ["a lens is an object"];
  if (!l.id || typeof l.id !== "string") out.push("id is required");
  if (!l.name) out.push("name is required");
  if (!l.mode || !MODES.includes(l.mode)) out.push(`mode must be one of ${MODES.join(", ")}`);
  if (!l.legend) out.push("every lens says what its colours mean (legend)");
  if (!l.why) out.push("every lens says why");
  if ("honesty" in (l as object)) out.push("honesty is worked out from the mode, never typed");
  const layers = Array.isArray(l.layers) ? l.layers : [];
  if (!Array.isArray(l.layers)) out.push("layers must be a list");
  if ((l.mode === "symbols" || l.mode === "eye" || l.mode === "mass") && layers.length) out.push(`a ${l.mode} lens has no layers`);
  if (l.mode === "single" && layers.length !== 1) out.push("a single-band lens has one layer");
  if ((l.mode === "composite" || l.mode === "camera") && layers.length < 2) out.push(`${l.mode} needs at least two layers`);
  if (l.mode === "single" && l.decades !== undefined && !(typeof l.decades === "number" && l.decades >= 1 && l.decades <= 30)) out.push("decades must be a number from 1 to 30");
  if (l.ramp !== undefined && !(l.ramp === "heat" && l.mode === "single")) out.push("ramp is heat, on a single-band lens");
  for (const y of layers) {
    if (!(y?.colour === "natural" || HEX.test(y?.colour ?? ""))) out.push(`layer colour ${y?.colour} must be #rrggbb or natural`);
    if (!y?.label) out.push("every layer has a label");
    const s = y?.source as Record<string, unknown> | undefined;
    if (!s || typeof s !== "object") out.push("a layer's source is a band, a view band, a line, a wavelength range or a field");
    else if ("band" in s && !BANDS.some((b) => b.id === s.band)) out.push(`unknown band ${String(s.band)}`);
    else if ("view" in s && !VIEW_IDS.includes(s.view as ViewBand)) out.push(`unknown view band ${String(s.view)}`);
    else if ("line" in s && !LINES.some((b) => b.id === s.line)) out.push(`unknown line ${String(s.line)}`);
    else if ("field" in s && !SHEET_BANDS.some((b) => b.kind === "channel" && b.id === s.field)) out.push(`unknown field ${String(s.field)}`);
    else if ("from_m" in s && !(typeof s.from_m === "number" && typeof s.to_m === "number" && s.from_m > 0 && s.to_m > s.from_m)) out.push("a wavelength range needs 0 < from_m < to_m");
    else if (!("band" in s || "view" in s || "line" in s || "field" in s || "from_m" in s)) out.push("a layer's source is a band, a view band, a line, a wavelength range or a field");
  }
  return out;
}

let LIST: ViewLens[] = (doc.lenses as unknown as ViewLens[]).filter((l) => !checkViewLens(l).length).map((l) => ({ ...l, origin: "shipped" as const }));
/** Every lens on offer: the shipped ones, then any a pack or Orac added. */
export function viewLenses(): readonly ViewLens[] {
  return LIST;
}
/** Add lenses (a pack's, Orac's or the viewer's own blends); one with a known id replaces it, except that nothing
 * replaces a shipped lens. A lens that fails its check is left out and named. */
export function withViewLenses(more: readonly ViewLens[]): { added: string[]; refused: { id: string; why: string[] }[] } {
  const byId = new Map(LIST.map((l) => [l.id, l]));
  const added: string[] = [];
  const refused: { id: string; why: string[] }[] = [];
  for (const l of more) {
    const why = checkViewLens(l);
    if (!why.length && byId.get(l.id)?.origin === "shipped") why.push(`${l.id} is a built-in lens`);
    if (why.length) refused.push({ id: String(l?.id), why });
    else (byId.set(l.id, { ...l, layers: l.layers.map((x) => ({ ...x, source: { ...x.source } })), origin: l.origin ?? "pack" }), added.push(l.id));
  }
  LIST = [...byId.values()];
  return { added, refused };
}
/** Take lenses off the list (the viewer deleted a blend of their own, or a pack left the stack). Shipped lenses stay. */
export function withoutViewLenses(drop: (l: ViewLens) => boolean): void {
  LIST = LIST.filter((l) => l.origin === "shipped" || !drop(l));
}

/**
 * A lens by id. `carried` is a blend a choice carries with it (a postcard's, a kept choice's): it is the one meant when
 * its id matches, so a card reopens in the blend it was taken in even where that blend is not on the list.
 */
export function viewLensById(id: string | undefined, carried?: ViewLens): ViewLens | undefined {
  const listed = LIST.find((l) => l.id === id);
  if (carried && carried.id === id) return asListed(carried, listed);
  return listed;
}
/** A carried blend that is also on the list is the viewer's own (or the pack's) again: it keeps the list's origin. */
function asListed(carried: ViewLens, listed: ViewLens | undefined): ViewLens {
  return listed?.origin && listed.origin !== carried.origin ? { ...carried, origin: listed.origin } : carried;
}

/** The lenses under one entry of the band switch, in list order; a carried blend not on the list comes last. */
export function lensesInBand(band: BandPick, carried?: ViewLens): ViewLens[] {
  const here = LIST.filter((l) => lensBand(l) === band).map((l) => (carried && l.id === carried.id ? asListed(carried, l) : l));
  return carried && !here.some((l) => l.id === carried.id) && lensBand(carried) === band ? [...here, carried] : here;
}

/** Every blend on offer: lenses that lay several layers in their own colours (the built-in composite views, a pack's,
 * the viewer's own), in list order, with a carried one not on the list last. */
export function blendLenses(carried?: ViewLens): ViewLens[] {
  const here = LIST.filter((l) => l.mode === "composite").map((l) => (carried && l.id === carried.id ? asListed(carried, l) : l));
  return carried && carried.mode === "composite" && !here.some((l) => l.id === carried.id) ? [...here, carried] : here;
}

/**
 * The lens a choice kept before LN1 means: its band and, where it was kept, the Light control's recipe for the device
 * (`light.gm`). The recipe stays when it is in that band; else the band's first lens.
 */
export function lensFromOld(band: string | undefined, recipe?: string): string {
  const b = (band ?? "visible") as BandPick;
  const here = lensesInBand(b);
  if (recipe && here.some((l) => l.id === recipe)) return recipe;
  return here[0]?.id ?? DEFAULT_LENS;
}

/**
 * The next lens when an entry of the band switch is pressed. A press on another band goes to the lens last used there
 * (`last`), else that band's first that can be drawn; a press on the lit band steps to its next lens that can be drawn,
 * round to the first (the Wireframe pattern). `ok` says whether a lens can be drawn here.
 */
export function nextLens(band: BandPick, current: string | undefined, ok: (l: ViewLens) => boolean, opts: { last?: Partial<Record<BandPick, string>>; carried?: ViewLens } = {}): string | undefined {
  const here = lensesInBand(band, opts.carried).filter(ok);
  if (!here.length) return undefined;
  const at = here.findIndex((l) => l.id === current);
  if (at >= 0) return here[(at + 1) % here.length]!.id;
  const kept = opts.last?.[band];
  return here.find((l) => l.id === kept)?.id ?? here[0]!.id;
}
