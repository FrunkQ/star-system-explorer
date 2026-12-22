// Whether the frame is on a phone (track UF5; one render engine design 14.3 and 17.9): the one width every part of the
// frame folds at, read in one place, so the rail, the panel and the chips turn into sheets together. The style sheets
// say the same width (`max-width: 760px`).
export const PHONE_MEDIA = "(max-width: 760px)";

const query = typeof matchMedia === "function" ? matchMedia(PHONE_MEDIA) : null;
let on = $state(query?.matches ?? false);
query?.addEventListener("change", (e) => (on = e.matches));

/** True on a phone's width. Read it in a template or an effect: it changes when the screen is turned. */
export const onPhone = (): boolean => on;
