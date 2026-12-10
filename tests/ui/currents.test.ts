// OC1: how a current line looks on the climate's map (warm, cold, or too slight to tell).
import { test } from "node:test";
import assert from "node:assert/strict";
import { currentTone } from "../../packages/ui-contract/src/climate.ts";

test("a current is warm or cold past one kelvin against its basin, mild under", () => {
  assert.equal(currentTone(4.2), "warm");
  assert.equal(currentTone(1), "warm");
  assert.equal(currentTone(-3), "cold");
  assert.equal(currentTone(0.4), "mild");
  assert.equal(currentTone(-0.99), "mild");
});
