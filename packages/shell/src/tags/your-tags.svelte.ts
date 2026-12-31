// "Your tags" (TG10): the Workshop screen and its view. The shell spreads these into its registry and its screens.
// Its own GM screen, as in the mock-up Alex said to build (30 Dec 2026): it raises the count of GM tools by one.
import { mount, unmount } from "svelte";
import type { ScreenDoc, SystemScene, ViewModule } from "../../../ui-contract/src/index.ts";
import tagsDoc from "../documents/tags.gm.json";
import YourTags from "./YourTags.svelte";

const mountTags: ViewModule["mount"] = (el, ctx, scene) => {
  const props = $state({ ctx, scene });
  const c = mount(YourTags, { target: el, props });
  return {
    update(s: SystemScene) {
      props.scene = s;
    },
    dispose() {
      void unmount(c);
    },
  };
};

export const TAG_VIEWS: readonly ViewModule[] = [{ id: "sse.view.your-tags", version: "0.1.0", tiers: ["text"], inputs: [], params: [], intents: [], mount: mountTags }];
export const TAG_SCREENS: readonly { value: string; label: string; doc: ScreenDoc }[] = [{ value: "tags", label: "Your tags", doc: tagsDoc as unknown as ScreenDoc }];
