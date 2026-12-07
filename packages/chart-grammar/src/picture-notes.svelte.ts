// Picture notes (7 Dec 2026, Alex: "this debug clutter - will it go eventually"). Every 3D picture's honest notes on
// how it was drawn (the scale, the GPU, rings, aurorae, the star's glare, the clock) fold behind one press instead of
// covering the picture. This is the one device choice that keeps them open on every picture; it is remembered on this
// device, like the other conveniences in shell/src/prefs.ts, under the same "sse4." prefix (so Reset settings clears it).
const KEY = "sse4.picture.notes";

function read(): boolean {
  try {
    return globalThis.localStorage?.getItem(KEY) === "always";
  } catch {
    return false;
  }
}

/** Whether every picture's notes stay open (true), or wait for a press on "About this picture" (false, the default). */
export const pictureNotes = $state({ always: read() });

export function setNotesAlways(on: boolean): void {
  pictureNotes.always = on;
  try {
    if (on) globalThis.localStorage?.setItem(KEY, "always");
    else globalThis.localStorage?.removeItem(KEY);
  } catch {
    /* private window or blocked storage: the choice holds for this visit only */
  }
}
