// A giant's finer face (giant-detail.ts `detailGiant`) made off the page's own thread. Laying a giant's storm patches,
// turning its storms and drawing its curls is per-pixel work over a 1024-wide face, a second or more on a laptop, and
// a giant's face is made up to four times as it is read (the face, the mixed face's source, the folds' and the traced
// still's). On the page's thread that held every press and every frame for the whole of it (AC-ProArt, 7 Dec 2026:
// frames of 1.5 and 2.6 s straight after a press in System True). The answer is the same function's, pixel for pixel.

import { detailGiant, type GiantFacts } from "./giant-detail.ts";
import type { AirFlow, Rgb } from "./true-air.ts";
import type { TrueTexture } from "./true-look.ts";

export type DetailOpts = { deep?: Rgb | null; tint?: Rgb | null; width?: number; source?: boolean };
/** The giant's colours go as a table of the condensates its patches name (a function cannot cross to the worker). */
export type DetailAsk = { id: number; base: TrueTexture; flow?: AirFlow; g: GiantFacts; colours: [string, Rgb | null][]; opts: DetailOpts };
export type DetailAnswer = { id: number; out?: ReturnType<typeof detailGiant>; error?: string };

const post = (a: DetailAnswer, move: Transferable[]) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(a, move);

self.onmessage = (ev: MessageEvent<DetailAsk>) => {
  const q = ev.data;
  try {
    const table = new Map(q.colours);
    const out = detailGiant(q.base, q.flow, q.g, (name) => table.get(name) ?? null, q.opts);
    const move = new Set<ArrayBufferLike>([out.tex.data.buffer]);
    if (out.flow) for (const a of [out.flow.east, out.flow.north, out.flow.rowEast]) move.add(a.buffer);
    post({ id: q.id, out }, [...move] as Transferable[]);
  } catch (e) {
    post({ id: q.id, error: String(e) }, []);
  }
};
