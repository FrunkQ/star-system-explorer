// MEM1: everything a world keeps in the page counts in one budget. The kernel's ground is counted once however many
// stores hold it, and goes oldest world first, what is only spare before what was made ready.
import { test } from "node:test";
import assert from "node:assert/strict";
import { groundBytes, groundHeldBy, makePictureRoom, PICTURE_BUDGET, pictureBudgetFor, picturesKept, setPictureBudget, trimGround } from "../src/picture-memory.ts";
import type { SurfaceTile } from "../src/globe.ts";

const MB = 2 ** 20;
const tile = (): SurfaceTile => ({ elevation_dm: new Int32Array(MB / 4), hash: "x" }) as unknown as SurfaceTile;
const store = (spare: boolean, least: number) => {
  const kept: SurfaceTile[] = [];
  const stop = groundHeldBy({ tiles: () => kept, give: () => kept.length > least && !!kept.shift(), ...(spare ? { spare } : {}) });
  return { kept, stop };
};

test("ground held by two stores is counted once, with what each adds to it", () => {
  const [a, b] = [store(true, 0), store(false, 0)];
  const before = groundBytes();
  const t = tile();
  a.kept.push(t);
  b.kept.push({ ...t, ground_rgb: new Float32Array(MB / 4) } as SurfaceTile);
  assert.equal(groundBytes() - before, 2 * MB);
  assert.equal(picturesKept().by.ground, groundBytes());
  (a.stop(), b.stop());
  assert.equal(groundBytes(), before);
});

test("over the budget the oldest worlds go, never the last few; room is made from spare ground alone", () => {
  setPictureBudget(6 * MB);
  const [spare, shown] = [store(true, 1), store(false, 2)];
  for (let i = 0; i < 4; i++) (spare.kept.push(tile()), shown.kept.push(tile()));
  const newest = [spare.kept.at(-1), shown.kept.at(-1)];
  trimGround();
  assert.deepEqual([spare.kept.length, shown.kept.length], [2, 4]);
  assert.deepEqual([spare.kept.at(-1), shown.kept.at(-1)], newest);
  assert.equal(makePictureRoom(MB), true);
  assert.deepEqual([spare.kept.length, shown.kept.length], [1, 4]);
  assert.equal(makePictureRoom(3 * MB), false, "what was made ready is not given up for more");
  assert.equal(shown.kept.length, 4);
  setPictureBudget(MB);
  trimGround();
  assert.deepEqual([spare.kept.length, shown.kept.length], [1, 2]);
  (spare.stop(), shown.stop());
  setPictureBudget(PICTURE_BUDGET.laptop);
});

test("the budget by device: unknown and small keep the laptop's", () => {
  assert.equal(pictureBudgetFor(undefined), PICTURE_BUDGET.laptop);
  assert.equal(pictureBudgetFor(4), PICTURE_BUDGET.laptop);
  assert.equal(pictureBudgetFor(8), PICTURE_BUDGET.desktop);
});
