import { test } from "node:test";
import assert from "node:assert/strict";
import { faintLight, longerFor, LONGEST } from "../src/multi-exposure.ts";

// One round thing of `lum` spread `s` wide has a middle of lum / (8π² s²) over the unit squared.
const one = (lum: number, s = 1) => ({ lum: Float64Array.of(lum), sigma: Float32Array.of(s) });
const middle = (lum: number, s = 1) => lum / (8 * Math.PI ** 2 * s * s);

test("a faint thing alone is exposed until its middle is as bright as its kind is put at, a stream softer than a dwarf", () => {
  const cd = faintLight(one(5, 2), 10);
  assert.ok(Math.abs(cd / (middle(5, 2) / 100) - 1) < 1e-6, "its own middle, in metres");
  const scale = 1 / (400 * cd);
  assert.ok(Math.abs(longerFor("dwarfs", cd, scale) - 400) < 1e-6);
  assert.ok(Math.abs(longerFor("streams", cd, scale) - 140) < 1e-6);
});

test("one giant does not set the exposure alone, nor do many specks", () => {
  const lum = Float64Array.from([1e6, ...Array.from({ length: 50 }, () => 1)]);
  const cd = faintLight({ lum, sigma: new Float32Array(51).fill(1) }, 1);
  assert.ok(cd < middle(1e6) / 1.5 && cd > middle(1) * 100);
});

test("never shorter than the galaxy's own exposure, never past the longest, and nothing is claimed for what would still not show", () => {
  assert.equal(longerFor("dwarfs", 10, 1), 1);
  assert.equal(longerFor("dwarfs", 0.05 / LONGEST, 1), LONGEST);
  assert.equal(longerFor("streams", 1e-9, 1), 0, "a stream spread over megaparsecs");
  assert.equal(longerFor("streams", 0, 1), 0);
  assert.equal(faintLight({ lum: new Float64Array(0), sigma: new Float32Array(0) }, 1), 0);
});
