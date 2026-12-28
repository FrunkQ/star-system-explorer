import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_GLASS, GLASS_MOST, glassReach, readGlass, throughGlass } from "../src/index.ts";

test("the glass leaves the middle alone, bows the edges in and the corners in most", () => {
  assert.deepEqual(throughGlass(0.5, 0.5, 1), [0.5, 0.5]);
  assert.deepEqual(throughGlass(0.1, 0.9, 0), [0.1, 0.9], "no glass, nothing moves");
  const side = throughGlass(1, 0.5, 1)[0];
  const corner = throughGlass(1, 1, 1);
  assert.ok(Math.abs(side - (1 + GLASS_MOST / 2)) < 1e-12);
  assert.ok(corner[0] > side && corner[0] === corner[1], "past the picture's edge there, so the tube's dark rim shows");
  // Nothing moves further than the filter has room for.
  const [w, h] = [1600, 900];
  for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) {
    const [u, v] = throughGlass(i / 20, j / 20, 1);
    assert.ok(Math.abs(u - i / 20) * w <= glassReach(w, h, 1) + 1e-9 && Math.abs(v - j / 20) * h <= glassReach(w, h, 1) + 1e-9);
  }
});

test("a kept strength is read back, and anything else is the usual one", () => {
  assert.equal(readGlass("0"), 0);
  assert.equal(readGlass("0.75"), 0.75);
  for (const bad of [null, "", "x", "2", -1, NaN]) assert.equal(readGlass(bad), DEFAULT_GLASS);
});
