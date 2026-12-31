// Where a giant's folded picture is built and kept (track JB, package JB6; design SSE4-jet-barriers-design.md 12.6).
//
// One GPU of its own, off screen, made on first use, as the quick still's runner has (stirred-runner.ts), so a fold
// never takes the view's renderer from a frame. A device drawn in software (SwiftShader, llvmpipe), or a page with no
// GPU, gets the processor's version at 256 pixels wide instead, so every device shows folds. Pictures are kept in
// memory only, by world, date and size, the oldest let go past a few dozen; each build's time is noted for the
// side-by-side with the quick still (12.7).

import type { WebGPURenderer } from "three/webgpu";
import { openWorkDevice } from "./stage/device.ts";
import type { CarryTable } from "./stirred-carry.ts";
import { backgroundFree } from "../../ui-contract/src/index.ts";
import { Folds, type FoldTable } from "./stirred-folds.ts";
import { composeFolds, facePlaces, foldOnGpu } from "./stirred-folds-gpu.ts";
import type { TrueTexture } from "./true-look.ts";
import { handFree, paced } from "./stir-pace.ts";
import type { StirAnswer, StirWork } from "./stirred-worker.ts";

const KEPT = 32;
/** The processor's picture width where there is no GPU to fold on (design 12.6: the canvas tier at 256). */
const PROCESSOR_W = 256;

const kept = new Map<string, TrueTexture>();
let gpu: Promise<WebGPURenderer | null> | null = null;
let queue: Promise<unknown> = Promise.resolve();

/** How long each fold took, ms, and where, by key: for the side-by-side and the HUD. */
export const foldTimes = new Map<string, { ms: number; where: "gpu" | "processor"; width: number; height: number }>();

function renderer(): Promise<WebGPURenderer | null> {
  gpu ??= openWorkDevice({ hardware: true }).then((d) => d?.renderer ?? null, () => null);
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

// The picture's composing, off the page's thread where the page has a worker (stirred-worker.ts): it reads the face at
// every age's place for every pixel, seconds for a 1024-wide face on a laptop, and on the page's thread it held every
// press and frame for all of it (AC-ProArt, 7 Dec 2026: a 2.5 s frame straight after a press in System True).
let worker: Worker | null | undefined;
let asked = 0;
const waiting = new Map<number, (a: StirAnswer) => void>();
function theWorker(): Worker | null {
  if (worker !== undefined) return worker;
  if (typeof Worker === "undefined" || typeof document === "undefined") return (worker = null);
  try {
    worker = new Worker(new URL("./stirred-worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (ev: MessageEvent<StirAnswer>) => {
      waiting.get(ev.data.id)?.(ev.data);
      waiting.delete(ev.data.id);
    };
    worker.onerror = () => {
      for (const done of waiting.values()) done({ id: -1, error: "the worker failed" });
      waiting.clear();
      worker = null;
    };
  } catch {
    worker = null;
  }
  return worker;
}
/** `composeFolds`, in the worker where there is one, else here; the same picture either way. */
async function composeOff(folds: Folds, table: CarryTable, face: TrueTexture, mixed: TrueTexture | null, places: Float32Array[], width: number, height: number): Promise<TrueTexture> {
  const w = theWorker();
  if (w) {
    const id = ++asked;
    const a = await new Promise<StirAnswer>((done) => {
      waiting.set(id, done);
      try {
        w.postMessage({ op: "folds", id, face, table, places, ...(mixed ? { mixed } : {}), width, height } satisfies StirWork & { id: number });
      } catch (e) {
        waiting.delete(id);
        done({ id, error: String(e) });
      }
    });
    if (a.still) return a.still;
  }
  return composeFolds(folds, face, mixed, places, width, height);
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
    // A long piece of the graphics card's time: not while a live view rides (the Grand Zoom stood still, 29 Dec 2026).
    await backgroundFree();
    const t0 = performance.now();
    const folds = new Folds(table as FoldTable);
    const r = await renderer();
    let tex: TrueTexture;
    let where: "gpu" | "processor";
    const read = r ? await paced(() => foldOnGpu(r, folds, facePlaces(face.width, face.height), face.width, face.height, { between: handFree })).catch(() => null) : null;
    if (read) {
      tex = await composeOff(folds, table, face, mixed ?? null, read, face.width, face.height);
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
