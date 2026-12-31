import { mount, unmount } from "svelte";
import { portHost, type ViewModule } from "../../../ui-contract/src/index.ts";
import { SYSTEM_CHART_CONTROLS } from "./controls.ts";
import SystemChart from "./SystemChart.svelte";

export const systemChart: ViewModule = {
  id: "sse.view.system-chart",
  version: "0.1.0",
  tiers: ["canvas"],
  frame: true,
  // Chart is the flat log chart, seen from above; 3D turns (rule 12).
  controls: SYSTEM_CHART_CONTROLS,
  inputs: [{ event_kinds: ["authored.set"] }],
  params: [
    { name: "zoom", type: "number", default: 1, range: [0.5, 6], meaning: "Starting zoom of the radial scale.", promoted: true },
    { name: "centre_x", type: "number", default: 0.4, range: [0.2, 0.8], meaning: "Horizontal position of the star as a fraction of the chart width (wide screens)." },
    { name: "grid_step", type: "integer", default: 160, range: [40, 400], unit: "px", meaning: "Survey grid spacing." },
    { name: "grid_labels", type: "boolean", default: true, meaning: "Letter and number grid references along the edges." },
    { name: "labels", type: "enum", default: "all", options: ["all", "selected", "none"], meaning: "Which bodies carry place names.", promoted: true },
    { name: "unsurveyed_hatch", type: "boolean", default: true, meaning: "Hatch territory beyond the surveyed radius.", promoted: true },
  ],
  intents: [],
  mount(el, ctx, scene) {
    // The camera's port (step E): there from mount, joined to System 3D's stage while 3D is shown.
    const ph = portHost();
    const props = $state({ ctx, scene, params: ctx.params, onport: ph.attach });
    const c = mount(SystemChart, { target: el, props });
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
