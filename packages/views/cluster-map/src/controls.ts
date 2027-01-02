import type { ViewControlsSpec } from "../../../ui-contract/src/index.ts";

/**
 * Galaxies nearby in the one frame (UF2): a sphere of space centred on our galaxy, every galaxy the kernel's sky knows
 * within the reach at its real place. Chart is laid in space (one render engine design 18.10): seen from Above it is
 * the flat page, turned (Tilted, Edge-on, Free by dragging) it is the old 3D. True draws each galaxy in its own light
 * (GZ5 part 2); Wireframe draws the same sphere as lines in the shared Wireframe looks (LG1). HUD: the names, the disc's
 * plane with the stalks, the dark haloes, the group's edge and the web's threads (Grid and scale rings), and our
 * satellites' orbits, their streams and the bound pairs (Paths of motion). The halo-by-halo catalogue of one cell is
 * its own screen in the level's list (HALO_CELLS_CONTROLS).
 */
export const CLUSTER_CONTROLS: ViewControlsSpec = {
  styles: { chart: true, true: true, wireframe: true },
  flat: true,
  chartTurns: true,
  seen: { above: true, tilted: true, edge: true, free: true },
  scale: { readable: true, real: true },
  hud: true,
  hudDraws: ["names", "scale", "orbits"],
  hudWhy: { places: "Your places are not marked among the galaxies nearby yet" },
  grade: true,
};

/** The halo cells: one cube of the web, its haloes seen from above as a catalogue, with the mass function. A page. */
export const HALO_CELLS_CONTROLS: ViewControlsSpec = {
  styles: { chart: true, "3d": "Galaxies nearby turns the galaxies round home", true: "Galaxies nearby draws them in True", wireframe: "Galaxies nearby draws them in Wireframe" },
  flat: true,
  hud: "The catalogue always shows its haloes and their names",
};
