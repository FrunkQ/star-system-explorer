// The air inside a giant as the card draws it, one layer of whatever stage it is handed to: the shared picture's (UR7c),
// or a postcard's (inside-picture.ts). Two ways of drawing it, by what the device is up to:
//
// 1. Cloud with depth (CD1, gpu-inside-clouds.ts): WebGPU alone, as WebGL2 draws the march wrongly through Direct3D, and
//    where a landing's clouds have depth too. Full, then fewer looks, should the card turn out slow.
// 2. The flat decks (UR7c, gpu-inside-air.ts): everywhere else, and until the first one's shaders are built.
//
// With no card at all the page draws the flat decks by hand (from-here.ts `drawInside`).
import type { WebGPURenderer } from "three/webgpu";
import { INSIDE_LOOKS, type FromHere, type InsideView, type SkyTable } from "./from-here.ts";
import { deviceCaps, deviceSpeed, heat, isPhone, quality } from "./device.ts";
import { VOLUME_TIERS, type VolumeTier } from "./gpu-cloud-volume.ts";
import { createInsideAirGpu } from "./gpu-inside-air.ts";
import { createInsideClouds, type InsideClouds } from "./gpu-inside-clouds.ts";
import { LIBRARY } from "./passes.ts";
import { place } from "./probe.ts";
import { LAND_TRUE } from "./recipes.ts";

/** A card that takes longer than this over a moving picture, by the middle of this many, takes the next step down, ms. */
const SLOW_MS = 30;
const JUDGED = 7;

/** The step of cloud this device starts at, by the rule the landings use; null: the flat decks. */
export async function insideTier(backend: "webgpu" | "webgl2", pixels = 1280 * 720): Promise<VolumeTier | null> {
  const choice = quality();
  if (backend !== "webgpu" || choice === "canvas" || choice === "light" || isPhone()) return null;
  const caps = await deviceCaps();
  const probe = await deviceSpeed({ ...caps, backend });
  const { tier } = place({ caps: { backend, compute: !!caps.compute }, probe, pixels, recipe: LAND_TRUE, library: LIBRARY, choice, heat_ceiling: heat.ceiling });
  return tier === "gpu-ultra" || tier === "gpu-high" ? VOLUME_TIERS.full : null;
}

export interface InsideDrawn {
  /** The clouds have depth; false: the flat decks. */
  deep: boolean;
  /** At rest it has more looks to take: draw again. */
  more: boolean;
  /** The flat decks stand in: it isn't known yet which way this device draws, or the deep ones' shaders are being built. */
  late: boolean;
}

export interface InsideLayer {
  /** Draw the view over the whole canvas, as the screen shows it. `moving`: a card too slow for it goes a step down. */
  draw(fh: FromHere, table: SkyTable, view: InsideView, w: number, h: number, moving?: boolean): InsideDrawn;
  /** Resolves once it knows which way this device draws it. */
  readonly placed: Promise<void>;
  dispose(): void;
}

/** What makes two pictures the same one: then the second is another look at it. */
const sameView = (a: InsideView, b: InsideView): boolean =>
  a.yaw === b.yaw && a.pitch === b.pitch && a.fov === b.fov && (a.roll ?? 0) === (b.roll ?? 0) && a.exposure === b.exposure && a.sun_radius === b.sun_radius && a.sun.every((v, k) => v === b.sun[k]) && [0, 1].every((k) => (a.at?.[k] ?? 0) === (b.at?.[k] ?? 0));

/** `again`: it would draw the same view another way now, so the page is to draw once more. */
export function createInsideLayer(renderer: WebGPURenderer, backend: "webgpu" | "webgl2", again: () => void = () => undefined): InsideLayer {
  // First, as it sets the renderer to show its numbers as they are, which the deep clouds need too.
  const flat = createInsideAirGpu(renderer);
  let clouds: InsideClouds | null = null;
  let tier: VolumeTier | null = null;
  let disposed = false;
  let last: { fh: FromHere; p_bar: number; mu0: number; view: InsideView; w: number; h: number; tier: VolumeTier } | null = null;
  let looks = 0;
  let known = false;
  const placed = insideTier(backend)
    .catch(() => null)
    .then((t) => {
      if (disposed) return;
      known = true;
      if (t) [tier, clouds] = [t, createInsideClouds()];
      again();
    });
  let took: number[] = [];
  let timing = false;
  /** How long the card was over the moving picture just handed to it. */
  const time = async (): Promise<void> => {
    const queue = (renderer.backend as unknown as { device?: { queue: { onSubmittedWorkDone(): Promise<void> } } }).device?.queue;
    if (!queue || timing) return;
    timing = true;
    // The card's answer can only be heard once the page is done with its own work, so the clock starts when it is: a page
    // that takes 150 ms over each picture made every card look slow (both of the PC's fell to the flat decks, 2 Jan 2027).
    // What a card did meanwhile goes uncounted, and rightly: it isn't what the picture waits for.
    let freed = Infinity;
    const free = new MessageChannel();
    free.port1.onmessage = () => ((freed = performance.now()), free.port1.close());
    free.port2.postMessage(0);
    await queue.onSubmittedWorkDone().catch(() => undefined);
    timing = false;
    if (disposed || quality() !== "auto") return;
    took.push(Math.max(0, performance.now() - freed));
    if (took.length < JUDGED) return;
    const middle = took.sort((a, c) => a - c)[JUDGED >> 1]!;
    took = [];
    if (middle <= SLOW_MS) return;
    tier = tier === VOLUME_TIERS.full ? VOLUME_TIERS.some : null;
    again();
  };
  return {
    placed,
    draw(fh, table, view, w, h, moving = false) {
      if (clouds && tier) {
        const same = !!last && last.fh === fh && last.p_bar === table.p_bar && last.mu0 === table.mu0 && last.w === w && last.h === h && last.tier === tier && sameView(last.view, view);
        if (same && looks >= INSIDE_LOOKS) {
          // What falls or flashes over it is drawn every frame; the air under it need not be.
          clouds.again(renderer);
          return { deep: true, more: false, late: false };
        }
        if (!same) {
          clouds.column(fh, table.p_bar, table.mu0, view.exposure);
          last = { fh, p_bar: table.p_bar, mu0: table.mu0, view, w, h, tier };
        }
        looks = same ? looks + 1 : 0;
        if (clouds.draw(renderer, view, w, h, tier, looks || undefined)) {
          if (!looks && moving) void time();
          return { deep: true, more: looks < INSIDE_LOOKS, late: false };
        }
        last = null;
        flat.draw(fh, table, view, w, h);
        return { deep: false, more: false, late: true };
      }
      flat.draw(fh, table, view, w, h);
      return { deep: false, more: false, late: !known };
    },
    dispose() {
      disposed = true;
      flat.dispose();
      clouds?.dispose();
    },
  };
}
