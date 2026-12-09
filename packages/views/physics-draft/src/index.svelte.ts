import { mount, unmount } from "svelte";
import type { ViewModule } from "../../../ui-contract/src/index.ts";
import DraftCard from "./DraftCard.svelte";

export const physicsDraft: ViewModule = {
  id: "sse.view.physics-draft",
  version: "0.2.0",
  tiers: ["text"],
  inputs: [{ quantity_kinds: [] }],
  params: [{ name: "show_closed", type: "boolean", default: true, group: "content", meaning: "List declined proposals under Closed.", promoted: true }],
  intents: [{ kind: "adopt_physics", meaning: "Adopt the draft, withdraw a set or undo the last: the campaign pack is built again from the adopted sets and loaded." }],
  mount(el, ctx, scene) {
    const props = $state({ ctx, scene, params: ctx.params });
    const c = mount(DraftCard, { target: el, props });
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
