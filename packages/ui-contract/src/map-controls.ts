// The view controls the galaxy and travel maps declare (interface style rule 12; Scale and HUD, Alex 23 Nov 2026).
// Each is a diagram seen from above. Real means the sizes as they truly were: the cosmic web at its physical size
// then (comoving times the scale factor), a system's orbits on a linear scale of AU instead of the log chart.

import { DARK_MATTER_LENS } from "./view-lens.ts";
import { WHY_TRUE_HELD, WHY_WIREFRAME_LATER, type ViewControlsSpec } from "./view-controls.ts";

const ABOVE_ONLY = "A slice, seen from above for now";

/** A map drawn from above that has a true scale beside its readable one (not `flat`: a flat chart is always Readable). */
function sliceWithScale(why3d: string, whyHud: string): ViewControlsSpec {
  return {
    styles: { chart: true, "3d": why3d, true: WHY_TRUE_HELD, wireframe: WHY_WIREFRAME_LATER },
    seen: { above: true, tilted: ABOVE_ONLY, edge: ABOVE_ONLY, free: ABOVE_ONLY },
    scale: { readable: true, real: true },
    hud: whyHud,
  };
}

/**
 * The cosmic web, at the Web and Filament levels (UF2): Chart seen from Above is the flat slice; turned (Tilted,
 * Edge-on, Free) it is the cube of parcels of matter where the truncated Zel'dovich step has moved them, voids, sheets,
 * filaments and knots by colour (the old 3D, folded into Chart: one render engine design 18.10). True draws the web's
 * own light; Wireframe (WF2) the threads matter has fallen into: the starting grid as the step bent it, between filament
 * and knot parcels. Real shrinks the slice or cube by the scale factor at the time shown. HUD: the grid on the slice and
 * the cube's edges (Grid and scale rings), and the web's lenses on True's light.
 */
export const FOAM_CONTROLS: ViewControlsSpec = {
  styles: { chart: true, true: true, wireframe: true },
  // The web is nearly all dark matter and gas, so True opens on them (Alex, 23 Dec 2026); its light is a press away.
  lens: DARK_MATTER_LENS,
  flat: true,
  chartTurns: true,
  scale: { readable: true, real: true },
  hud: true,
  // The web's lenses (Alex, 18 Dec 2026: structural ones "pointing out structures", and "structures that are more
  // likely to support life"), elements of the one HUD (hud.ts): each recolours True's light (renderer web-lenses.ts);
  // Structures also shows the dark matter faintly where True draws only light.
  hudDraws: ["scale", "structure", "life"],
  hudWhy: { names: "Nothing on the web is named yet", places: "Your places are not marked above the galaxies nearby yet" },
};

/** Voyages: in a system Real lays the orbits out in AU, not by the log of their size; between stars it is in parsecs either way. */
export const VOYAGE_CONTROLS = sliceWithScale("Voyages are charted flat for now", "The voyage chart always shows its names");
