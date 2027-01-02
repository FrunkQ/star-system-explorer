// VE2: a world's volcanoes on a globe of its own (the card's, TrueGlobe.svelte, and the World level's, Body.svelte): the
// one store's facts (true-store.ts `readEruptions`) at the date in view, drawn through the one True door as the system's
// picture draws them.
import { eruptionDraw, type TrueBody } from "../../../renderer/src/index.ts";
import { seenSecond, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";
import { daylightAt, fromSystemScene } from "../../system-3d/src/bodies.ts";
import { readEruptions, trueAirs, trueEruptions, trueSurfaces } from "./true-store.ts";

/**
 * Ask for a world's volcanoes at the date in view, once its ground is read (by the store, or `grounded`: by the view
 * that asks); what comes is told by `onTrue`.
 */
export function wantEruptions(ctx: ViewContext, system: string, address: string, grounded = false): void {
  const key = `${system}|${address}`;
  const ground = trueSurfaces.get(key);
  // A giant has no ground to erupt through.
  if (!(grounded || (ground && typeof ground !== "string")) || trueAirs.get(key)?.flow) return;
  void readEruptions(ctx, system, address, Number(seenSecond(ctx.workspace)));
}

/** A world's volcanoes as its globe wears them, or null. */
export function eruptionsWorn(scene: SystemScene, address: string): TrueBody["eruptions"] {
  const f = trueEruptions.get(`${scene.system}|${address}`);
  if (!f) return null;
  const bodies = fromSystemScene(scene, () => null as never);
  const b = bodies.find((x) => x.id === address);
  return b?.radius_m ? { draw: eruptionDraw(f, { radius_m: b.radius_m, at_s: f.at_s % 1e9, star: daylightAt(bodies, b), ground_k: b.t_k ?? 0 }) } : null;
}
