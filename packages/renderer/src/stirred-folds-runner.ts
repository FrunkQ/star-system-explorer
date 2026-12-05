// Where a giant's folded picture is built and kept (track JB, package JB6; design SSE4-jet-barriers-design.md 12.6).
//
// One GPU of its own, off screen, made on first use, as the quick still's runner has (stirred-runner.ts), so a fold
// never takes the view's renderer from a frame. A device drawn in software (SwiftShader, llvmpipe), or a page with no
// GPU, gets the processor's version at 256 pixels wide instead, so every device shows folds. Pictures are kept in
// memory only, by world, date and size, the oldest let go past a few dozen; each build's time is noted for the
// side-by-side with the quick still (12.7).

import { WebGPURenderer } from "three/webgpu";
import type { CarryTable } from "./stirred-carry.ts";
import { Folds, type FoldTable } from "./stirred-folds.ts";
import { composeFolds, facePlaces, foldOnGpu } from "./stirred-folds-gpu.ts";
import type { TrueTexture } from "./true-look.ts";

const KEPT = 32;
/** The processor's picture width where there is no GPU to fold on (design 12.6: the canvas tier at 256). */
const PROCESSOR_W = 256;

const kept = new Map<string, TrueTexture>();
let gpu: Promise<WebGPURenderer | null> | null = null;
let queue: Promise<unknown> = Promise.resolve();

/** How long each fold took, ms, and where, by key: for the side-by-side and the HUD. */
export const foldTimes = new Map<string, { ms: number; where: "gpu" | "processor"; width: number; height: number }>();

function softwareDevice(r: WebGPURenderer): boolean {
  const b = r.backend as { gl?: WebGL2RenderingContext; device?: { adapterInfo?: { vendor?: string; architecture?: string; description?: string } } | null };
  let name = "";
  if (b.gl) {
    const ext = b.gl.getExtension("WEBGL_debug_renderer_info");
    name = String(b.gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : b.gl.RENDERER) ?? "");
  } else if (b.device?.adapterInfo) {
    const i = b.device.adapterInfo;
    name = `${i.vendor ?? ""} ${i.architecture ?? ""} ${i.description ?? ""}`;
  }
  return /swiftshader|llvmpipe|software/i.test(name);
}

function renderer(): Promise<WebGPURenderer | null> {
  gpu ??= (async () => {
    try {
      if (typeof document === "undefined") return null;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const r = new WebGPURenderer({ canvas, antialias: false });
      await r.init();
      if (softwareDevice(r)) {
        r.dispose();
        return null;
      }
      return r;
    } catch {
      return null;
    }
  })();
  return gpu;
}

/** A smaller copy of a face, nearest pixel (for the processor's picture). */
function shrink(face: TrueTexture, width: number): TrueTexture {
  if (face.width <= width) return face;
  const height = Math.max(1, Math.round((face.height * width) / face.width));
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const sx = Math.floor(((x + 0.5) * face.width) / width);
      const sy = Math.floor(((y + 0.5) * face.height) / height);
      data.set(face.data.subarray((sy * face.width + sx) * 4, (sy * face.width + sx) * 4 + 4), (y * width + x) * 4);
    }
  return { width, height, data, mean: face.mean };
}

export const keptFolds = (key: string): TrueTexture | undefined => kept.get(key);

/**
 * A giant's face folded by its eddies at the table's date: on the GPU at the face's own size, or on the processor at
 * 256 wide. `mixed` is the mixed face, read for the old cloud's share (JB3). One fold is built at a time.
 */
export function foldFace(key: string, face: TrueTexture, table: CarryTable, mixed?: TrueTexture): Promise<TrueTexture | null> {
  const have = kept.get(key);
  if (have) return Promise.resolve(have);
  const run = queue.then(async () => {
    // Asked twice before the first was built (two readers of one world): the second takes the first's picture.
    const done = kept.get(key);
    if (done) return done;
    const t0 = performance.now();
    const folds = new Folds(table as FoldTable);
    const r = await renderer();
    let tex: TrueTexture;
    let where: "gpu" | "processor";
    const read = r ? await foldOnGpu(r, folds, facePlaces(face.width, face.height), face.width, face.height).catch(() => null) : null;
    if (read) {
      tex = composeFolds(folds, face, mixed ?? null, read, face.width, face.height);
      where = "gpu";
    } else {
      const small = shrink(face, PROCESSOR_W);
      tex = folds.draw(small, mixed ? shrink(mixed, PROCESSOR_W) : null, small.width, small.height);
      where = "processor";
    }
    const ms = performance.now() - t0;
    foldTimes.set(key, { ms, where, width: tex.width, height: tex.height });
    console.info(`folds ${key}: ${Math.round(ms)} ms on the ${where} at ${tex.width}x${tex.height}`);
    kept.set(key, tex);
    while (kept.size > KEPT) kept.delete(kept.keys().next().value!);
    return tex;
  });
  queue = run.catch(() => null);
  return run.catch(() => null);
}
