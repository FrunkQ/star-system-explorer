// The view from inside a giant as the card draws it (CD1), for the pages that paint it: opened once, off the page, and
// drawn onto a canvas the page lays its own things over. Where the card is not for it (a phone, a 2D canvas chosen, the
// Light tier, no card, WebGL2, which draws the march wrongly through Direct3D) there is none, and the page draws the same view by hand (from-here.ts `drawInside`).
import type { FromHere, InsideView } from "./from-here.ts";
import { deviceCaps, deviceSpeed, heat, isPhone, quality } from "./device.ts";
import { VOLUME_TIERS, type VolumeTier } from "./gpu-cloud-volume.ts";
import { createInsideClouds } from "./gpu-inside-clouds.ts";
import { LIBRARY } from "./passes.ts";
import { place } from "./probe.ts";
import { LAND_TRUE } from "./recipes.ts";
import { buildsOf } from "./stage/builds.ts";
import { openWorkDevice } from "./stage/device.ts";

/** A picture at rest is the mean of this many looks. */
export const INSIDE_LOOKS = 8;
/** A card that takes longer than this over a moving picture, by the middle of this many, takes the next step down, ms. */
const SLOW_MS = 30;
const JUDGED = 7;

export interface InsideAsk {
  fh: FromHere;
  p_bar: number;
  mu0: number;
  view: InsideView;
  width: number;
  height: number;
  /** 0 while anything moves; then 1, 2 and on: the looks a resting picture is averaged from. */
  look: number;
}

export interface InsidePicture {
  /** The view on a canvas that is good until the next asked for; null until its shaders are built, or once it has proved too slow here. */
  draw(a: InsideAsk): HTMLCanvasElement | null;
  /** Resolves once it can be drawn. */
  ready(a: InsideAsk): Promise<void>;
  dispose(): void;
}

/** The step of cloud this device starts at, by the rule the landings use; null: drawn by hand. */
async function tierHere(backend: "webgpu" | "webgl2", pixels: number): Promise<VolumeTier | null> {
  const caps = await deviceCaps();
  const probe = await deviceSpeed({ ...caps, backend });
  const { tier } = place({ caps: { backend, compute: backend === "webgpu" && !!caps.compute }, probe, pixels, recipe: LAND_TRUE, library: LIBRARY, choice: quality(), heat_ceiling: heat.ceiling });
  return tier === "gpu-ultra" || tier === "gpu-high" ? VOLUME_TIERS.full : null;
}

/** Opens it, or null where it is drawn by hand. `onready`: its shaders are built, or it has changed its step: draw again. */
export async function openInsidePicture(onready: () => void = () => undefined, pixels = 1280 * 720): Promise<InsidePicture | null> {
  const choice = quality();
  if (choice === "canvas" || choice === "light" || isPhone()) return null;
  // Software draws it only when the person asked for the whole picture.
  const d = await openWorkDevice({ hardware: choice === "auto" });
  if (d?.backend !== "webgpu") return void d?.renderer.dispose(), null;
  let tier = await tierHere(d.backend, pixels).catch(() => null);
  if (!tier) return void d.renderer.dispose(), null;
  const { renderer } = d;
  renderer.setPixelRatio(1);
  renderer.toneMapping = 0;
  renderer.outputColorSpace = "srgb-linear";
  const clouds = createInsideClouds();
  const builds = buildsOf(renderer);
  let disposed = false;
  const off = builds.onready(() => !disposed && !builds.pending && onready());
  const mean = document.createElement("canvas");
  const g = mean.getContext("2d")!;
  let [w, h] = [0, 0];
  let took: number[] = [];
  let timing = false;
  /** How long the card was over the picture just handed to it. */
  const time = async (): Promise<void> => {
    timing = true;
    const t0 = performance.now();
    const b = renderer.backend as unknown as { gl?: WebGL2RenderingContext; device?: { queue: { onSubmittedWorkDone(): Promise<void> } } };
    if (b.device) await b.device.queue.onSubmittedWorkDone();
    else if (b.gl) {
      const sync = b.gl.fenceSync(b.gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      b.gl.flush();
      while (sync && !disposed && b.gl.getSyncParameter(sync, b.gl.SYNC_STATUS) !== b.gl.SIGNALED) await new Promise((r) => setTimeout(r, 2));
      if (sync) b.gl.deleteSync(sync);
    }
    timing = false;
    if (disposed || choice !== "auto") return;
    took.push(performance.now() - t0);
    if (took.length < JUDGED) return;
    const middle = took.sort((a, c) => a - c)[JUDGED >> 1]!;
    took = [];
    if (middle <= SLOW_MS) return;
    tier = tier === VOLUME_TIERS.full ? VOLUME_TIERS.some : null;
    onready();
  };
  const one = (a: InsideAsk): boolean => {
    if (!tier) return false;
    if (w !== a.width || h !== a.height) renderer.setSize((w = a.width), (h = a.height), false);
    clouds.column(a.fh, a.p_bar, a.mu0, a.view.exposure);
    return clouds.draw(renderer, a.view, w, h, tier, a.look || undefined);
  };
  return {
    draw(a) {
      if (disposed || !one(a)) return null;
      if (a.look === 0 && !timing) void time().catch(() => undefined);
      const other = mean.width !== w || mean.height !== h;
      if (a.look <= 1 || other) {
        if (other) [mean.width, mean.height] = [w, h];
        g.globalAlpha = 1;
      } else g.globalAlpha = 1 / a.look;
      g.drawImage(renderer.domElement, 0, 0);
      return mean;
    },
    async ready(a) {
      while (!disposed && tier && !one(a)) await builds.idle().then(() => new Promise((r) => setTimeout(r, 0)));
    },
    dispose() {
      disposed = true;
      off();
      clouds.dispose();
      renderer.dispose();
    },
  };
}
