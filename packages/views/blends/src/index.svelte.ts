import { mount, unmount } from "svelte";
import type { ViewModule } from "../../../ui-contract/src/index.ts";
import Blends from "./Blends.svelte";

/**
 * The Workshop's Sensors screen (camera bar CB3): the viewer's own blends of light beside the built-in composite views,
 * and the maker for one. Kept for the campaign (made.ts, kind "blends"); presentation only, never the session.
 */
export const blends: ViewModule = {
  id: "sse.view.blends",
  version: "0.1.0",
  tiers: ["text"],
  inputs: [{ quantity_kinds: [] }],
  params: [],
  mount(el, ctx, scene) {
    const props = $state({ ctx, scene });
    const c = mount(Blends, { target: el, props });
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
