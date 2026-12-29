// Builds the shaders True is likely to need next on a device of its own, away from the page (warm.ts asks, one piece at a
// time; warm-scenes.ts is what is drawn). Everything three.js does to write a shader happens here, so the page's own
// thread is never held, and the building itself is the browser's background kind (builds.ts), so no tab's drawing is.
import { createGpu } from "../gpu.ts";
import { surfaceLayer } from "../gpu-surface.ts";
import type { ClipmapTier } from "../ground-clipmap.ts";
import { buildsOf, buildsLater } from "./builds.ts";
import { openDevice } from "./device.ts";
import { groundScene, systemScene, WARM_PX, worldScene } from "./warm-scenes.ts";

export type WarmPiece = "system" | "world" | "globe" | "ground";
export interface WarmAsk {
  piece: WarmPiece;
  tier: ClipmapTier;
}
export interface WarmAnswer {
  piece: WarmPiece;
  /** False: this device cannot build in the background (or has no GPU), so nothing more is asked of it. */
  ok: boolean;
  ms: number;
}

/** Draws of one piece before it is given up: each waits for all that is being built, so a whole one takes a few. */
const MOST_DRAWS = 12;
const canvas = () => new OffscreenCanvas(WARM_PX, WARM_PX) as unknown as HTMLCanvasElement;
let gpu: ReturnType<typeof createGpu> | null = null;

async function until(draw: () => "drawn" | "bare" | "part" | "held", idle: () => Promise<void>): Promise<void> {
  for (let i = 0; i < MOST_DRAWS && draw() !== "drawn"; i++) await idle();
}

async function build(q: WarmAsk): Promise<boolean> {
  if (q.piece === "ground") {
    const d = await openDevice(canvas(), { logDepth: true });
    if (!d) return false;
    try {
      if (!buildsLater(d.renderer)) return false;
      d.renderer.setSize(WARM_PX, WARM_PX, false);
      const layer = surfaceLayer(d);
      const s = groundScene(q.tier);
      layer.setMeshes(s.meshes);
      layer.setGround(s.clip, s.march);
      layer.setStanding(s.standing);
      layer.setLander(s.lander);
      const builds = buildsOf(d.renderer);
      await until(() => layer.draw(s.frame), () => builds.idle());
      layer.dispose();
      return true;
    } finally {
      d.renderer.dispose();
    }
  }
  const g = await (gpu ??= createGpu(canvas()));
  if (!g || !g.builds.later) return false;
  const scene = q.piece === "system" ? systemScene() : worldScene(q.piece === "globe");
  await until(() => g.draw(scene, "whole"), () => g.builds.idle());
  return true;
}

self.onmessage = (ev: MessageEvent<WarmAsk>) => {
  const t = performance.now();
  void build(ev.data)
    .catch(() => false)
    .then((ok) => self.postMessage({ piece: ev.data.piece, ok, ms: Math.round(performance.now() - t) } satisfies WarmAnswer));
};
