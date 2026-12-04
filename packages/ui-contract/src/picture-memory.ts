// The world pictures memory budget (world pictures design section 4, accepted 1 Dec 2026): one budget for every
// picture kept in memory, by device. The world pictures store (WP1, WP2) and the sky store (Y5b, sky backdrop design
// section 5 question 4) count what they keep here, so a sky's texture comes out of the same budget as a world's
// ground. Each keeper drops its own oldest first when the total passes the budget.

/** Budgets by device, bytes (design 9A item 4): phone 96 MB, laptop 256 MB, desktop 1 GB, "More picture memory" 3 GB. */
export const PICTURE_BUDGET = { phone: 96 * 2 ** 20, laptop: 256 * 2 ** 20, desktop: 1024 * 2 ** 20, more: 3072 * 2 ** 20 } as const;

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
