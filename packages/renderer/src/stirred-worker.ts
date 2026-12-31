// The stirred still's work on the processor, off the page's own thread (track WS, package WS5): filing the carry
// table for the GPU (Saturn's takes most of a second) and halving the face into the levels the still is read from. On the page's thread either held the tab still for seconds (AC-ProArt, 28 Nov).

import type { CarryTable } from "./stirred-carry.ts";
import { packCarry, type PackedCarry } from "./stirred-pack.ts";
import { levelSheet, type LevelSheet } from "./stirred-still.ts";
import type { TrueTexture } from "./true-look.ts";

export type StirWork =
  | { op: "pack"; table: CarryTable }
  | { op: "levels"; face: TrueTexture };
export type StirAsk = StirWork & { id: number };
export type StirAnswer = { id: number; packed?: Omit<PackedCarry, "table">; sheet?: LevelSheet; error?: string };


const post = (a: StirAnswer, move: Transferable[]) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(a, move);

self.onmessage = (ev: MessageEvent<StirAsk>) => {
  const q = ev.data;
  try {
    if (q.op === "pack") {
      const { table: _t, ...packed } = packCarry(q.table);
      post({ id: q.id, packed }, [packed.u, packed.psiN, packed.psiS, packed.storms, packed.eddies, packed.grid, packed.rates, packed.list, packed.ages].map((x) => x.buffer));
    } else {
      const sheet = levelSheet(q.face);
      post({ id: q.id, sheet }, [sheet.data.buffer]);
    }
  } catch (e) {
    post({ id: q.id, error: String(e) }, []);
  }
};
