// Where a giant's stirred still is built and kept (track WS, package WS5; design 11A).
//
// One GPU of its own, off screen, made on first use, so building a still never takes the view's renderer from a frame;
// one still is built at a time. The work on the processor (filing the table, composing the still) runs in a worker
// where the page has one. Each finished still is kept in memory only (never in a file, Alex 27 Nov), by world, date
// and size, the oldest let go past a few dozen.

import type { WebGPURenderer } from "three/webgpu";
import { backgroundFree } from "../../ui-contract/src/index.ts";
import { openWorkDevice } from "./stage/device.ts";
import type { TrueTexture } from "./true-look.ts";
import type { CarryTable } from "./stirred-carry.ts";
import { carryOnGpu } from "./stirred-gpu.ts";
import { packCarry, type PackedCarry } from "./stirred-pack.ts";
import { composeStill, placesFor } from "./stirred-still.ts";
import { deviceSlow, handFreeOrGiveUp, paced, SlowDevice } from "./stir-pace.ts";
import type { StirAnswer, StirWork } from "./stirred-worker.ts";

const KEPT = 32;
/** How long one batch of the carrying's draws may hold the GPU, ms: about half a frame at 60 a second. */
const BUDGET_MS = 8;
/** The most the younger cloud's median shift north or south may be before the carrying is taken as broken, degrees. */
const MOST_SHIFT_DEG = 10;
const kept = new Map<string, TrueTexture>();
let gpu: Promise<WebGPURenderer | null> | null = null;
let queue: Promise<unknown> = Promise.resolve();

function renderer(): Promise<WebGPURenderer | null> {
  // A software device (SwiftShader, llvmpipe: no graphics card, as in CI) keeps the unstirred face (the processor's
  // still is WS5b).
  gpu ??= openWorkDevice({ hardware: true }).then((d) => d?.renderer ?? null, () => null);
  return gpu;
}

// ------------------------------------------------------------------ the worker
let worker: Worker | null | undefined;
let asked = 0;
const waiting = new Map<number, (a: StirAnswer) => void>();
function theWorker(): Worker | null {
  if (worker !== undefined) return worker;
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
/** One piece of processor work, in the worker where there is one, else here. */
async function work(q: StirWork, move: Transferable[] = []): Promise<StirAnswer> {
  const w = theWorker();
  if (!w) {
    if (q.op === "pack") return { id: 0, packed: packCarry(q.table) };
    if (q.op === "compose") return { id: 0, still: composeStill(q.face, q.table, q.read, { mixed: q.mixed, path: q.path }) };
    return { id: 0, error: "folds are composed by stirred-folds-runner.ts" };
  }
  const id = ++asked;
  return new Promise((done) => {
    waiting.set(id, done);
    w.postMessage({ ...q, id }, move);
  });
}

/** A still kept from before, by its key. */
export const keptStill = (key: string): TrueTexture | undefined => kept.get(key);

/** A number to a place, for the console's warning (developers' words, not the GM's). */
const r1 = (x: number) => Math.round(x * 10) / 10;

/**
 * Today's stirred face for an unstirred `face` (its winding and curls left out, giant-detail.ts `source`) and the
 * kernel's carry table for the date, with the cloud older than the stir horizon read from `mixed`, the mixed face
 * (JB3; until it is given, from the face itself): built on the GPU, kept by `key`. Null where no GPU could be had or the carrying
 * was refused, or on a device found slow; the view keeps the face it has.
 */
export function stirFace(key: string, face: TrueTexture, table: CarryTable, mixed?: TrueTexture): Promise<TrueTexture | null> {
  const have = kept.get(key);
  if (have) return Promise.resolve(have);
  const run = queue.then(async () => {
    const again = kept.get(key);
    if (again) return again;
    // As the folds: not while a live view rides (stirred-folds-runner.ts).
    await backgroundFree();
    // A device found slow keeps the folds (stir-pace.ts).
    if (deviceSlow()) return null;
    const r = await renderer();
    if (!r) return null;
    try {
      const filed = await work({ op: "pack", table });
      if (!filed.packed) throw new Error(filed.error ?? "the table could not be filed");
      const packed: PackedCarry = { ...filed.packed, table };
      // A shader three.js fails to build only says so on the console and reads back zeros (AC-ProArt, 28 Nov), so the
      // answer is looked over before it is shown. It cannot be held to the processor's place by place: Jupiter's eddies
      // make the paths chaotic, a nudge of 0.00001° at the start moving where the cloud was made by up to 3.5° of
      // latitude, so float32 and float64 part company and either is as good a picture (WS5.md). What does hold: the
      // younger generation moves only a few pixels north or south (WS5.md, how far cloud moves), so its median shift
      // is under 10°; a shader that read back zeros puts every pixel on the equator, a median of about 45°.
      const places = placesFor(face.width, face.height);
      // Two batches in flight, each a few milliseconds of the GPU's time, so the view's own frames slip in between.
      const read = await paced(() => carryOnGpu(r, packed, places, face.width, face.height, {
        budgetMs: BUDGET_MS,
        between: handFreeOrGiveUp,
        stats: (s) => console.info(`stirred still ${key}: ${r1(s.totalMs / 1000)} s, ${s.draws} draws in ${s.batches} batches, legs ${s.steps.join("+")} steps, shader built in ${r1(s.compileMs / 1000)} s`),
      }));
      const n = packed.reads * 2;
      const shifts: number[] = [];
      let broken = 0;
      for (let k = 0; k < face.width * face.height; k += 97) {
        const at = read.subarray(k * n, (k + 1) * n);
        if (!at.every((x) => Number.isFinite(x)) || at.some((x, q) => q % 2 === 0 && Math.abs(x) > 90)) broken++;
        else shifts.push(Math.abs(at[0]! - places[k * 2]!));
      }
      shifts.sort((x, y) => x - y);
      const median = shifts[shifts.length >> 1] ?? 90;
      if (broken > 0 || median > MOST_SHIFT_DEG) throw new Error(`the GPU's carrying looks broken: ${broken} places unreadable, the younger cloud's median shift ${r1(median)}° (at most ${MOST_SHIFT_DEG}°)`);
      const made = await work({ op: "compose", face, table, read, mixed }, [read.buffer]);
      if (!made.still) throw new Error(made.error ?? "the still could not be composed");
      kept.set(key, made.still);
      while (kept.size > KEPT) kept.delete(kept.keys().next().value!);
      return made.still;
    } catch (e) {
      if (e instanceof SlowDevice) {
        console.info(`stirred still ${key} given up: ${e.message}; giants keep their folds`);
        return null;
      }
      console.warn(`stirred still not built: ${String(e)}`);
      return null;
    }
  });
  queue = run.catch(() => null);
  return run;
}
