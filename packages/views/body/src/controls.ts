import { type SeenFrom, type ViewControlsSpec } from "../../../ui-contract/src/index.ts";

/**
 * The World level's globe in the one frame (UF3). Chart is the survey relief recipe, True the true-colour recipe (a
 * recipe chosen by hand on the card still wins): Chart 2D is the planet map, the whole surface laid flat, and Chart 3D the
 * globe with the map's own overlays on it (Alex, 1 Jan 2027: "the globe at world level showing the same currents and
 * points of interest"). Wireframe the globe's facets, coasts and height contours in the viewer's
 * Wireframe look (WF2, globe-wire.ts). Seen from, on the globe: the pole, a tilted view, the equator, or turned by hand.
 */
/** Scale: the globe is one world, the same either way. Band: Visible is the globe; Mag replaces it with the field's cut
 * (magnetic fields design 8 and 9: Mag replaces the picture, never overlays it). Composite (XO17) with Visible and Mag
 * shows the globe with the field's cut beside it. HUD (design 19.3, World): Grid and scale rings is the graticule, laid
 * over every style by the same tick; the world's place names and your places are on its Chart, flat or turned; its moons' paths are In space; craft come with UR8; choosing a site and landing are the Ground level's (UF4). */
export const BODY_CONTROLS: ViewControlsSpec = {
  styles: { chart: true, "3d": true, true: true, wireframe: true },
  flat: true,
  scale: { readable: true, real: true },
  hud: true,
  hudDraws: ["scale"],
  hudWhy: {
    names: "The world's named places are on its Chart, flat or turned, by the switch Points of interest there",
    places: "Your places on this world are on its Chart, flat or turned, by the switch Points of interest there",
    orbits: "Its moons' paths are drawn In space, the system's view framed on this world",
    unsurveyed: "Unsurveyed ground is not marked on the globe yet",
    tracks: "Craft round this world are drawn In space until craft join the one stage (UR8)",
    flight: "Craft round this world are drawn In space until craft join the one stage (UR8)",
    why: "Craft round this world are drawn In space until craft join the one stage (UR8)",
    landing: "Choosing a site, its verdict and the path down are on the Ground level's map (Land); the globe carries no site marker until worlds join the one stage (UR6)",
    outside: "The air outside is read where you stand: on the Ground level (Land), or in the Depths of a world with no ground",
    hull: "A hull's margins come with a followed craft, from the flight door's dive course",
    depth: "Height above the ground, or depth below the cloud tops, is read on the Ground level or in the Depths",
    "range-markers": "The Aids are drawn in the scene's own light where you stand: they come with the views from inside a giant (FH10 to FH12)",
    "colour-card": "The Aids are drawn in the scene's own light where you stand: they come with the views from inside a giant (FH10 to FH12)",
    "light-meter": "The Aids are drawn in the scene's own light where you stand: they come with the views from inside a giant (FH10 to FH12)",
    listen: "Sound comes with the audioscope, its own chip on the frame's line once it is built",
  },
  bands: { visible: true, infrared: "The globe is drawn in visible light for now", ultraviolet: "The globe is drawn in visible light for now", xray: "The globe is drawn in visible light for now", radio: "The globe is drawn in visible light for now", mag: true },
  steps: { visible: "full", mag: "mapped" },
  composite: { "3d": true, true: true, chart: "The flat map shows the ground alone: turn it to Chart 3D or True for Composite" },
  long: true,
  sky: true,
  grade: true,
};
/** A star on the Body screen: its disc in visible light or X-rays, chosen with the one Lens like every other view (no
 * switch of its own; Alex 5 Dec, "kinda need to be aligned"). Other bands and the field are not drawn for a star yet. */
const STAR_NOT_YET = "A star's disc is drawn in visible light and X-rays for now";
export const STAR_CONTROLS: ViewControlsSpec = {
  ...BODY_CONTROLS,
  // A disc has no map to lay flat: its Chart is the turned one.
  styles: { chart: true, true: true, wireframe: "A star's disc is drawn by its own light: Chart and True draw it" },
  bands: { visible: true, infrared: STAR_NOT_YET, ultraviolet: STAR_NOT_YET, xray: true, radio: STAR_NOT_YET, mag: "A star's magnetic field is not drawn yet" },
  steps: { visible: "full", xray: "mapped" },
  flat: undefined,
  chartTurns: true,
  composite: undefined,
  // A star's disc is drawn by its own way, not the shared finish.
  grade: undefined,
  hudDraws: [],
  hudWhy: { ...BODY_CONTROLS.hudWhy, names: "A star's disc carries no names", scale: "A star's disc has no grid laid on it yet", places: "Your places are marked on worlds, not on a star's disc" },
};
/** The light a star's disc is drawn in for the band the one Lens picked: X-ray, else visible light (its only two). */
export const starLightOf = (band: string | undefined): "visible" | "xray" => (band === "xray" ? "xray" : "visible");
/** The Body screen's controls for its subject. */
export const bodyControlsFor = (kind: string | undefined): ViewControlsSpec => (kind === "star" ? STAR_CONTROLS : BODY_CONTROLS);
/** The latitude each fixed view looks down from. */
export const GLOBE_LAT: Record<Exclude<SeenFrom, "free">, number> = { above: 90, tilted: 30, edge: 0 };
