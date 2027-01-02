// The still tier and "take photograph" (R3, SSE4-surfaces-and-rendering.md
// 6.4). A still is drawn off screen with the recipe's `still` passes (finer
// mesh, more air samples) and progressively refined: several frames, each
// shifted by a fraction of a pixel along a Halton sequence, are averaged,
// which smooths edges and the air's sampling. With no GPU it falls back to
// the canvas tier drawn at twice the size and scaled down. Presentation
// only: a photograph never touches the kernel or the state hash.
import type { Globe, Grade, Tier } from "../../ui-contract/src/index.ts";
import { constant } from "../../ui-contract/src/index.ts";
import { pickRecipe, plan, type PassSpec, type RecipeDoc } from "./recipe.ts";
import { prepare, type Prepared } from "./surface.ts";
import { drawCanvas } from "./canvas.ts";
import { air as airOf, type AirFacts } from "./atmosphere.ts";
import { airRender, type GlobeRunOptions } from "./runtime.ts";
import { globeScene } from "./globe-scene.ts";
import { drawStill } from "./stage/stills.ts";
import { whileWaited } from "./stand-aside.ts";
import { auroraSeen, exposeAurora } from "./aurora.ts";
import { luxOfStar } from "./lights.ts";
import { STAR_LIGHT } from "./star-light.ts";
import { speedNow } from "./device.ts";
import { PROBE_SIDE, type ProbeResult } from "./probe.ts";

export interface PhotoOptions {
  registry: readonly RecipeDoc[];
  library: readonly PassSpec[];
  recipe: string;
  knobs: Record<string, number>;
  globe: Globe;
  air?: AirFacts | null;
  /** The world's aurora, as the globe runtime takes it (runtime.ts `GlobeRunOptions.aurora`). */
  aurora?: GlobeRunOptions["aurora"];
  /** The camera's brightness over the recipe's exposure (runtime.ts `GlobeRunOptions.exposure_scale`); absent: 1. */
  exposure_scale?: number;
  /** The camera's contrast and filter (grade.ts). */
  grade?: Grade | null;
  label: string;
  lon: number;
  lat: number;
  /** Pixels across. */
  size: number;
  /** Most frames to average on the GPU (1 to 64). */
  frames: number;
  /** Time to spend refining, in ms: refinement stops when the next frame would pass it (default 6000). The first frame is always made. */
  budget_ms?: number;
  onProgress?(done: number, of: number): void;
  /** The surface already worked out for this globe (runtime.ts `GlobeRun.preparedFor`), so it is not worked out twice; null when none matches. */
  prepared?(globe: Globe, colour: string, exaggeration: number): Prepared | null;
}

export interface Photo {
  canvas: HTMLCanvasElement;
  tier: Tier;
  backend: "webgpu" | "webgl2" | "canvas2d";
  recipe: string;
  frames: number;
  ms: number;
  /** How it was made, in words, for the caption. */
  note: string;
}



/**
 * The side of a still this device can afford (KR1): the full side where the measured speed allows, smaller on a
 * slow device so that its first frame and read-back stay a few seconds. Scaled from the speed probe's fill and
 * march scenes at one megapixel (probe.ts); with no measure yet, the full side. Presentation only.
 */
export function stillSide(probe: ProbeResult | null = speedNow(), most = 1024): number {
  if (!probe) return most;
  const ms = (probe.scenes_ms.fill ?? 0) + (probe.scenes_ms.march ?? 0);
  if (!(ms > STILL_MPX_MS)) return most;
  return Math.max(STILL_LEAST, Math.min(most, Math.floor((PROBE_SIDE * Math.sqrt(STILL_MPX_MS / ms)) / 64) * 64));
}
/** Probe fill plus march, ms at one megapixel, under which a still is drawn at its full side (a mid phone or better). */
const STILL_MPX_MS = 24;
/** The smallest still side, pixels: below it a postcard stops reading as a picture. */
const STILL_LEAST = 512;

export function photograph(o: PhotoOptions): Promise<Photo> {
  return whileWaited(() => take(o));
}

async function take(o: PhotoOptions): Promise<Photo> {
  const t0 = performance.now();
  const out = document.createElement("canvas");
  out.width = out.height = o.size;
  const acc = out.getContext("2d")!;
  const still = pickRecipe(o.registry, o.recipe, "still");
  const a = o.air ? airOf(o.air) : null;
  const airPhys = a && o.air ? { air: a, radius_m: o.air.radius_m } : null;
  if (still) {
    // The still tier on the shared still layer (stage/stills.ts): the same scene the live globe draws (globe-scene.ts),
    // at the photograph's size, jittered frames averaged.
    const pl = plan(still.doc, o.library, "still", 0, o.knobs);
    const relief = pl.passes.find((x) => x.pass === "relief-globe")?.params ?? {};
    const colour = String(relief.colour ?? "survey");
    const exaggeration = Number(relief.exaggeration ?? 12);
    const prepared = o.prepared?.(o.globe, colour, exaggeration) ?? prepare(o.globe, colour, exaggeration);
    const atm = pl.passes.find((x) => x.pass === "atmosphere")?.params;
    const auPass = pl.passes.find((x) => x.pass === "aurora")?.params;
    const aurora = auPass && o.aurora ? exposeAurora(o.aurora.plan, o.aurora.radius_m, auroraSeen(o.aurora.exposure ?? auPass.exposure), Number(atm?.sun ?? STAR_LIGHT), luxOfStar(o.aurora.star), Number(auPass.lift_target ?? 0.6)) : null;
    const { scene, camera } = globeScene({ shown: prepared, plan: pl, lon: o.lon, lat: o.lat, air: atm ? airPhys : null, aurora, shape: null, exposure_scale: o.exposure_scale ?? 1, grade: o.grade ?? null });
    const most = Math.max(1, Math.min(32, Math.round(o.frames)));
    const got = await drawStill(scene, camera, { width: o.size, height: o.size, frames: most, budget_ms: Math.max(0, (o.budget_ms ?? 6000) - (performance.now() - t0)), budget_from_ask: true, ...(o.onProgress ? { onProgress: o.onProgress } : {}) });
    if (got) {
      acc.drawImage(got.canvas, 0, 0, o.size, o.size);
      const n = got.frames;
      const note = `${still.doc.name}, still tier on ${got.backend === "webgpu" ? "WebGPU" : "WebGL2"}: ${n} frame${n === 1 ? "" : "s"} averaged at ${o.size} px${n < most ? ` (this device had time for ${n} of ${most})` : ""}.${still.stood_in ? ` ${still.stood_in}.` : ""}`;
      return { canvas: out, tier: "still", backend: got.backend, recipe: still.doc.id, frames: n, ms: performance.now() - t0, note };
    }
  }
  const c = pickRecipe(o.registry, o.recipe, "canvas");
  if (!c) throw new Error(`no recipe of ${o.recipe}'s family draws on a canvas`);
  const pl = plan(c.doc, o.library, "canvas", 0, o.knobs);
  const relief = pl.passes.find((x) => x.pass === "relief-globe")?.params ?? {};
  const colour = String(relief.colour ?? "survey");
  const exaggeration = Number(relief.exaggeration ?? 12);
  const prepared = o.prepared?.(o.globe, colour, exaggeration) ?? prepare(o.globe, colour, exaggeration);
  const atm = pl.passes.find((x) => x.pass === "atmosphere")?.params;
  const big = document.createElement("canvas");
  drawCanvas(big, prepared, pl, o.lon, o.lat, o.size * 2, {}, atm && airPhys ? airRender(airPhys, Number(atm.thickness ?? 1)) : null);
  acc.imageSmoothingEnabled = true;
  acc.imageSmoothingQuality = "high";
  acc.drawImage(big, 0, 0, o.size, o.size);
  o.onProgress?.(1, 1);
  return { canvas: out, tier: "canvas", backend: "canvas2d", recipe: c.doc.id, frames: 1, ms: performance.now() - t0, note: `${c.doc.name} on a 2D canvas (no GPU here), drawn at twice the size and scaled down.` };
}
