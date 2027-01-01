// The near water reaches as far as the baked ground, so no bare sea floor shows between it and the water beyond.
import { test } from "node:test";
import assert from "node:assert/strict";
import { nearSea, swellAt, swellSea, swellShare, trainsToDraw } from "../src/index.ts";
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

/** How high a mesh stands over a point, or null where it has nothing there. */
function over(m: { positions: Float32Array; indices: Uint32Array }, x: number, y: number, count = m.indices.length): number | null {
  for (let t = 0; t < count; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => m.indices[t + k]! * 3) as [number, number, number];
    const p = m.positions;
    const area = (p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[c]! - p[a]!) * (p[b + 1]! - p[a + 1]!);
    const u = ((x - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[c]! - p[a]!) * (y - p[a + 1]!)) / area;
    const v = ((p[b]! - p[a]!) * (y - p[a + 1]!) - (x - p[a]!) * (p[b + 1]! - p[a + 1]!)) / area;
    if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) return p[a + 2]! + u * (p[b + 2]! - p[a + 2]!) + v * (p[c + 2]! - p[a + 2]!);
  }
  return null;
}

test("the water cut fine for waves is the same water, the shore included, and the two pieces leave no gap", () => {
  const sea = nearSea(patch(3000, 50, 10, -130), patch(9000, 300, 40, -130), 3000, 6.371e6);
  const { rest, near } = swellSea(sea, 50);
  assert.ok(near);
  assert.equal(rest.indices.length, sea.indices.length, "every other look draws it whole");
  for (const [x, y] of [[3, 4], [-131, 20], [-190, 7], [-229, 33], [-260, 11], [710, -911], [1590, 3], [1610, 3], [-20, 1700], [2500, -2500]] as const) {
    const [was, fine, coarse] = [over(sea, x, y), over(near, x, y), over(rest, x, y, rest.true_count)];
    assert.ok(!(fine !== null && coarse !== null), `drawn once at ${x}, ${y}`);
    const now = fine ?? coarse;
    assert.equal(now === null, was === null, `water where it was at ${x}, ${y}`);
    if (was !== null) assert.ok(Math.abs(now! - was) < 1e-3, `level at ${x}, ${y}: ${now} was ${was}`);
  }
  // Fine at the middle, and no cell left out of step: every inside edge is shared by two triangles.
  const edges = new Map<string, number>();
  for (let t = 0; t < near.indices.length; t += 3)
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
      const [i, j] = [near.indices[t + a]!, near.indices[t + b]!];
      const e = i < j ? `${i},${j}` : `${j},${i}`;
      edges.set(e, (edges.get(e) ?? 0) + 1);
    }
  for (const [e, n] of edges) {
    if (n === 2) continue;
    const [i] = e.split(",").map(Number) as [number];
    const [x, y] = [near.positions[i * 3]!, near.positions[i * 3 + 1]!];
    assert.ok(Math.abs(x) > 1599 || Math.abs(y) > 1599 || x < -129, `an open edge at ${x}, ${y}`);
  }
  assert.ok(near.positions.length / 3 < 110_000, "few enough corners for a phone");
});

test("where the ground has gone further on, the waves stand about its new middle", () => {
  const all = patch(12000, 50, 10);
  const sea = nearSea(all, all, 3000, 6.371e6, { about: [5000, -2000], at: () => all });
  const { near } = swellSea(sea, 50, 5000, -2000, [5000, -2000]);
  assert.deepEqual([near!.swell.x, near!.swell.y], [5000, -2000]);
  assert.ok(over(near!, 5003, -1996) !== null && over(near!, 3, 4) === null);
  assert.equal(swellShare(near!.swell, 5000, -2000, 1e4), 1);
});

test("no water near the middle leaves the sea as it was", () => {
  const sea = nearSea(patch(3000, 50, 10, 2000), patch(9000, 300, 40, 2000), 3000, 6.371e6);
  assert.equal(swellSea(sea, 50).near, null);
});

test("what floats rides the waves that are drawn", () => {
  const { trains } = trainsToDraw({ trains: [{ wavelength_m: 100, amplitude_m: 1.5, period_s: 8, dir_deg: 30 }] }, []);
  const [x, y, t] = [12, -7, 3.2];
  const at = swellAt(trains, x, y, t);
  // Its slope is how its height changes, and it moves on one wavelength in one period.
  const d = 1e-4;
  assert.ok(Math.abs((swellAt(trains, x + d, y, t).rise_m - at.rise_m) / d - at.east) < 1e-4);
  assert.ok(Math.abs((swellAt(trains, x, y + d, t).rise_m - at.rise_m) / d - at.north) < 1e-4);
  assert.ok(Math.abs(swellAt(trains, x, y, t + 8).rise_m - at.rise_m) < 1e-9);
  let most = 0;
  for (let k = 0; k < 80; k++) most = Math.max(most, swellAt(trains, x, y, k / 10).rise_m);
  assert.ok(Math.abs(most - 1.5) < 0.01);
  // Shallow water holds it down, so a trough never bares the floor.
  for (let k = 0; k < 80; k++) assert.ok(Math.abs(swellAt(trains, x, y, k / 10, 1).rise_m) <= 0.4 + 1e-9);
  // The cut water carries all of a long wave near its middle, none of a ripple, and none of anything at its rim.
  const s = { x: 0, y: 0, reach_m: 1200, cell_m: 2.3 };
  assert.equal(swellShare(s, 10, 0, 100), 1);
  assert.equal(swellShare(s, 10, 0, 5), 0);
  assert.equal(swellShare(s, 1190, 0, 400), 0);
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
