// "About this pack" (track PP): the screen and its view. The shell spreads these into its registry and its screens;
// everything else about a pack's pages lives in packs/. Which pack is in front is kept here, so the `about_pack`
// command (the front page's "Read more") can open the screen on the pack it was pressed for.
// Its own screen, not a part of Packs: tried there 28 Dec 2026, the card area lies under the pack stack's own side
// panel. A GM-only screen raises the count in tests/ui/players-reach-ledger.json by one, which is Alex's to allow.
import { mount, unmount } from "svelte";
import type { ScreenDoc, SystemScene, ViewModule } from "../../../ui-contract/src/index.ts";
import aboutDoc from "../documents/about-pack.gm.json";
import PackPages from "./PackPages.svelte";

/** The pack and page in front; null: the newest added pack that has pages, and its introduction. `start`: it was opened
 * from the front page, so its way back is the front page. */
export const about = $state<{ pack: string | null; page: string | null; start: boolean }>({ pack: null, page: null, start: false });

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

/** The screen the view is on. */
export const ABOUT_SCREEN = "about-pack";
export const ABOUT_VIEWS: readonly ViewModule[] = [packPagesView];
export const ABOUT_SCREENS: readonly { value: string; label: string; doc: ScreenDoc }[] = [{ value: ABOUT_SCREEN, label: "About this pack", doc: aboutDoc as unknown as ScreenDoc }];
