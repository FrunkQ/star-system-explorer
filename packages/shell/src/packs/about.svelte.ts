// "About this pack" (track PP): the screen and its view. The shell spreads these into its registry and its screens;
// everything else about a pack's pages lives in packs/. Which pack is in front is kept here, so the front page's
// "Read more" can open the screen on the pack it was pressed for.
import { mount, unmount } from "svelte";
import type { ScreenDoc, SystemScene, ViewModule } from "../../../ui-contract/src/index.ts";
import PackPages from "./PackPages.svelte";
import aboutDoc from "../documents/about-pack.gm.json";

/** The pack and page in front; null: the newest added pack that has pages, and its introduction. */
export const about = $state<{ pack: string | null; page: string | null }>({ pack: null, page: null });

/** A pack's pages, drawn from the app's own blocks. Read only: it writes nothing. */
export const packPagesView: ViewModule = {
  id: "sse.view.pack-pages",
  version: "0.1.0",
  tiers: ["text"],
  inputs: [],
  params: [],
  intents: [],
  mount(el, ctx, scene) {
    const props = $state({ ctx, scene });
    const c = mount(PackPages, { target: el, props });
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

export const ABOUT_PACK = "about-pack";
export const ABOUT_VIEWS: readonly ViewModule[] = [packPagesView];
export const ABOUT_SCREENS: readonly { value: string; label: string; doc: ScreenDoc }[] = [{ value: ABOUT_PACK, label: "About this pack", doc: aboutDoc as unknown as ScreenDoc }];
