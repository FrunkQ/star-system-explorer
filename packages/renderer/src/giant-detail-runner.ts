// Where a giant's finer face is made (giant-detail.ts `detailGiant`): in a worker where the page has one, so the
// page's own thread stays free for presses and frames while a giant is read (see giant-detail-worker.ts); here, on
// the same thread, where there is no worker (node, the tests) or the worker failed. The face is the same either way.

import { detailGiant, type GiantFacts } from "./giant-detail.ts";
import type { AirFlow, ColourOf } from "./true-air.ts";
import type { TrueTexture } from "./true-look.ts";
import { trueSurface } from "./true-look.ts";
import { faceFrom } from "./texture-ladder.ts";
import { mixedFace, type KeptStorm, type MixingProfile } from "./mixed-face.ts";
import type { SurfaceTile } from "../../ui-contract/src/index.ts";
import type { StainHue } from "./stain-look.ts";
import type { DetailAnswer, DetailAsk, DetailOpts, FaceAnswer, FaceAsk, MixedAsk, SurfaceAsk } from "./giant-detail-worker.ts";

let worker: Worker | null | undefined;
let asked = 0;
const waiting = new Map<number, (a: FaceAnswer) => void>();
function theWorker(): Worker | null {
  if (worker !== undefined) return worker;
  if (typeof Worker === "undefined" || typeof document === "undefined") return (worker = null);
  try {
    worker = new Worker(new URL("./giant-detail-worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (ev: MessageEvent<FaceAnswer>) => {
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

/** The condensates a giant's patches name, each with its colour: the table the worker colours them from. */
export function colourTable(g: GiantFacts, colourOf: ColourOf): [string, ReturnType<ColourOf>][] {
  const names = new Set<string>();
  for (const p of g.patches) for (const c of p.cells) for (const l of c.layers) if (l.condensate) names.add(l.condensate);
  return [...names].map((n) => [n, colourOf(n)]);
}

/** One make in the worker; undefined where there is none, the ask cannot be copied or the worker failed. */
async function ask<T>(q: Omit<DetailAsk, "id"> | Omit<SurfaceAsk, "id"> | Omit<MixedAsk, "id">): Promise<T | undefined> {
  const w = theWorker();
  if (!w) return undefined;
  const id = ++asked;
  const a = await new Promise<FaceAnswer>((done) => {
    waiting.set(id, done);
    // Copies, not moves: the caller keeps what it sent for the next make.
    try {
      w.postMessage({ ...q, id } as FaceAsk);
    } catch (e) {
      waiting.delete(id);
      done({ id, error: String(e) });
    }
  });
  return a.out as T | undefined;
}

/** `detailGiant`, off the page's thread where it can be; the same answer either way. */
export async function detailGiantOff(base: TrueTexture, flow: AirFlow | undefined, g: GiantFacts, colourOf: ColourOf, opts: DetailOpts = {}): Promise<ReturnType<typeof detailGiant>> {
  const out = await ask<DetailAnswer["out"]>({ base, ...(flow ? { flow } : {}), g, colours: colourTable(g, colourOf), opts });
  return out ?? detailGiant(base, flow, g, colourOf, opts);
}

/** `trueSurface` (a rocky world's ground picture and its face pictures), off the page's thread where it can be. */
export async function trueSurfaceOff(tiles: readonly SurfaceTile[], width = 128, height = 64, stains: readonly StainHue[] = []): Promise<TrueTexture | null> {
  if (!tiles.some((t) => t.key.level === 0)) return null;
  const out = await ask<TrueTexture | null>({ op: "surface", tiles, width, height, stains });
  if (out?.faces) out.faces.faces = out.faces.faces.map((f) => f && faceFrom(f));
  return out !== undefined ? out : trueSurface(tiles, width, height, stains);
}

/** `mixedFace` (a stirred giant's first picture), off the page's thread where it can be. */
export async function mixedFaceOff(face: TrueTexture, p: MixingProfile, radius_m: number, storms: KeptStorm[] = []): Promise<TrueTexture> {
  const out = await ask<TrueTexture>({ op: "mixed", face, p, radius_m, storms });
  return out ?? mixedFace(face, p, radius_m, storms);
}
