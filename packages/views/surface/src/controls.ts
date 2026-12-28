import type { ViewControlsSpec } from "../../../ui-contract/src/index.ts";

const AIDS_LATER = "The Aids are drawn in the scene's own light: they come with the views from inside a giant (FH10 to FH12)";

/**
 * The Ground level in the one frame (UF4; surfaces design 4.1, one render engine design 18.9, 18.10, 19.3, 21.5).
 * Choosing where to land is always on the world's map. On the way down and on the ground, Chart draws the ground as a
 * diagram (the chart's colours, shaded, with contour lines; the contour map itself comes with UR7), True is the ground
 * in its own light under its own sky, Wireframe the kernel's mesh itself. Chart is laid in space (`chartTurns`): no
 * 3D entry, a choice kept as 3D is Chart. Down at eye height the view is your own, so it is always Free. The ground is
 * always drawn at its true size.
 *
 * HUD, one tick over every style: Names (landmarks near enough, with their range and bearing), Grid and scale rings (the
 * compass, the range from the site and to the horizon), Landing (the descent's clock, height, speed and log, and the
 * touchdown's verdict), Outside (the air's pressure and temperature, the wind and sea), Depth (height above the ground,
 * or how far down a cave; in the Depths, below the one bar level), and on the way down Trajectory (gates along the path
 * ahead) and Horizon. Every other element of 19.3's Ground column says
 * where it is or what it waits for.
 */
export const SURFACE_CONTROLS: ViewControlsSpec = {
  styles: { chart: true, true: true, wireframe: true },
  chartTurns: true,
  wireDetail: true,
  seen: { free: true, above: "On the ground the view is your own: drag to look about", tilted: "On the ground the view is your own: drag to look about", edge: "On the ground the view is your own: drag to look about" },
  scale: { real: true, readable: "The ground is always drawn at its true size" },
  hud: true,
  hudDraws: ["names", "scale", "trajectory", "horizon", "landing", "outside", "depth"],
  hudWhy: {
    places: "Your places here are marked on the map on the ground (Map)",
    unsurveyed: "Unsurveyed ground is not marked on the ground yet",
    tracks: "Craft in flight are drawn In space until craft join the one stage (UR8); the lander's own descent is under Landing",
    flight: "The followed craft's figures are drawn In space until craft join the one stage (UR8); the lander's are under Landing",
    why: "The followed craft's figures are drawn In space until craft join the one stage (UR8)",
    hull: "A hull's margins come with a followed craft, from the flight door's dive course",
    "range-markers": AIDS_LATER,
    "colour-card": AIDS_LATER,
    "light-meter": AIDS_LATER,
    listen: "Sound comes with the audioscope, its own chip on the frame's line once it is built",
  },
  bands: { visible: true, infrared: "The ground is drawn in visible light for now", ultraviolet: "The ground is drawn in visible light for now", xray: "The ground is drawn in visible light for now", radio: "The ground is drawn in visible light for now", mag: "The field at the ground is not drawn yet: the Globe's Mag shows the world's field" },
  steps: { visible: "full" },
};
