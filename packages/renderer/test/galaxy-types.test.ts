import { test } from "node:test";
import assert from "node:assert/strict";
import { youngShare, bvTemperature } from "../src/galaxy-types.ts";

test("young stars: a galaxy forming none has none, and more forming is more of its light", () => {
  assert.equal(youngShare(1e10, 0), 0);
  assert.ok(youngShare(1e10, 1) > youngShare(1e10, 0.1));
});

test("colour from B-V: a red galaxy is cooler than a blue one", () => {
  assert.ok(bvTemperature(1.0) < bvTemperature(0.3));
  assert.ok(Math.abs(bvTemperature(0.65) - 5800) < 300, String(bvTemperature(0.65)));
});
