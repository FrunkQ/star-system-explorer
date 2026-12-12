// The Workshop's Sensors screen (camera bar CB3). The shell spreads these lists into its registry and its screens;
// everything else about them lives here, so threads never edit the same lines.
import type { ScreenDoc, ViewModule } from "../../ui-contract/src/index.ts";
import { blends } from "../../views/blends/src/index.ts";
import blendsDoc from "./documents/blends.gm.json";

/** The id the shell knows the Sensors screen by (the `blend` command opens it). */
export const BLENDS_SCREEN = "blends";
/** GM view modules for the Sensors screen. */
export const BLEND_VIEWS: readonly ViewModule[] = [blends];
/** The Sensors screen (Workshop): the viewer's own blends of light and the maker. */
export const BLEND_SCREENS: readonly { value: string; label: string; doc: ScreenDoc }[] = [{ value: BLENDS_SCREEN, label: "Sensors", doc: blendsDoc as unknown as ScreenDoc }];
