import { type ViewControlsSpec } from "../../../ui-contract/src/index.ts";

/**
 * The system chart's view controls (rule 12): Chart is the flat log chart seen from above; 3D turns; True (V10a) is
 * the 3D frame with each world in its own surface, lit by its star. Scale: Readable or Real (3D and True; the flat chart
 * is always Readable, and choosing Real turns it into 3D). HUD in every style: scale rings, orbit lines, names and
 * outlines over the bodies, or the bodies alone, like a photograph; its elements (TV6) are the flight HUD's ticks: ships'
 * tracks, the followed ship's flight figures and their "Why?". Band: each mark painted by its light in that band
 * (the light recipes); Mag draws each world's magnetosphere round it in 3D and True (V10e). Composite (XO17) lays
 * several bands into one picture in 3D and True. Wireframe (WF2) is the 3D frame drawn in the viewer's Wireframe look
 * (wire-look.ts): worlds as faceted globes, orbits as lines.
 */
export const SYSTEM_CHART_CONTROLS: ViewControlsSpec = { styles: { chart: true, "3d": true, true: true, wireframe: true }, flat: true, scale: { readable: true, real: true }, hud: true, hudDraws: ["names", "scale", "orbits", "belts", "asteroids", "comets", "every-comet", "unsurveyed", "tracks", "flight", "why"], bands: { visible: true, infrared: true, ultraviolet: true, xray: true, radio: true, mag: true }, composite: { "3d": true, true: true, chart: "The flat chart paints its marks in one band: turn it to 3D or True for Composite" }, grade: true, long: true, sky: true, steps: { visible: "full", infrared: "whole-body", ultraviolet: "whole-body", xray: "mapped", radio: "whole-body", mag: "mapped" } };

/**
 * The same system in 3D on a player's screen (UF5): the plain and the Wireframe frame, by the sizes and distances the
 * table knows. The part turns True on where its page has the system from its own kernel (PlayerSystem3D).
 */
export const SEAT_SYSTEM_CONTROLS: ViewControlsSpec = {
  styles: { chart: "The flat chart is its own part on a player's screen", "3d": true, true: "True is not drawn on this screen", wireframe: true },
  scale: { readable: true, real: true },
  hud: true,
  hudDraws: ["belts", "asteroids", "comets"],
};
