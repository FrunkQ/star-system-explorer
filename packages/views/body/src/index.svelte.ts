import { mount, unmount } from "svelte";
import { portHost, type PlayerContext, type PlayerScene, type ViewModule } from "../../../ui-contract/src/index.ts";
import { BODY_CONTROLS, bodyControlsFor } from "./controls.ts";
import { SHIPPED_RECIPES } from "../../../renderer/src/recipes.ts";
import Body from "./Body.svelte";
import PlayerOrbit from "./PlayerOrbit.svelte";

/**
 * Body view (V6, handoff 8.2), the World level in the one frame (UF3): the selected world as a globe drawn from its S1
 * surface tiles, filling the frame's picture, with the world's card and the globe's own sections in the info panel. The
 * globe is a render recipe (R1, packages/renderer): "gpu-basic" draws it on the GPU (WebGPU, else WebGL2), "canvas" on
 * a 2D canvas, "text" in words. The governor steps quality down when frames miss the budget, and the quality badge says
 * what it did. The Cutaway of its layers is a way of looking in the level's list.
 */
export const body: ViewModule = {
  id: "sse.view.body",
  version: "0.2.0",
  tiers: ["text", "canvas", "gpu-basic"],
  controls: BODY_CONTROLS,
  controlsFor: bodyControlsFor,
  // The one frame (UF3): the globe fills the picture, the card is the info panel, the words and scale are the frame's.
  frame: true,
  inputs: [{ event_kinds: ["authored.set", "adopt.v3", "adopt.formation", "time.aged"] }],
  params: [
    { name: "size_px", type: "number", default: 320, range: [160, 640], unit: "px", meaning: "Globe diameter on screen until the frame's picture is measured (then the globe fills it).", cost: "medium", group: "look" },
    { name: "recipe", type: "enum", default: "survey-relief", options: SHIPPED_RECIPES.map((r) => r.id), meaning: "The render recipe that draws the globe (packages/renderer/src/recipes). A recipe without the tier in use hands over to one of its family that has it.", promoted: true, group: "look" },
    { name: "tier", type: "enum", default: "auto", options: ["auto", "gpu-high", "gpu-basic", "canvas", "text"], meaning: "Where the globe is drawn: auto lets this device choose; gpu-high is the richest GPU tier (chosen by itself only with WebGPU); gpu-basic uses WebGPU or WebGL2; canvas a 2D canvas; text words only.", cost_options: { "gpu-high": "heavy", "gpu-basic": "medium", canvas: "light" }, group: "behaviour" },
    { name: "relief", type: "number", default: 0.5, range: [0, 1], meaning: "The recipe's Relief knob: how strongly the land's shape shows.", promoted: true, group: "look" },
    { name: "detail", type: "number", default: 0.5, range: [0, 1], meaning: "The recipe's Detail knob (mesh fineness on the GPU, contour spacing on a contour sheet).", cost: "medium", group: "look" },
    { name: "budget_ms", type: "number", default: 33.3, range: [8, 200], unit: "ms", meaning: "Frame budget the governor holds (33 ms is 30 frames a second).", group: "behaviour" },
    { name: "governor", type: "boolean", default: true, meaning: "Step quality down when frames miss the budget, and back up when they fit again.", group: "behaviour" },
    { name: "spin", type: "boolean", default: false, meaning: "Turn the globe slowly (a presentation drift, not the world's real rotation).", cost: "medium", group: "behaviour" },
  ],
  intents: [],
  mount(el, ctx, scene) {
    // The camera's port (step E): the globe's, once the view is made.
    const ph = portHost();
    const props = $state({ ctx, scene, params: ctx.params, onport: ph.attach });
    const c = mount(Body, { target: el, props });
    return {
      port: ph.port,
      update(s) {
        props.scene = s;
      },
      dispose() {
        ph.attach(null);
        void unmount(c);
      },
    };
  },
};

/**
 * In orbit, on a player's screen (landing run-through LR4): the world the GM's send names, turning below, from this
 * seat's own kernel (its six map tiles, granted for that world alone). The world's own globe path, true colour, spin
 * on, no cutaway and no controls. Players watch.
 */
export const playerBody: ViewModule<PlayerScene, PlayerContext> = {
  id: "sse.view.body",
  version: "0.2.0",
  scene: "player",
  box: "fill",
  tiers: ["canvas", "gpu-basic"],
  inputs: [{ addresses: [], quantity_kinds: [] }],
  // One settings schema per view id: the GM's; a seat reads only tier and spin.
  params: body.params,
  mount(el, ctx, scene) {
    const props = $state({ ctx, scene, params: ctx.params });
    const c = mount(PlayerOrbit, { target: el, props });
    return {
      update(s) {
        props.scene = s;
      },
      dispose() {
        void unmount(c);
      },
    };
  },
};
