// The renderer's beds are the kernel's: the same vectors as sse-surface ground_tests beds_match_their_vectors_and_tile_the_column.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bedAt, bedHere } from "../src/ground-beds.ts";
import { seedOf } from "../src/place-noise.ts";

test("beds match the kernel's pinned vectors and tile the column", () => {
  const seed = seedOf("sse4");
  const pick = (b: ReturnType<typeof bedAt>) => [b.index, b.base_m, b.top_m, b.hardness, b.soluble];
  assert.deepEqual(pick(bedAt(seed, 0, 10, 0.6, 0.7, 0.3)), [-1, -10.53180518746376, 1.3399693369865417, 1, true]);
  assert.deepEqual(pick(bedAt(seed, 123.4, 10, 0.6, 0.7, 0.3)), [12, 121.36538672447205, 128.75006860494614, 1, true]);
  assert.deepEqual(pick(bedAt(seed, -55.5, 2, 0.5, 0.4, 0)), [-28, -56.30818161964417, -53.80323840379715, 1, false]);
  let last = bedAt(seed, -100, 10, 0.6, 0.7, 0.3);
  for (let s = -100; s < 2000; s += 0.37) {
    const x = bedAt(seed, s, 10, 0.6, 0.7, 0.3);
    assert.ok(x.base_m <= s && s < x.top_m);
    if (x.index !== last.index) (assert.equal(x.index, last.index + 1), assert.equal(x.base_m, last.top_m));
    last = x;
  }
  assert.equal(bedHere(seed, undefined, 0, 0, 0), undefined);
});
