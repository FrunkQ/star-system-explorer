// KR2: the kept-results store's budget by device (kept-results design 3.5).
import { test } from "node:test";
import assert from "node:assert/strict";
import { keptBudget } from "../src/budget.ts";

const MB = 1024 * 1024;

test("a phone, a laptop and a desktop get 48, 128 and 384 MB; an unknown device the laptop's", () => {
  assert.equal(keptBudget(1), 48 * MB);
  assert.equal(keptBudget(2), 48 * MB);
  assert.equal(keptBudget(4), 128 * MB);
  assert.equal(keptBudget(8), 384 * MB);
  assert.equal(keptBudget(undefined), 128 * MB);
  assert.equal(keptBudget(Number.NaN), 128 * MB);
});
