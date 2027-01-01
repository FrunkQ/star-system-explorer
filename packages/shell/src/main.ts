import "@fontsource/newsreader/400.css";
import "@fontsource/newsreader/400-italic.css";
import "@fontsource/newsreader/600.css";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import { mount } from "svelte";
import App from "./App.svelte";
import { tactileDialogs } from "../../chart-grammar/src/motion.ts";
import { pictureTime } from "../../ui-contract/src/index.ts";
import { heardNow } from "../../sound/src/here.ts";
import { prepareTrueWhenQuiet } from "../../renderer/src/stage/warm-page.ts";

mount(App, { target: document.getElementById("app")! });
tactileDialogs();
prepareTrueWhenQuiet();

// Scripts that film the screen (the Grand Zoom, a test that needs an exact frame) hold and step the one picture time
// here (CLK4): `ssePictureTime.hold()`, then `await ssePictureTime.step(1000 / 60)` and a capture, again and again.
// The screen command door (DR3) is to carry these as commands; this is the one handle until it does.
(globalThis as { ssePictureTime?: unknown }).ssePictureTime = pictureTime;
// And what is heard at the picture on the screen, as plain figures: a film's soundtrack is made from these (FS2, scripts/trailer/film-sound.mjs).
(globalThis as { sseHeard?: unknown }).sseHeard = heardNow;
