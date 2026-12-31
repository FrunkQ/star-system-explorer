// The near water reaches as far as the baked ground, so no bare sea floor shows between it and the water beyond.
import { test } from "node:test";
import assert from "node:assert/strict";
import { nearSea } from "../src/index.ts";
import { RUNS_ON } from "../src/surface-patch.ts";
import type { Patch } from "../src/surface-patch.ts";

/** A patch of open water, its floor `deep` metres down, but for land west of `shore_m`. */
function patch(half_m: number, step_m: number, deep: number, shore_m = -Infinity): Patch {
  const n = Math.round((2 * half_m) / step_m) + 1;
  const wet = Array.from({ length: n * n }, (_, k) => -half_m + (k % n) * step_m >= shore_m);
  return {
    n, half_m, step_m, spacing_m: step_m,
    height_m: Float32Array.from(wet, (w) => (w ? 0 : 5)), floor_m: Float32Array.from(wet, (w) => (w ? -deep : 5)),
    cover: Uint8Array.from(wet, (w) => (w ? 1 : 0)), material: new Uint8Array(n * n), albedo: new Float32Array(n * n).fill(0.1),
  } as unknown as Patch;
}

test("the near water runs out to the baked ground's edge on every side, level and wet", () => {
  const sea = nearSea(patch(6000, 100, 10), patch(30000, 300, 40), 9686, 6.371e6);
  const used = new Set(sea.indices);
  let [east, north, west, south] = [0, 0, 0, 0];
  for (const k of used) {
    const [x, y] = [sea.positions[k * 3]!, sea.positions[k * 3 + 1]!];
    ((east = Math.max(east, x)), (north = Math.max(north, y)), (west = Math.min(west, x)), (south = Math.min(south, y)));
    assert.ok(sea.wet[k]! > 0.5, "wet");
    // Sea level, less the world's curve.
    assert.ok(Math.abs(sea.positions[k * 3 + 2]! + Math.hypot(x, y) ** 2 / (2 * 6.371e6)) < 0.01, `level at ${x}, ${y}`);
  }
  for (const reach of [east, north, -west, -south]) assert.ok(reach >= 9686 && reach < 9800, `reaches ${reach} m`);
  const at = (x: number) => [...used].find((k) => sea.positions[k * 3] === x && sea.positions[k * 3 + 1] === 0)!;
  assert.equal(sea.depth[at(5000)], 10, "the near patch's own depth inside it");
  assert.equal(sea.depth[at(8000)], 40, "the coarser patch's beyond");
});

test("a near patch that reaches past the baked ground is as it was, and dry land past it gets no water", () => {
  assert.equal(nearSea(patch(6000, 100, 10), patch(30000, 300, 40), 6000, 6.371e6).grid, 121);
  const sea = nearSea(patch(6000, 100, 10), patch(30000, 300, 40, 0), 9686, 6.371e6);
  const west = Math.min(...[...new Set(sea.indices)].map((k) => sea.positions[k * 3]!));
  // The sheet runs on under the land for two cells past its last wet sample (`wetOnly`), 5 m down, and shows over none of it.
  assert.ok(west >= -6201, `no water far in under the land to the west: ${west}`);
  for (const k of new Set(sea.indices)) if (sea.positions[k * 3]! < -6001) assert.ok(sea.positions[k * 3 + 2]! < 0, "under the land, which stands at 5 m");
});

test("water that runs on past its last wet sample says so, and still counts as wet", () => {
  const sea = nearSea(patch(6000, 100, 10), patch(30000, 300, 40, 0), 9686, 6.371e6);
  let [own, on] = [0, 0];
  for (const k of new Set(sea.indices)) {
    const [x, wet] = [sea.positions[k * 3]!, sea.wet[k]!];
    assert.ok(wet > 0.5, "wet");
    // True leaves it out past the baked ground, where it lay over the land in a grey band (gpu-surface.ts).
    if (x < -6001) (on++, assert.ok(wet > (1 + RUNS_ON) / 2, `runs on at ${x}: ${wet}`));
    else if (Math.abs(x) < 5900 && Math.abs(sea.positions[k * 3 + 1]!) < 5900) (own++, assert.equal(wet, 1, `the water's own at ${x}`));
  }
  assert.ok(own > 1000 && on > 50, `${own} its own, ${on} run on`);
});
