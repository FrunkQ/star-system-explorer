// How dirty a vehicle is (GV5): the more it is driven the more, sooner on wet ground, in the ground's own colour.
import assert from "node:assert/strict";
import { test } from "node:test";
import { dirtOf, drivenIn } from "../src/index.ts";

const MARS = [0.3, 0.14, 0.07] as [number, number, number];
test("dirt grows with the distance driven, never past all of it, and mud comes sooner than dust", () => {
  const at = (driven_m: number, wet = 0) => dirtOf({ id: "u:1/c:hare", driven_m, soil: MARS, wet });
  assert.deepEqual(at(0), at(0));
  assert.ok(at(0).share >= 0.18 && at(0).share <= 0.45);
  let was = 0;
  for (const m of [0, 500, 5000, 50000, 5e6]) (assert.ok(at(m).share > was && at(m).share <= 1), (was = at(m).share));
  assert.ok(at(5000, 1).share > at(5000).share + 0.2);
  assert.deepEqual(at(0).rgb, MARS);
  assert.ok(at(0, 1).rgb.every((v, i) => v < MARS[i]!));
});
test("the distance is what its log says it drove, up to the date asked for", () => {
  const drive = (from_s: number) => ({ from_s, state: { kind: "landed", drove: [[0, 0, 0], [60, 0, 1], [120, 1, 1]] } });
  const log = { pieces: [drive(100), { from_s: 200, state: { kind: "landed" } }, drive(300)] };
  const one = (2 * Math.PI * 1e6) / 180;
  assert.ok(Math.abs(drivenIn(log, 1e6) - 2 * one) < 10);
  assert.ok(Math.abs(drivenIn(log, 1e6, 250) - one) < 10);
  assert.equal(drivenIn(null, 1e6), 0);
});
