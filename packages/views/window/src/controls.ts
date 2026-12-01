import { WHY_WIREFRAME_LATER, type ViewControlsSpec } from "../../../ui-contract/src/index.ts";

const REAL_SKY = "The window shows the real sky: True draws it";

/** The Window's view controls (rule 12): the real sky, drawn in True (a flat map of it for now). HUD: off leaves the lights alone, without the
 * ecliptic or names (the table below still names them). */
export const WINDOW_CONTROLS: ViewControlsSpec = {
  // The sky through the window is a picture of real light, so it is drawn in True, where the Lens is (Alex, 1 Dec 2026).
  styles: { chart: REAL_SKY, "3d": REAL_SKY, true: true, wireframe: WHY_WIREFRAME_LATER },
  hud: { true: true },
  // The stars beyond are read in V and Ks (sky_from_here): Visible in the stars' actual colour, Infrared as Ks.
  bands: { visible: true, infrared: true },
  steps: { visible: "full", infrared: "full" },
};
