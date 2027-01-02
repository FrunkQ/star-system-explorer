import assert from "node:assert/strict";
import test from "node:test";
import { rollGear, wheelsOut } from "../src/roll-gear.ts";

const box: [number[], number[]] = [[-10, -12, -3], [27, 12, 12]];

test("its tail clears the ground at the angle it touches, whatever the angle", () => {
  for (const nose of [0, 4, 9, 14]) {
    const g = rollGear(box, 5.5, nose);
    const a = (nose * Math.PI) / 180;
    assert.ok(g.leg_m * Math.cos(a) - g.main_m * Math.sin(a) > 0, `${nose} degrees`);
  }
});

test("its middle is between its main wheels and its nose wheel, and they stand level", () => {
  const g = rollGear(box, 5.5, 9);
  const mid = (box[0][0]! + box[1][0]!) / 2;
  assert.ok(g.legs[0]!.hinge[0] < mid && g.legs[2]!.hinge[0] > mid);
  assert.equal(g.legs[0]!.hinge[1], -g.legs[1]!.hinge[1]);
  for (const l of g.legs) assert.ok(Math.abs(l.hinge[2] - g.leg_m + g.under_m) < 1e-9);
});

test("they are away in the glide and down before the touch", () => {
  assert.equal(wheelsOut(100, 200), 0);
  assert.equal(wheelsOut(191, 200), 1);
  assert.equal(wheelsOut(191, null), 0);
});
