// The made-up kind on the real maker, desk, workspace and command door, over a pack stack held in memory: what
// tests/ui/making.e2e.mjs drives. No shipped kind is needed, and none is tied to the test.
import "@fontsource/newsreader/600.css";
import "@fontsource/ibm-plex-sans/400.css";
import { mount } from "svelte";
import { themeCss } from "../../../packages/skins/chart-room/src/index.ts";
import Bench from "./Bench.svelte";

document.documentElement.style.cssText = themeCss("chart-room");
document.body.style.cssText = "margin:0;background:var(--sse-ground)";
mount(Bench, { target: document.getElementById("app")! });
