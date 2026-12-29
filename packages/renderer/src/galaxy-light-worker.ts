// A galaxy's disc laid off the page's own thread (galaxy-light-runner.ts asks). Laying it is 0.3 to 0.5 s of work, and
// while time plays it is laid afresh every couple of seconds: on the page's thread each one stopped the picture
// (RTX 4070, 29 Dec 2026). The answer is galaxy-light.ts's own, number for number.

import { galaxyLightCloud, type GalaxyBand, type GalaxyLightCloud } from "./galaxy-light.ts";
import type { GalaxyChart, GalaxyLight } from "../../ui-contract/src/index.ts";

export type CloudOpts = NonNullable<Parameters<typeof galaxyLightCloud>[3]>;
export type CloudAsk = { id: number; chart: GalaxyChart; light: GalaxyLight; band: GalaxyBand; opts: CloudOpts };
export type CloudAnswer = { id: number; out?: GalaxyLightCloud; error?: string };

/** Every buffer an answer holds, each once, to be moved across and not copied. */
export function buffersIn(x: unknown, into = new Set<ArrayBufferLike>()): Set<ArrayBufferLike> {
  if (ArrayBuffer.isView(x)) into.add(x.buffer);
  else if (x && typeof x === "object") for (const v of Object.values(x)) buffersIn(v, into);
  return into;
}

/** The answer without the dust's shared tile: the page has its own, the one its graphics card holds, and this side
 * needs its copy again for the next disc. */
export const bare = (c: GalaxyLightCloud): GalaxyLightCloud =>
  c.dust ? { ...c, dust: { ...c.dust, grain: { ...c.dust.grain, tile: { ...c.dust.grain.tile, bytes: new Uint8Array(0) } } } } : c;

if (typeof self !== "undefined" && typeof document === "undefined")
  self.onmessage = (ev: MessageEvent<CloudAsk>) => {
    const { id, chart, light, band, opts } = ev.data;
    const post = (a: CloudAnswer, move: Transferable[]) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(a, move);
    try {
      const out = bare(galaxyLightCloud(chart, light, band, opts));
      post({ id, out }, [...buffersIn(out)] as Transferable[]);
    } catch (e) {
      post({ id, error: String(e) }, []);
    }
  };
