import { mount, unmount } from "svelte";
import { portHost, type ViewModule } from "../../../ui-contract/src/index.ts";
import { GALAXY_CONTROLS, YOUR_SYSTEMS_CONTROLS } from "./controls.ts";
import GalaxyChart from "./GalaxyChart.svelte";
import YourSystems from "./YourSystems.svelte";

/**
 * The galaxy chart (U6, galaxy design 11): one galaxy grown from the
 * universe's seed by the kernel's `galaxy_chart` (G1 to G4). Face-on, with
 * its rings shaded by a chosen layer (metals, heavy metals, stars,
 * supernovae), the arm crests and the green band at the chosen time, the
 * history curves on cosmic time with the epochs, and for a picked ring its
 * ledger: what died there and what conditions are like. Read only.
 */
export const galaxyChart: ViewModule = {
  id: "sse.view.galaxy-chart",
  version: "0.1.0",
  tiers: ["text", "canvas", "gpu-basic", "gpu-high"],
  controls: GALAXY_CONTROLS,
  // The one frame (UF1): the disc fills the stage, the card is the info panel, time is the frame's time bar.
  frame: true,
  inputs: [{ event_kinds: [] }],
  params: [
    { name: "halo", type: "enum", default: "home", options: ["home", "dwarf", "milky-way-like", "group"], meaning: "Which galaxy to chart first: our own (the universe's home galaxy, one of the cosmic web's), or a reference galaxy, the median halo of 1e11, 1e12 or 1e13 solar masses grown from the universe's seed.", promoted: true, group: "content" },
    { name: "place", type: "string", default: "", meaning: "The galaxy to open on: a reference halo's key or a catalogued halo's address; from a link on the place line.", group: "content" },
    { name: "layer", type: "enum", default: "metals", options: ["metals", "heavy", "stars", "supernovae"], meaning: "What the rings are shaded by.", promoted: true, group: "look" },
  ],
  intents: [],
  mount(el, ctx, scene) {
    // The turned disc's camera port (step E), handed up when 3D or True is showing.
    const ph = portHost();
    const props = $state({ ctx, scene, params: ctx.params, onport: ph.attach });
    const c = mount(GalaxyChart, { target: el, props });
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
 * Your systems (V3 gaps 17 and 39, U6 part 2b part 1): the campaign's systems on one map, each where its own data
 * puts it, with a GM-only hover saying what it holds; a press opens the system. Read only.
 */
export const yourSystems: ViewModule = {
  id: "sse.view.your-systems",
  version: "0.1.0",
  tiers: ["text", "canvas", "gpu-basic", "gpu-high"],
  controls: YOUR_SYSTEMS_CONTROLS,
  // The one frame (GZ18): the map fills the stage, the card is the info panel, the clock is the campaign's.
  frame: true,
  inputs: [{ event_kinds: [] }],
  params: [],
  intents: [],
  mount(el, ctx, scene) {
    // True's camera port, handed up while its picture is drawn.
    const ph = portHost();
    const props = $state({ ctx, scene, params: ctx.params, onport: ph.attach });
    const c = mount(YourSystems, { target: el, props });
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
