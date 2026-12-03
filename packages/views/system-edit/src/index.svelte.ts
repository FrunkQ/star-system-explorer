import { mount, unmount } from "svelte";
import type { ViewModule } from "../../../ui-contract/src/index.ts";
import SystemEdit from "./SystemEdit.svelte";

/**
 * The system edit screen (world histories design 2E and 2G, track WH): populate a system and add new things close
 * enough. Down one side the system stands on end, star at the top and worlds outward with the star's lines as ticks;
 * pressing an entry opens its page (the star on its HR diagram, a world, a new world, a new construct). Placing
 * exactly stays with the chart (drag along the orbit) and the object's card (typed figures): this screen hands over.
 */
export const systemEdit: ViewModule = {
  id: "sse.view.system-edit",
  version: "0.1.0",
  tiers: ["gpu-basic", "canvas"],
  inputs: [{ addresses: [], quantity_kinds: [] }],
  params: [],
  intents: [],
  mount(el, ctx, scene) {
    const props = $state({ ctx, scene });
    const c = mount(SystemEdit, { target: el, props });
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
