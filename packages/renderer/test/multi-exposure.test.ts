import { test } from "node:test";
import assert from "node:assert/strict";
import { faintLight, longerFor, LONGEST, wholeDwarfs } from "../src/multi-exposure.ts";
import { dwarfLights } from "../src/strewn.ts";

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

test("the brightest dwarf is not burnt to a white ball, however many faint ones there are", () => {
  const lum = Float64Array.from([1e6, ...Array.from({ length: 2000 }, () => 1)]);
  const cd = faintLight({ lum, sigma: new Float32Array(2001).fill(1) }, 1);
  const scale = 1 / (100 * cd);
  assert.ok(middle(1e6) * scale * longerFor("dwarfs", cd, scale) < 1.7);
});

test("a dwarf's lights hold all its light, half of it inside its half-light radius, and add up to one dwarf again", () => {
  const all = dwarfLights(7);
  assert.ok(Math.abs(all.reduce((a, l) => a + l.share, 0) - 1) < 1e-9);
  const within = all.reduce((a, l) => a + l.share * (l.grain ? Number(Math.hypot(l.at[0], l.at[1]) < 1) : 1 - Math.exp(-0.5 / l.size ** 2)), 0);
  assert.ok(Math.abs(within - 0.5) < 0.05, String(within));
  const flat = Math.cbrt(0.7);
  const two = [...all, ...dwarfLights(8)];
  const whole = wholeDwarfs(Float32Array.from(two, (l) => 2 * l.size * (l.grain ? 1 : flat)), Float64Array.from(two, (l) => 5 * l.share));
  assert.deepEqual([...whole.sigma].map((s) => Math.round(s * 1e4) / 1e4), [2, 2]);
  assert.ok([...whole.lum].every((l) => Math.abs(l - 5) < 1e-9));
});

test("never shorter than the galaxy's own exposure, never past the longest, and nothing is claimed for what would still not show", () => {
  assert.equal(longerFor("dwarfs", 10, 1), 1);
  assert.equal(longerFor("dwarfs", 0.05 / LONGEST, 1), LONGEST);
  assert.equal(longerFor("streams", 1e-9, 1), 0, "a stream spread over megaparsecs");
  assert.equal(longerFor("streams", 0, 1), 0);
  assert.equal(faintLight({ lum: new Float64Array(0), sigma: new Float32Array(0) }, 1), 0);
});
