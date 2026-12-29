// Mission scenarios (track MS): the screen and its view. The shell spreads these into its registry and its screens;
// the count is ui-contract scenario.ts, and everything drawn lives in scenarios/.
import { mount, unmount } from "svelte";
import type { ScreenDoc, SystemScene, ViewModule } from "../../../ui-contract/src/index.ts";
import Scenarios from "./Scenarios.svelte";
import scenariosDoc from "../documents/scenarios.gm.json";

/** How many flights a plan takes (MS1). Read only. */
export const scenariosView: ViewModule = {
  id: "sse.view.scenarios",
  version: "0.1.0",
  tiers: ["text"],
  inputs: [],
  params: [],
  intents: [],
  mount(el, ctx, scene) {
    const props = $state({ ctx, scene });
    const c = mount(Scenarios, { target: el, props });
    return {
      update(s: SystemScene) {
        props.scene = s;
      },
      dispose() {
        void unmount(c);
      },
    };
  },
};

export const SCENARIO_VIEWS: readonly ViewModule[] = [scenariosView];
export const SCENARIO_SCREENS: readonly { value: string; label: string; doc: ScreenDoc }[] = [{ value: "scenarios", label: "Mission scenarios", doc: scenariosDoc as unknown as ScreenDoc }];
