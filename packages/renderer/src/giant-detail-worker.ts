// A giant's finer face (giant-detail.ts `detailGiant`) made off the page's own thread. Laying a giant's storm patches,
// turning its storms and drawing its curls is per-pixel work over a 1024-wide face, a second or more on a laptop, and
// a giant's face is made up to four times as it is read (the face, the mixed face's source, the folds' and the traced
// still's). On the page's thread that held every press and every frame for the whole of it (AC-ProArt, 7 Dec 2026:
// frames of 1.5 and 2.6 s straight after a press in System True). The answer is the same function's, pixel for pixel.
// The same worker makes a rocky world's ground picture (true-look.ts `trueSurface`) and a stirred giant's mixed face
// (mixed-face.ts `mixedFace`), the two per-pixel makes still on the page after that (AC-ProArt live, 7 Dec 2026:
// frames of 0.3 to 0.7 s a few seconds after a press, all under them).

import { detailGiant, type GiantFacts } from "./giant-detail.ts";
import type { AirFlow, Rgb } from "./true-air.ts";
import { trueSurface, type TrueTexture } from "./true-look.ts";
import { mixedFace, type KeptStorm, type MixingProfile } from "./mixed-face.ts";
import type { SurfaceTile } from "../../ui-contract/src/index.ts";
import type { StainHue } from "./stain-look.ts";

export type DetailOpts = { deep?: Rgb | null; tint?: Rgb | null; width?: number; source?: boolean };
/** The giant's colours go as a table of the condensates its patches name (a function cannot cross to the worker). */
export type DetailAsk = { id: number; op?: "detail"; base: TrueTexture; flow?: AirFlow; g: GiantFacts; colours: [string, Rgb | null][]; opts: DetailOpts };
export type SurfaceAsk = { id: number; op: "surface"; tiles: readonly SurfaceTile[]; width: number; height: number; stains: readonly StainHue[] };
export type MixedAsk = { id: number; op: "mixed"; face: TrueTexture; p: MixingProfile; radius_m: number; storms: KeptStorm[] };
export type FaceAsk = DetailAsk | SurfaceAsk | MixedAsk;
export type DetailAnswer = { id: number; out?: ReturnType<typeof detailGiant>; error?: string };
export type FaceAnswer = { id: number; out?: unknown; error?: string };

const post = (a: FaceAnswer, move: Transferable[]) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(a, move);

/** The pictures' own buffers in a texture, to move back rather than copy. */
function buffersOf(t: TrueTexture | null, move: Set<ArrayBufferLike>) {
  if (!t) return;
  move.add(t.data.buffer);
  for (const f of t.faces?.faces ?? []) for (const x of f?.samples ?? []) (move.add(x.rgbk.buffer), move.add(x.height_m.buffer));
}

self.onmessage = (ev: MessageEvent<FaceAsk>) => {
  const q = ev.data;
  try {
    if (q.op === "surface") {
      const out = trueSurface(q.tiles, q.width, q.height, q.stains);
      const move = new Set<ArrayBufferLike>();
      buffersOf(out, move);
      return post({ id: q.id, out }, [...move] as Transferable[]);
    }
    if (q.op === "mixed") {
      const out = mixedFace(q.face, q.p, q.radius_m, q.storms);
      const move = new Set<ArrayBufferLike>();
      buffersOf(out, move);
      // Its untouched parts may share the source face's buffers (copied in, so the worker's own): moved all the same.
      return post({ id: q.id, out }, [...move] as Transferable[]);
    }
    const table = new Map(q.colours);
    const out = detailGiant(q.base, q.flow, q.g, (name) => table.get(name) ?? null, q.opts);
    const move = new Set<ArrayBufferLike>([out.tex.data.buffer]);
    if (out.flow) for (const a of [out.flow.east, out.flow.north, out.flow.rowEast]) move.add(a.buffer);
    post({ id: q.id, out }, [...move] as Transferable[]);
  } catch (e) {
    post({ id: q.id, error: String(e) }, []);
  }
};
