// The one switch for our credit (US1): the small mark on a saved picture and the logo that opens Fill the screen. On
// until someone turns it off, and off stays off. A device choice, never universe state.
import { loadPref, savePref } from "../prefs.ts";

const KEY = "credit";
export const credit = $state({ on: loadPref(KEY) !== "off" });

export function setCredit(on: boolean): void {
  credit.on = on;
  savePref(KEY, on ? "on" : "off");
}
