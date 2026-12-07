// Where a giant's finer face is made (giant-detail.ts `detailGiant`): in a worker where the page has one, so the
// page's own thread stays free for presses and frames while a giant is read (see giant-detail-worker.ts); here, on
// the same thread, where there is no worker (node, the tests) or the worker failed. The face is the same either way.

import { detailGiant, type GiantFacts } from "./giant-detail.ts";
import type { AirFlow, ColourOf } from "./true-air.ts";
import type { TrueTexture } from "./true-look.ts";
import type { DetailAnswer, DetailAsk, DetailOpts } from "./giant-detail-worker.ts";

let worker: Worker | null | undefined;
let asked = 0;
const waiting = new Map<number, (a: DetailAnswer) => void>();
function theWorker(): Worker | null {
  if (worker !== undefined) return worker;
  if (typeof Worker === "undefined" || typeof document === "undefined") return (worker = null);
  try {
    worker = new Worker(new URL("./giant-detail-worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (ev: MessageEvent<DetailAnswer>) => {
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

/** `detailGiant`, off the page's thread where it can be; the same answer either way. */
export async function detailGiantOff(base: TrueTexture, flow: AirFlow | undefined, g: GiantFacts, colourOf: ColourOf, opts: DetailOpts = {}): Promise<ReturnType<typeof detailGiant>> {
  const w = theWorker();
  if (w) {
    const id = ++asked;
    const a = await new Promise<DetailAnswer>((done) => {
      waiting.set(id, done);
      // Copies, not moves: the caller keeps its face and winds for the next make.
      try {
        w.postMessage({ id, base, ...(flow ? { flow } : {}), g, colours: colourTable(g, colourOf), opts } satisfies DetailAsk);
      } catch (e) {
        // Something in the ask cannot be copied: made here instead.
        waiting.delete(id);
        done({ id, error: String(e) });
      }
    });
    if (a.out) return a.out;
  }
  return detailGiant(base, flow, g, colourOf, opts);
}
