// Stills from a stage scene (world stage design: "a postcard is the stage drawn bigger"): the same scene and camera any
// live view draws, drawn off screen at the size asked, its finish's running mean of jittered frames sharpening the
// edges. One off-screen world layer serves every still on the page, one still at a time, and is let go when the page
// has asked for none for a while, so galleries and postcards never pile up GPU contexts (browsers allow about sixteen).
// Presentation only.
import type { Gpu, GpuDraw } from "../gpu.ts";
import { restJitter } from "../still.ts";
import type { StageCamera } from "./project.ts";

/** The scene a still draws: a stage scene (the world layer's input without camera and size). */
export type StillScene = Omit<GpuDraw, "forward" | "up" | "fovY" | "width" | "height" | "ortho" | "near" | "far" | "jitter">;

/** The shared off-screen layer is let go this long after the last still, ms. */
export const STILL_IDLE_MS = 15_000;

let shared: { canvas: HTMLCanvasElement; gpu: Promise<Gpu | null> } | null = null;
let idle: ReturnType<typeof setTimeout> | null = null;
let queue: Promise<unknown> = Promise.resolve();

const nextFrame = () => new Promise<void>((r) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(() => r()) : setTimeout(r, 0)));

function layer() {
  if (idle) (clearTimeout(idle), (idle = null));
  if (!shared) {
    const canvas = document.createElement("canvas");
    // three.js stays a lazily loaded chunk: gpu.ts is fetched only when a still is drawn.
    shared = { canvas, gpu: import("../gpu.ts").then(({ createGpu }) => createGpu(canvas, { alpha: true })) };
  }
  return shared;
}

function release() {
  if (idle) clearTimeout(idle);
  idle = setTimeout(() => {
    const s = shared;
    shared = null;
    idle = null;
    void s?.gpu.then((g) => g?.dispose());
  }, STILL_IDLE_MS);
}

export interface StillOptions {
  width: number;
  height: number;
  /** Jittered frames averaged (the finish's running mean); 1 for none. Default 8. */
  frames?: number;
  /** Time to spend averaging, ms: it stops before a frame that would pass it (the first frame is always made). Default 3000. */
  budget_ms?: number;
  /**
   * The time runs from the ask, so waiting for the shared layer and building its shaders count against it too: for a
   * picture someone is waiting on (a photograph). Default false.
   */
  budget_from_ask?: boolean;
  /**
   * Shaders compile on the first draws and draw nothing until ready: drawn over until `shows` says the picture is
   * there (or `warm_ms` passes). Absent, the first frame is taken as it is.
   */
  shows?: (g: CanvasRenderingContext2D) => boolean;
  warm_ms?: number;
  /** Let the page draw between averaged frames (default true); a strip of many stills breathes on its own schedule. */
  breathe?: boolean;
  /** Told after each averaged frame: frames done of the most asked. */
  onProgress?(done: number, of: number): void;
  /** Where in `into` to put it (a strip of stills); default a new canvas of the still's size at 0, 0. */
  into?: { canvas: HTMLCanvasElement; x: number; y: number };
}

export interface Still {
  canvas: HTMLCanvasElement;
  backend: "webgpu" | "webgl2";
  frames: number;
  ms: number;
  /** False when `shows` never said the picture was there within `warm_ms`. */
  lit: boolean;
}

/**
 * Draw one or more stills on the shared off-screen layer, in order, one caller at a time. `draw(paint)` paints each:
 * `paint(scene, camera, o)` draws one still and resolves with it. Null where this device has no GPU.
 */
export function withStills<T>(draw: (paint: (scene: StillScene, camera: StageCamera, o: StillOptions) => Promise<Still>, backend: "webgpu" | "webgl2") => Promise<T>): Promise<T | null> {
  const run = queue.then(async () => {
    const s = layer();
    const gpu = await s.gpu;
    if (!gpu) {
      // No GPU on this device: forget the attempt, so a later still asks again only after the idle wait.
      release();
      return null;
    }
    try {
      return await draw((scene, camera, o) => paint(gpu, s.canvas, scene, camera, o), gpu.backend);
    } finally {
      release();
    }
  });
  queue = run.catch(() => undefined);
  return run;
}

/** Draw one still of `scene` from `camera`. Null where this device has no GPU. */
export function drawStill(scene: StillScene, camera: StageCamera, o: StillOptions): Promise<Still | null> {
  const asked = performance.now();
  return withStills((paint) => paint(scene, camera, o.budget_from_ask ? { ...o, budget_ms: Math.max(0, (o.budget_ms ?? 3000) - (performance.now() - asked)) } : o));
}

async function paint(gpu: Gpu, gl: HTMLCanvasElement, scene: StillScene, camera: StageCamera, o: StillOptions): Promise<Still> {
  const t0 = performance.now();
  const w = Math.max(1, Math.round(o.width));
  const h = Math.max(1, Math.round(o.height));
  let out = o.into?.canvas;
  if (!out) {
    out = document.createElement("canvas");
    out.width = w;
    out.height = h;
  }
  const at = o.into ?? { x: 0, y: 0 };
  const g = out.getContext("2d", { willReadFrequently: !!o.shows })!;
  const most = Math.max(1, Math.min(32, Math.round(o.frames ?? 8)));
  const one = (k: number) => {
    const came = gpu.draw({
      ...scene,
      forward: camera.forward,
      up: camera.up,
      fovY: camera.fovY,
      width: w,
      height: h,
      ...(camera.ortho ? { ortho: camera.ortho } : {}),
      ...(camera.near !== undefined ? { near: camera.near } : {}),
      ...(camera.far !== undefined ? { far: camera.far } : {}),
      // A still keeps the frame's centre as a share, so it frames as the live picture does at any size.
      ...(camera.centre ? { centre: camera.centre } : {}),
      ...(scene.finish ? { finish: { ...scene.finish, accumulate: k } } : {}),
      ...(k > 0 ? { jitter: restJitter(k) } : {}),
    }, "whole");
    if (came !== "drawn") return false;
    // Kept in the same task as the draw, while the canvas still holds it: the finish's mean so far. Without the
    // finish (a chart's look) the mean is kept here instead: each jittered frame laid on at its share.
    if (scene.finish || k === 0) g.clearRect(at.x, at.y, w, h);
    g.globalAlpha = scene.finish ? 1 : 1 / (k + 1);
    g.drawImage(gl, 0, 0, gl.width, gl.height, at.x, at.y, w, h);
    g.globalAlpha = 1;
    return true;
  };
  // Its shaders are built in the background first (builds.ts), so no tab waits on a still; one drawn before they are
  // ready is drawn again. The one that comes whole is the first frame, and the budget starts with it.
  let t1 = performance.now();
  while (!one(0)) {
    await gpu.builds.idle();
    t1 = performance.now();
  }
  let first = true;
  let lit = true;
  if (o.shows) {
    const warm = o.warm_ms ?? 15_000;
    for (;;) {
      one(0);
      lit = o.shows(g);
      if (lit || performance.now() - t0 > warm) break;
      await nextFrame();
    }
    first = false;
    if (!lit) return { canvas: out, backend: gpu.backend, frames: 1, ms: performance.now() - t0, lit };
  }
  const frames = most;
  if (!first) t1 = performance.now();
  const budget = o.budget_ms ?? 3000;
  const from = o.budget_from_ask ? t0 : t1;
  let n = 0;
  let slowest = 0;
  for (let k = 0; k < frames; k++) {
    const f0 = k === 0 ? t1 : performance.now();
    if (k > 0 || !first) one(k);
    n = k + 1;
    o.onProgress?.(n, frames);
    if (k + 1 < frames && o.breathe !== false) await nextFrame();
    // Stop before a frame that would pass the budget, the slowest frame so far as its guess (the first carries the
    // shader compile, so later frames are timed on their own). Checked only after the frame, the stage overran by up to
    // a frame: a photograph on the emulated Moto G4 made 9 frames in 6.6 s against its 6 s (CI, 7 Dec 2026), which the
    // recipe globe it replaced (STG2) had kept to.
    const took = performance.now() - f0;
    if (k > 0) slowest = Math.max(slowest, took);
    if (performance.now() - from + (k > 0 ? slowest : took) > budget) break;
  }
  return { canvas: out, backend: gpu.backend, frames: n, ms: performance.now() - t0, lit };
}
