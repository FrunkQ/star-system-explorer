// The Sensors maker's sums (camera bar CB3; Alex 11 Dec 2026: the five blends are "the built-in composite views, but
// additional ones could be created", and the old editor "will need a rewrite minimum"). A blend is a lens of the one
// list (view-lens.ts) in composite mode: named layers of light, each a source (a view band's whole span, a band of the
// master sheet, an emission line or a wavelength range) laid in its own colour, each scaled to its own brightest. So a
// blend needs no record of its own: the maker edits a `ViewLens`, `checkViewLens` judges it, the sensor panel lists it
// beside the built-ins, a postcard carries it whole (`ViewChoice.blend`), and it leaves the browser as a pack.
//
// Pure: no storage, no screen. The shell keeps the viewer's own with `writeMade("blends")` and puts them on the list
// with `withViewLenses`.
import { BANDS, LINES } from "./light.ts";
import { sayNumber } from "./figures.ts";
import { PHONE_LAYERS } from "./composite.ts";
import { LENS_COLOURS, checkViewLens, lensViewBands, sourceView, viewLenses, type LensLayer, type LensSource, type ViewLens } from "./view-lens.ts";
import { VIEW_BANDS, VIEW_BAND_WORDS, type ViewBand } from "./view-controls.ts";

/** Every blend the viewer makes has an id that starts so, never a built-in's. */
export const BLEND_PREFIX = "blend-";
/** The most layers one blend lays: past this a picture is mud, and every layer is a whole picture worked out. */
export const MOST_LAYERS = 6;
/** Where a pack keeps blends: `provides.other.blends`, as See-as lenses sit beside it in `provides.other.lenses`. */
export const BLEND_PACK_KEY = "blends";

/** The kinds of source a layer can take, in the order the maker offers them. */
export const SOURCE_KINDS = ["view", "band", "line", "range"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];
export const SOURCE_KIND_WORDS: Record<SourceKind, string> = { view: "A whole band", band: "A sheet band", line: "An emission line", range: "A wavelength range" };

/** What kind of source a layer takes (a field is not offered: the magnetic field is the Field switch, never light). */
export function sourceKind(s: LensSource): SourceKind | "field" {
  if ("view" in s) return "view";
  if ("band" in s) return "band";
  if ("line" in s) return "line";
  if ("field" in s) return "field";
  return "range";
}

/** A wavelength in words, in the unit that reads best (nm, µm, mm, m). */
export function wavelengthWords(m: number): string {
  if (m < 1e-6) return `${sayNumber(m * 1e9, 4)} nm`;
  if (m < 1e-3) return `${sayNumber(m * 1e6, 3)} µm`;
  if (m < 1) return `${sayNumber(m * 1e3, 3)} mm`;
  return `${sayNumber(m, 3)} m`;
}

/** A source in words, as a layer's label starts and the maker's picker shows it. */
export function sourceWords(s: LensSource): string {
  if ("view" in s) return VIEW_BAND_WORDS[s.view] ?? s.view;
  if ("band" in s) return BANDS.find((b) => b.id === s.band)?.name ?? s.band;
  if ("line" in s) return LINES.find((l) => l.id === s.line)?.name ?? s.line;
  if ("field" in s) return s.field;
  return `${wavelengthWords(s.from_m)} to ${wavelengthWords(s.to_m)}`;
}

/** The colour a new layer starts in: its band's (observatory habit), Visible's own colours for visible light. */
export function startColour(s: LensSource): string {
  const v = sourceView(s) ?? "visible";
  return v === "visible" || v === "mag" ? "natural" : LENS_COLOURS[v];
}

/** A new layer for a source: its starting colour and its name as the label. */
export function layerFor(s: LensSource): LensLayer {
  return { source: s, colour: startColour(s), label: sourceWords(s) };
}

/** The first source of each kind (what a kind switch in the maker turns a layer into). */
export function firstSource(kind: SourceKind, near?: LensSource): LensSource {
  const v = (near && sourceView(near)) || "visible";
  if (kind === "view") return { view: v as ViewBand };
  if (kind === "band") return { band: BANDS.find((b) => sourceView({ band: b.id }) === v)?.id ?? "visible" };
  if (kind === "line") return { line: LINES[0]!.id };
  return { from_m: 4e-7, to_m: 5e-7 };
}

/** A name made into the tail of an id: lower case, words joined by dashes. */
export function blendSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "blend"
  );
}

/** A fresh id for a blend named so: `blend-<slug>`, with -2, -3... where one is taken (on the list or in `taken`). */
export function blendId(name: string, taken: readonly string[] = []): string {
  const used = new Set([...viewLenses().map((l) => l.id), ...taken]);
  const base = BLEND_PREFIX + blendSlug(name);
  if (!used.has(base)) return base;
  for (let i = 2; ; i++) if (!used.has(`${base}-${i}`)) return `${base}-${i}`;
}

const copyLayer = (x: LensLayer): LensLayer => ({ ...x, source: { ...x.source } });

/**
 * A new blend of the viewer's own, started from the lens in use: a blend's or a camera's layers copied, named
 * "<name> (mine)"; one band with Visible beneath it; the eye or the chart's own colours start from Observatory.
 */
export function newBlend(from: ViewLens | undefined, taken: readonly string[] = []): ViewLens {
  const obs = viewLenses().find((l) => l.id === "observatory");
  const many = from && from.layers.length > 1 && from.mode !== "single";
  const one = from && from.mode === "single" && from.layers.length === 1 && !("field" in from.layers[0]!.source);
  const layers = many ? from!.layers.filter((x) => !("field" in x.source)).map(copyLayer) : one ? [layerFor({ view: "visible" }), copyLayer(from!.layers[0]!)] : (obs?.layers.map(copyLayer) ?? [layerFor({ view: "visible" }), layerFor({ view: "infrared" })]);
  const name = many || one ? `${from!.name} (mine)` : "My blend";
  return {
    id: blendId(name, taken),
    name,
    mode: "composite",
    layers,
    legend: many ? from!.legend : "Each layer's light scaled to its own brightest, laid in its colour.",
    why: many ? from!.why : "Several kinds of light in one picture, as observatory press pictures are made.",
    origin: "mine",
  };
}

/** A copy of a blend under a new name and id (Save as a copy). */
export function copyBlend(l: ViewLens, name: string, taken: readonly string[] = []): ViewLens {
  return { ...l, layers: l.layers.map(copyLayer), name, id: blendId(name, taken), origin: "mine" };
}

/** What may be done here: at most `max` layers (MOST_LAYERS). */
export function addLayer(l: ViewLens, layer: LensLayer = layerFor(nextSource(l))): ViewLens | { refused: string } {
  if (l.layers.length >= MOST_LAYERS) return { refused: `A blend lays at most ${MOST_LAYERS} layers: each is a whole picture worked out and added` };
  return { ...l, layers: [...l.layers.map(copyLayer), layer] };
}

/** A sensible next layer: the first whole band not in the blend yet (Mag left out: a field, not light). */
function nextSource(l: ViewLens): LensSource {
  const have = new Set(l.layers.map((x) => sourceView(x.source)));
  const v = VIEW_BANDS.find((b) => b !== "mag" && !have.has(b)) ?? "visible";
  return { view: v };
}

/** The blend with layer `i` replaced by `layer` (the label follows the source when it was the source's own name). */
export function setLayer(l: ViewLens, i: number, layer: Partial<LensLayer>): ViewLens {
  return {
    ...l,
    layers: l.layers.map((x, k) => {
      if (k !== i) return copyLayer(x);
      const source = layer.source ?? x.source;
      const label = layer.label ?? (x.label === sourceWords(x.source) ? sourceWords(source) : x.label);
      return { source: { ...source }, colour: layer.colour ?? x.colour, label };
    }),
  };
}

/** The blend with layer `i` moved one place towards the top (`dir` −1) or the bottom (+1); unchanged at an end. */
export function moveLayer(l: ViewLens, i: number, dir: 1 | -1): ViewLens {
  const j = i + dir;
  if (j < 0 || j >= l.layers.length) return l;
  const layers = l.layers.map(copyLayer);
  [layers[i], layers[j]] = [layers[j]!, layers[i]!];
  return { ...l, layers };
}

/** The blend without layer `i`. */
export function removeLayer(l: ViewLens, i: number): ViewLens {
  return { ...l, layers: l.layers.filter((_, k) => k !== i).map(copyLayer) };
}

/**
 * What stops a draft being kept, in words: the one lens check, a blend's own rules (composite mode, two layers at
 * least, a blend id), and an id that is a built-in's. Empty when it can be kept.
 */
export function blendProblems(l: ViewLens): string[] {
  const out = checkViewLens(l);
  if (!l || typeof l !== "object") return out;
  const layers = Array.isArray(l.layers) ? l.layers : [];
  if (l.mode !== "composite") out.push("a blend lays its layers as a composite");
  if (typeof l.id !== "string" || !l.id.startsWith(BLEND_PREFIX)) out.push(`a blend's id starts with "${BLEND_PREFIX}"`);
  if (viewLenses().some((x) => x.id === l.id && x.origin === "shipped")) out.push(`${l.id} is a built-in lens`);
  if (layers.length > MOST_LAYERS) out.push(`at most ${MOST_LAYERS} layers`);
  if (layers.some((x) => x?.source && typeof x.source === "object" && "field" in x.source)) out.push("a field is not light: the magnetic field is the Field switch");
  return out;
}

/**
 * What the draft will look like where it is drawn, in words (never a refusal): a picture lays one layer per band of
 * light, so layers that fall in one band are drawn together there; a device that lays fewer bands (a phone: PHONE_LAYERS)
 * shows the first ones.
 */
export function blendNotes(l: ViewLens, maxLayers?: number): string[] {
  const out: string[] = [];
  const bands = lensViewBands(l);
  if (bands.length < l.layers.length) out.push(`3D and True lay one picture per band of light, so this blend is drawn there as ${bands.length === 1 ? "one band" : `${bands.length} bands`}; the spectrum above shows each layer as made`);
  if (maxLayers !== undefined && bands.length > maxLayers) out.push(`${maxLayers === PHONE_LAYERS ? `A phone draws ${PHONE_LAYERS} bands at once` : `This screen draws ${maxLayers} bands at once`}: each band is a whole picture worked out and added, so it shows the first ${maxLayers}`);
  return out;
}

/** A blend as kept and packed: the record without where it came from. */
export function savedBlend(l: ViewLens): ViewLens {
  const { origin: _o, ...rest } = l;
  return { ...rest, layers: l.layers.map(copyLayer) };
}

export interface BlendPackMeta {
  id: string;
  version?: string;
  description?: string;
}
/** The viewer's blends as a pack (sse.pack/2, the format every pack has): they leave the browser and come back exactly. */
export function blendPack(blends: readonly ViewLens[], meta: BlendPackMeta): Record<string, unknown> {
  return {
    format: "sse.pack/2",
    id: meta.id,
    version: meta.version ?? "0.1.0",
    kind: "list",
    kernel_range: "^0.1",
    licence: "Apache-2.0",
    description: meta.description ?? "Blends of light: named composite sensors.",
    provides: { other: { [BLEND_PACK_KEY]: blends.map(savedBlend) } },
  };
}

/** The blends a pack provides, each checked; a bad one is named with its problems, never half loaded. */
export function blendsFromPack(doc: unknown, origin: "pack" | "mine" = "pack"): { blends: ViewLens[]; problems: string[] } {
  const raw = (doc as { provides?: { other?: Record<string, unknown> } } | null)?.provides?.other?.[BLEND_PACK_KEY];
  if (raw === undefined) return { blends: [], problems: [] };
  if (!Array.isArray(raw)) return { blends: [], problems: [`provides.other.${BLEND_PACK_KEY} must be a list`] };
  const blends: ViewLens[] = [];
  const problems: string[] = [];
  for (const b of raw) {
    const e = blendProblems(b as ViewLens);
    if (e.length) problems.push(`${(b as { id?: string })?.id ?? "a blend"}: ${e.join("; ")}`);
    else blends.push({ ...savedBlend(b as ViewLens), origin });
  }
  return { blends, problems };
}

/** The viewer's own blends read back from where they are kept (anything unsound is left out). */
export function readBlends(raw: readonly unknown[]): ViewLens[] {
  return raw.filter((b) => !blendProblems(b as ViewLens).length).map((b) => ({ ...savedBlend(b as ViewLens), origin: "mine" as const }));
}
