import { type SeenFrom, type ViewControlsSpec } from "../../../ui-contract/src/index.ts";

/**
 * The Body globe's view controls (rule 12). Chart is the survey relief recipe, True the true-colour recipe (a recipe
 * chosen by hand in Engine depth still wins). The globe is always round, so 3D is Chart. Seen from: the pole, a
 * tilted view, the equator, or turned by hand.
 */
/** Scale: the globe is one world, the same either way; Real draws the cutaway below it to scale (Readable spreads it
 * on a log scale). HUD: the cutaway's names and depth ticks (the globe has no overlay yet). Band: Visible is the globe; Mag replaces it with the field's cut (magnetic fields design 8 and 9: Mag replaces the
 * picture, never overlays it). Composite (XO17) with Visible and Mag shows the globe with the field's cut beside it.
 * Wireframe (WF2): the globe's facets, coasts and height contours in the viewer's Wireframe look (globe-wire.ts). */
export const BODY_CONTROLS: ViewControlsSpec = { styles: { chart: true, "3d": "The globe is already 3D: Chart draws it", true: true, wireframe: true }, scale: { readable: true, real: true }, hud: { chart: true, true: true, wireframe: true }, bands: { visible: true, infrared: "The globe is drawn in visible light for now", ultraviolet: "The globe is drawn in visible light for now", xray: "The globe is drawn in visible light for now", radio: "The globe is drawn in visible light for now", mag: true }, steps: { visible: "full", mag: "mapped" }, composite: { chart: true, true: true }, long: true, sky: true };
/** A star on the Body screen: its disc in visible light or X-rays, chosen with the one Lens like every other view (no
 * switch of its own; Alex 5 Dec, "kinda need to be aligned"). Other bands and the field are not drawn for a star yet. */
const STAR_NOT_YET = "A star's disc is drawn in visible light and X-rays for now";
export const STAR_CONTROLS: ViewControlsSpec = {
  ...BODY_CONTROLS,
  styles: { ...BODY_CONTROLS.styles, wireframe: "A star's disc is drawn by its own light: Chart and True draw it" },
  bands: { visible: true, infrared: STAR_NOT_YET, ultraviolet: STAR_NOT_YET, xray: true, radio: STAR_NOT_YET, mag: "A star's magnetic field is not drawn yet" },
  steps: { visible: "full", xray: "mapped" },
  composite: undefined,
};
/** The light a star's disc is drawn in for the band the one Lens picked: X-ray, else visible light (its only two). */
export const starLightOf = (band: string | undefined): "visible" | "xray" => (band === "xray" ? "xray" : "visible");
/** The Body screen's controls for its subject. */
export const bodyControlsFor = (kind: string | undefined): ViewControlsSpec => (kind === "star" ? STAR_CONTROLS : BODY_CONTROLS);
/** The latitude each fixed view looks down from. */
export const GLOBE_LAT: Record<Exclude<SeenFrom, "free">, number> = { above: 90, tilted: 30, edge: 0 };
