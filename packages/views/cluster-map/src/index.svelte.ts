import { mount, unmount } from "svelte";
import { portHost, type ViewModule } from "../../../ui-contract/src/index.ts";
import { CLUSTER_CONTROLS, HALO_CELLS_CONTROLS } from "./controls.ts";
import ClusterMap from "./ClusterMap.svelte";
import HaloCells from "./HaloCells.svelte";

/**
 * Galaxies nearby (grand zoom GZ5 and GZ6; in the one frame since UF2): a sphere of space centred on our own galaxy,
 * every galaxy the kernel's sky knows within the group or the neighbourhood at its real place, drawn by its own facts;
 * our satellites on their orbits, played on the frame's time bar. Pick a galaxy for its card; "Chart this galaxy" opens
 * it in the galaxy chart. Read only.
 */
export const clusterMap: ViewModule = {
  id: "sse.view.cluster-map",
  version: "0.2.0",
  tiers: ["text", "canvas"],
  controls: CLUSTER_CONTROLS,
  // The one frame (UF2): the galaxies round home fill the stage, the card is the info panel, time is the frame's.
  frame: true,
  inputs: [{ event_kinds: [] }],
  params: [
    { name: "place", type: "string", default: "", meaning: "A galaxy's halo address to open with it picked; from a link on the place line.", group: "content" },
  ],
  intents: [],
  mount(el, ctx, scene) {
    // The camera's port: there from mount, joined to True's picture while it is drawn.
    const ph = portHost();
    const props = $state({ ctx, scene, params: ctx.params, onport: ph.attach });
    const c = mount(ClusterMap, { target: el, props });
    return {
      port: ph.port,
      update(s) {
        props.scene = s;
      },
      dispose() {
        ph.attach(null);
        void unmount(c);
      },
    };
  },
};

/**
 * The halo cells (V9, galaxy design 2 and 4): one halo cell of the universe (8 Mpc a side at pack defaults), its
 * galaxies' dark-matter haloes drawn by the kernel's `halo_cell` (G2) on the cosmic web through the cell, with the
 * mass function they came from. Pick a galaxy to read its history; "Chart this galaxy" opens it in the galaxy chart;
 * on the Edit desk, "Make this home". A page in the Galaxies nearby level's list. Read only but for Make this home.
 */
export const haloCells: ViewModule = {
  id: "sse.view.halo-cells",
  version: "0.1.0",
  tiers: ["text", "canvas"],
  controls: HALO_CELLS_CONTROLS,
  inputs: [{ event_kinds: [] }],
  params: [
    { name: "min_mass", type: "enum", default: "1e10", options: ["1e10", "1e11", "1e12"], meaning: "Smallest halo shown, solar masses.", promoted: true, group: "content" },
    { name: "place", type: "string", default: "", meaning: "The cell to open on (cell:x.y.z), or a galaxy's halo address to open with it picked; from a link on the place line.", group: "content" },
    { name: "web", type: "boolean", default: true, meaning: "Draw the cosmic web through the cell's middle behind the haloes.", group: "look", cost: "medium" },
  ],
  intents: [],
  mount(el, ctx, scene) {
    const props = $state({ ctx, scene, params: ctx.params });
    const c = mount(HaloCells, { target: el, props });
    return {
      update(s) {
        props.scene = s;
      },
      dispose() {
        void unmount(c);
      },
    };
  },
};
