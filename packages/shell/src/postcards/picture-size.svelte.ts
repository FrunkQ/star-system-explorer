// The sizes a picture is saved at (US3): the postcard's own square, or wide for a film, a slide or a video. The one last
// chosen is kept on the device. A device choice, never universe state.
import { loadPref, savePref } from "../prefs.ts";
import type { StillSize } from "./still.ts";

export interface PictureSize {
  id: string;
  label: string;
  /** Null: the picture on the card, as it is. */
  size: StillSize | null;
}
export const PICTURE_SIZES: readonly PictureSize[] = [
  { id: "square", label: "Square", size: null },
  { id: "wide", label: "Wide, 1920 × 1080", size: { width: 1920, height: 1080 } },
  { id: "4k", label: "Wide 4K, 3840 × 2160", size: { width: 3840, height: 2160, ratio: 2 } },
];

const KEY = "picture-size";
const kept = loadPref(KEY);
export const pictureSize = $state({ id: PICTURE_SIZES.some((s) => s.id === kept) ? kept! : "square" });
export const sizeNow = (): PictureSize => PICTURE_SIZES.find((s) => s.id === pictureSize.id) ?? PICTURE_SIZES[0]!;
export function setPictureSize(id: string): void {
  pictureSize.id = id;
  savePref(KEY, id);
}
