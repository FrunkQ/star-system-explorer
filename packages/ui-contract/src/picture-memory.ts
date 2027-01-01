// The world pictures memory budget (world pictures design section 4, accepted 1 Dec 2026): one budget for every
// picture kept in memory, by device. The world pictures store (WP1, WP2) and the sky store (Y5b, sky backdrop design
// section 5 question 4) count what they keep here, so a sky's texture comes out of the same budget as a world's
// ground. Each keeper drops its own oldest first when the total passes the budget.
import type { SurfaceTile } from "./globe.ts";

/**
 * Budgets by device, bytes. A desktop's was 1 GB in the design (9A item 4), but nothing ever set it and the worlds'
 * ground was not counted at all, so a system's worlds took over a gigabyte (MEM1, 31 Dec 2026). It is now what the
 * graphics side allows itself (texture-ladder-gpu.ts), and everything a world keeps in the page is counted.
 */
export const PICTURE_BUDGET = { laptop: 256 * 2 ** 20, desktop: 448 * 2 ** 20, more: 3072 * 2 ** 20 } as const;

/** The budget for `navigator.deviceMemory` (GB; at most 8 in most browsers, absent in Firefox and Safari). */
export const pictureBudgetFor = (memory_gb: number | undefined): number => (memory_gb !== undefined && memory_gb >= 8 ? PICTURE_BUDGET.desktop : PICTURE_BUDGET.laptop);

const keepers = new Map<string, () => number>();
let budget: number = PICTURE_BUDGET.laptop;

/** A keeper of pictures counts its bytes here (the same name again replaces it). */
export function countPictures(name: string, bytes: () => number): void {
  keepers.set(name, bytes);
}

/** Every keeper's bytes now, and the total. */
export function picturesKept(): { by: Record<string, number>; total: number } {
  const by: Record<string, number> = {};
  let total = 0;
  for (const [k, f] of keepers) total += by[k] = f();
  return { by, total };
}

/** The budget in force, bytes. */
export function pictureBudget(): number {
  return budget;
}

/** Set the budget (the device's tier, or the "More picture memory" switch). */
export function setPictureBudget(bytes: number): void {
  if (bytes > 0) budget = bytes;
}

/** Over budget: a keeper should drop its oldest. */
export function overPictureBudget(): boolean {
  return picturesKept().total > budget;
}

/** Whether `bytes` more fit in the budget: asked before anything is made ahead of its being wanted. */
export function pictureRoom(bytes: number): boolean {
  return picturesKept().total + bytes <= budget;
}

// ------------------------------------------------------------------ the kernel's ground, held by more than one store

type GroundHolder = { tiles: () => Iterable<SurfaceTile>; give: () => boolean; /** Kept only in case it is asked for again: it gives way to what is made ready. */ spare?: boolean };
const holders: GroundHolder[] = [];

/**
 * A store that keeps the kernel's ground tiles whole (the session's answers, a world's surface with its colours laid
 * on). Two stores' tiles share the kernel's arrays, so all of them are counted together, each array once. `give` lets
 * its oldest world go and says whether it had one to spare; holders named first give first.
 */
export function groundHeldBy(h: GroundHolder): () => void {
  holders.push(h);
  return () => void holders.splice(holders.indexOf(h), 1);
}

/** What the ground tiles held by every store weigh, each array once. */
export function groundBytes(): number {
  const seen = new Set<ArrayBufferLike>();
  let n = 0;
  for (const h of holders)
    for (const t of h.tiles())
      for (const v of Object.values(t)) {
        if (!ArrayBuffer.isView(v) || seen.has(v.buffer)) continue;
        seen.add(v.buffer);
        n += v.buffer.byteLength;
      }
  return n;
}
countPictures("ground", groundBytes);

/** `pictureRoom`, with the ground kept only in case it is asked for again let go for it. */
export function makePictureRoom(bytes: number): boolean {
  for (const h of holders) if (h.spare) while (!pictureRoom(bytes) && h.give());
  return pictureRoom(bytes);
}

/** Let ground go, oldest world first, until every picture kept is within the budget or no store has one to spare. */
export function trimGround(): void {
  for (const h of holders) while (overPictureBudget() && h.give());
}
