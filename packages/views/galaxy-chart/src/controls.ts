import { TELESCOPE_LENS, type ViewControlsSpec } from "../../../ui-contract/src/index.ts";

/**
 * The galaxy chart in the one set of view controls (rule 12; V9t). Chart is the face-on diagram with its rings,
 * arms, green band and scars. 3D turns the same disc, bent by its collisions' marks. True draws the galaxy in light,
 * in any band, from the kernel's own light (scene_node; renderer galaxy-light.ts, UR2). HUD in every style: the names,
 * the Sun's orbit and the disc's edge. Wireframe (WF2) is the turned disc as a bent polar grid with its arms, in the viewer's Wireframe look.
 * A galaxy is always drawn to its own scale, so there is no Scale switch here.
 */
export const GALAXY_CONTROLS: ViewControlsSpec = {
  styles: { chart: true, "3d": true, true: true, wireframe: true },
  // Telescope colours unless the viewer asks for the eye here (Alex, 22 Dec 2026).
  lens: TELESCOPE_LENS,
  // The galaxy and its faint companions, each at their own exposure (Alex, 23 Dec 2026; renderer multi-exposure.ts).
  multi: true,
  grade: true,
  flat: true,
  hud: true,
  // The names of its centre and the Sun's place, the Sun's orbit round the centre and the disc's edge rings, on the face-on chart as on the turned disc.
  hudDraws: ["names", "scale", "orbits"],
  bands: { visible: true, infrared: true, ultraviolet: true, xray: true, radio: true, mag: "The galaxy's magnetic field is not drawn yet" },
  // Each band mapped across the disc from its populations (galaxy-light.ts).
  steps: { visible: "mapped", infrared: "mapped", ultraviolet: "mapped", xray: "mapped", radio: "mapped" },
  // Composite (XO17): several bands laid into one picture of the turned disc.
  composite: { "3d": true, true: true, chart: "The face-on chart is a diagram: turn it to 3D or True for Composite" },
};

/**
 * Your systems, the Local galaxy (V3 gaps 17, 18 and 39; LG1, parity F1 and F2): Chart is the map seen from above with
 * each system on its stalk; 3D turns it (above, tilted, edge-on, Free by dragging) with drop lines and a depth stretch;
 * True shows each star in its own colour and light against black; Wireframe is the same space as lines. HUD in every
 * style: the grid (square, hex or Traveller's sector hexes), the names and each star's arrow (Paths of motion); routes and the systems themselves always show.
 */
export const YOUR_SYSTEMS_CONTROLS: ViewControlsSpec = {
  styles: { chart: true, "3d": true, true: true, wireframe: true },
  flat: true,
  hud: true,
  hudDraws: ["names", "scale", "orbits"],
  grade: true,
};
