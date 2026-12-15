// Composite (exotic objects design 6A, package XO17; Alex 24 Nov 2026: "the composite view should be everywhere!").
// The last entry of the band switch on every view: several bands laid into one picture, as observatory press images
// are. One mechanism for every view that declares bands; nothing here knows what is being drawn. Presentation only:
// a blend never reaches the session.
//
// - A layer is a band and the colour it is laid in. Visible keeps its natural colours ("natural").
// - Each band is scaled to its own brightest before the layers are added, so a faint radio jet is not drowned by a
//   bright disc (the drawing side: packages/renderer/src/composite.ts).
// - The legend lists every layer and its colour and says "mapped" as soon as any band but Visible is in.
// - A seat draws only the bands its sensors carry; a phone lays at most two layers (the Sensors maker says why on the
//   third, CB3).
// - The blends themselves (built in, and the viewer's own named ones) are lenses of the one list (view-lens.ts); the
//   Sensors maker (blend.ts, CB3) makes and keeps the viewer's own. Before CB3 a tick list here made one unnamed mix
//   per view that could not be kept or shared; it is gone.
import doc from "./view-lenses.json" with { type: "json" };
import type { ViewBand } from "./view-controls.ts";

/** The colour a layer is laid in: a CSS hex colour, or "natural" (Visible's own colours). */
export type LayerColour = string;
export interface CompositeLayer {
  band: ViewBand;
  colour: LayerColour;
}
/** The layers a view lays into one picture, first at the bottom (the drawing side's input). */
export interface CompositeMix {
  layers: CompositeLayer[];
}

/** The starting colour of each band (observatory habit). Visible is natural. */
export const LAYER_COLOURS: Record<ViewBand, LayerColour> = { visible: "natural", ...(doc.colours as Record<Exclude<ViewBand, "visible">, string>) };

/** Most layers a phone draws at once (design 6A; open point 14). */
export const PHONE_LAYERS = 2;
export const WHY_PHONE_LAYERS = `A phone draws ${PHONE_LAYERS} bands at once: each band is a whole picture worked out and added`;

/** This device's layer limit: PHONE_LAYERS on a phone (a small touch screen), none elsewhere. Read once per call;
 * outside a browser (tests, the kernel) there is no limit. */
export function deviceMaxLayers(): number | undefined {
  try {
    const mm = (globalThis as { matchMedia?: (q: string) => { matches: boolean } }).matchMedia;
    return mm?.("(max-width: 760px) and (pointer: coarse)").matches ? PHONE_LAYERS : undefined;
  } catch {
    return undefined;
  }
}

/** What may be ticked here: bands the view draws (and the seat's sensors carry), at most `max` layers. */
export interface CompositeLimits {
  /** The bands this view draws and this seat can see. */
  can: readonly ViewBand[];
  /** Most layers at once (a phone: PHONE_LAYERS). */
  max?: number;
}

/** A mix cut to what can be drawn here: unknown or unseen bands dropped, a band once, at most `max` layers. */
export function fitMix(mix: CompositeMix, limits: CompositeLimits): CompositeMix {
  const seen = new Set<ViewBand>();
  const layers: CompositeLayer[] = [];
  for (const l of mix.layers) {
    if (!limits.can.includes(l.band) || seen.has(l.band)) continue;
    if (layers.length >= (limits.max ?? Infinity)) break;
    seen.add(l.band);
    layers.push({ band: l.band, colour: l.band === "visible" ? "natural" : validColour(l.colour) ?? LAYER_COLOURS[l.band] });
  }
  return { layers };
}

function validColour(c: string | undefined): string | undefined {
  return typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c) ? c.toLowerCase() : undefined;
}

/** The colour names said in the legend, close to the starting colours; anything else is said as its hex. */
const COLOUR_WORDS: Record<string, string> = { "#ff4a3d": "red", "#4f7dff": "blue", "#b36bff": "violet", "#ff9a1f": "orange", "#38d6c4": "teal" };

/** The legend chip for a mix (design 6A): every layer and its colour, "mapped" once any band but Visible is in. */
export function compositeLegend(mix: CompositeMix, words: Record<ViewBand, string>): { text: string; mapped: boolean } {
  const parts = mix.layers.map((l) => (l.band === "visible" ? `${words.visible} actual` : `${words[l.band]} ${COLOUR_WORDS[l.colour] ?? l.colour}`));
  const mapped = mix.layers.some((l) => l.band !== "visible");
  const tail = mix.layers.length > 1 ? " · each band scaled to its own brightest" : "";
  return { text: `Composite: ${parts.join(" · ")}${tail}${mapped ? " · mapped" : ""}`, mapped };
}
