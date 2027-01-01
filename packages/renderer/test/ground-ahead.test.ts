// Ground made ahead of whoever moves over it (GV8).
import { test } from "node:test";
import assert from "node:assert/strict";
import { farthestFrom, madeRound, mustSlow, nextMiddle, together } from "../src/index.ts";
import { groundMesh, onPatch, patchPoint, type Patch } from "../src/surface-patch.ts";

const MARS = 3_389_500;
const HALF = 1900;

test("the next middle is asked for early enough to go on at full speed, and holds whoever asked", () => {
  assert.equal(nextMiddle([0, 0], [500, 0], [30, 0], MARS), null, "well inside: nothing to ask for");
  const to = nextMiddle([0, 0], [750, 0], [80, 0], MARS)!;
  assert.ok(to[0] > 1500 && to[1] === 0);
  assert.ok(madeRound(to, HALF, 750, 0), "still on made ground when it comes at once");
  assert.ok(madeRound(to, HALF, HALF, 0), "and when it comes at the last moment");
  assert.ok((HALF - 750) / 80 > 12, "at 80 m/s there are twelve seconds to read it in");
});

test("a whole journey is on made ground, there and back, and ends at the frame's edge", () => {
  let mid: [number, number] = [0, 0];
  let moves = 0;
  const go = (x: number, v: number) => {
    const to = nextMiddle(mid, [x, 200], [v, 0], MARS);
    if (to) ((mid = to), moves++);
    assert.ok(madeRound(mid, HALF, x, 200), `at ${x} round ${mid}`);
  };
  for (let x = 0; x <= 50_000; x += 40) go(x, 40);
  const out = moves;
  for (let x = 50_000; x >= 0; x -= 40) go(x, -40);
  assert.ok(out > 20 && out < 40, `${out} moves in 50 km`);
  assert.ok(farthestFrom(MARS) === 60_000 && farthestFrom(500_000) === 10_000);
  const end = nextMiddle([59_000, 0], [59_900, 0], [40, 0], MARS);
  assert.ok(!end || Math.hypot(...end) <= 60_000);
});

test("one going too fast for the ground slows in time, never when going back in or standing", () => {
  assert.equal(mustSlow([0, 0], HALF, [0, 0], [80, 0], 3), false);
  assert.equal(mustSlow([0, 0], HALF, [1200, 0], [80, 0], 3), true);
  assert.equal(mustSlow([0, 0], HALF, [1800, 0], [-20, 0], 3), false);
  assert.equal(mustSlow([0, 0], HALF, [1890, 0], [0, 0], 3), false);
});

test("landforms seen from two places are each kept once", () => {
  assert.deepEqual(together([{ id: 1 }, { id: 2 }], [{ id: 2 }, { id: 3 }]), [{ id: 1 }, { id: 2 }, { id: 3 }]);
});

test("a patch round another middle is read, and meshed, where it lies", () => {
  const n = 5;
  const p = { n, half_m: 20, step_m: 10, about: [1000, -500], height_m: Float32Array.from({ length: 25 }, (_, k) => k % 5), floor_m: new Float32Array(25), cover: new Uint8Array(25), material: new Uint8Array(25), albedo: new Float32Array(25), missing: 0, tiles: [], spacing_m: 10, level: 3 } as unknown as Patch;
  assert.ok(onPatch(p, 1019, -519) && !onPatch(p, 0, 0));
  assert.equal(patchPoint(p, 1000, -500).z, 2);
  assert.ok(Math.abs(patchPoint(p, 1005, -500).z - 2.5) < 1e-6);
  const m = groundMesh("a", n, 20, 0, 1e9, (x, y) => patchPoint(p, x, y), 0, undefined, { about: [1000, -500] });
  assert.deepEqual([...m.positions.slice(0, 2)], [980, -520]);
  const open = groundMesh("b", n, 20, 10, 1e9, () => ({ z: 0, cover: 0, material: 0, albedo: 0, depth: 0 }), 0, undefined, { hole_about: [10, 0] });
  assert.ok(open.indices.length === (16 - 4) * 6, "the hole goes with its middle");
});
