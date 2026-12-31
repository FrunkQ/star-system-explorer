// How the campaign's old screens look on this page (ui-contract tube.ts): the shell sets it from the campaign, a players'
// screen from what it was sent, and everything that draws an old screen reads it here.
import { DEFAULT_OLD_SCREENS, tubeInks, type OldScreens } from "../../ui-contract/src/index.ts";

let now = $state.raw<OldScreens>(DEFAULT_OLD_SCREENS);
const inks = $derived(tubeInks(now));
export const oldScreens = {
  get now(): OldScreens {
    return now;
  },
  set now(s: OldScreens) {
    if (JSON.stringify(s) !== JSON.stringify(now)) now = s;
  },
  get inks() {
    return inks;
  },
  /** Drawn by the beam, with no raster: Vector and Colour vector. */
  get vector(): boolean {
    return now.kind !== "tube";
  },
};
