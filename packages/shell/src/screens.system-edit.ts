// The system edit screen (world histories design 2G, WH8): the system stood on end with its star's lines, adding worlds
// and changing the star. The shell spreads these lists into its registry and its screens; everything else about them
// lives here, so threads never edit the same lines.
import type { ScreenDoc, ViewModule } from "../../ui-contract/src/index.ts";
import { systemEdit } from "../../views/system-edit/src/index.ts";
import systemEditDoc from "./documents/system-edit.gm.json";

/** GM view modules for the system edit screen. */
export const SYSTEM_EDIT_VIEWS: readonly ViewModule[] = [systemEdit];

/** Edit the system (Edit desk): the strip, the star and New world. */
export const SYSTEM_EDIT_SCREENS: readonly { value: string; label: string; doc: ScreenDoc }[] = [{ value: "system-edit", label: "Edit the system", doc: systemEditDoc as unknown as ScreenDoc }];
