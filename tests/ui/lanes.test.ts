// Browser tests side by side, by the machine (lanes.mjs): this one (10 cores, 16 GB) at 100, 75, 50, 25, 10 and 5%.
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error plain JavaScript, as the runner is
import { lanesFor, watchFree } from "./lanes.mjs";

test("lanes follow the cores and the memory, never none", () => {
  const at = [1, 0.75, 0.5, 0.25, 0.1, 0.05];
  assert.deepEqual(at.map((f) => lanesFor(Math.max(1, Math.floor(10 * f)), 16 * f)), [2, 1, 1, 1, 1, 1]);
  assert.deepEqual([lanesFor(64, 16), lanesFor(8, 128), lanesFor(32, 64)], [4, 2, 8]);
});

test("free memory counts by its average over five minutes, and not at all where it cannot be read", () => {
  let gb: number | undefined = 6;
  const free = watchFree(() => gb);
  assert.ok(free.room());
  gb = 0.5;
  free.look();
  assert.ok(free.room(), "one dip");
  for (let i = 0; i < 30; i++) free.look();
  assert.ok(!free.room(), "five minutes short");
  gb = 6;
  for (let i = 0; i < 30; i++) free.look();
  assert.ok(free.room(), "free again");
  assert.ok(watchFree(() => undefined).room() && watchFree(() => NaN).room());
});
