// A galaxy's disc laid in a worker (galaxy-light-worker.ts) where the page has one, so time plays on while the next is
// made; on this thread where there is none (node, the tests) or it failed. The disc is the same either way.

import { galaxyLightCloud, type GalaxyBand, type GalaxyLightCloud } from "./galaxy-light.ts";
import { strandTile } from "./galaxy-strands.ts";
import type { GalaxyChart, GalaxyLight } from "../../ui-contract/src/index.ts";
import type { CloudAnswer, CloudAsk, CloudOpts } from "./galaxy-light-worker.ts";

let worker: Worker | null | undefined;
let asked = 0;
const waiting = new Map<number, (a: CloudAnswer) => void>();
function theWorker(): Worker | null {
  if (worker !== undefined) return worker;
  if (typeof Worker === "undefined" || typeof document === "undefined") return (worker = null);
  try {
    worker = new Worker(new URL("./galaxy-light-worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (ev: MessageEvent<CloudAnswer>) => {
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

/** An answer from the worker made whole: its dust drawn with this side's one tile, so the graphics card keeps one texture. */
export function whole(c: GalaxyLightCloud): GalaxyLightCloud {
  if (c.dust) c.dust.grain.tile.bytes = strandTile().bytes;
  return c;
}

/** `galaxyLightCloud`, off the page's thread where it can be; the same answer either way. */
export async function galaxyLightCloudOff(chart: GalaxyChart, light: GalaxyLight, band: GalaxyBand, opts: CloudOpts = {}): Promise<GalaxyLightCloud> {
  const w = theWorker();
  if (w) {
    const id = ++asked;
    const a = await new Promise<CloudAnswer>((done) => {
      waiting.set(id, done);
      try {
        // Its light goes once, beside it.
        w.postMessage({ id, chart: { ...chart, light: null }, light, band, opts } satisfies CloudAsk);
      } catch (e) {
        waiting.delete(id);
        done({ id, error: String(e) });
      }
    });
    if (a.out) return whole(a.out);
  }
  return galaxyLightCloud(chart, light, band, opts);
}
