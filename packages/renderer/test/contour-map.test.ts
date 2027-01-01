import assert from "node:assert/strict";
import { test } from "node:test";
import { contourSheet, contourStep, patchReader } from "../src/contour-map.ts";
import type { Patch } from "../src/surface-patch.ts";

const N = 81;
const HALF = 1000;
/** A patch whose ground is `h(x, y)` and whose liquid stands at `sea`. */
function patch(h: (x: number, y: number) => number, sea = -Infinity): Patch {
  const floor_m = new Float32Array(N * N);
  const height_m = new Float32Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const z = h(-HALF + (2 * HALF * i) / (N - 1), -HALF + (2 * HALF * j) / (N - 1));
      floor_m[j * N + i] = z;
      height_m[j * N + i] = Math.max(z, sea);
    }
  return { n: N, half_m: HALF, step_m: (2 * HALF) / (N - 1), spacing_m: 25, level: 0, height_m, floor_m, cover: new Uint8Array(N * N), material: new Uint8Array(N * N), albedo: new Float32Array(N * N), missing: 0, tiles: [] } as Patch;
}
const whole = { x: 0, y: 0, half_x: HALF, half_y: HALF };
const hill = (x: number, y: number) => 500 * Math.exp(-((x - 300) ** 2 + (y - 400) ** 2) / 200 ** 2);

test("the step between lines is a round number that draws the range in a couple of dozen lines or fewer", () => {
  assert.equal(contourStep(0), 1);
  assert.equal(contourStep(240), 10);
  assert.equal(contourStep(500), 50);
  assert.equal(contourStep(8848), 500);
  for (const r of [3, 77, 1234, 21000]) assert.ok(r / contourStep(r) <= 24 && /^[125]0*$/.test(String(contourStep(r))), String(r));
});

test("every line lies at its own height, every fifth is an index line with that height on it", () => {
  const p = patch(hill);
  const s = contourSheet(p, whole);
  const read = patchReader(p, p.height_m);
  const at = (x: number, y: number) => read((2 * x - 1) * HALF, (1 - 2 * y) * HALF);
  const off = (seg: Float32Array, step: number) => {
    assert.ok(seg.length > 0);
    for (let q = 0; q < seg.length; q += 2) {
      const h = at(seg[q]!, seg[q + 1]!) / step;
      assert.ok(Math.abs(h - Math.round(h)) * step < 0.1 * s.step_m, `${h * step} m is no line`);
    }
  };
  off(s.lines, s.step_m);
  off(s.index, 5 * s.step_m);
  assert.ok(s.labels.length > 0);
  for (const l of s.labels) {
    assert.ok(Math.abs(at(l.x, l.y) - l.height_m) < 0.1 * s.step_m);
    assert.ok(l.turn_deg > -90 && l.turn_deg <= 90, "never upside down");
  }
});

test("a hill has one cross, on its top, north and east where the ground has it", () => {
  const s = contourSheet(patch(hill), whole);
  assert.equal(s.tops.length, 1);
  assert.ok(Math.abs(s.tops[0]!.x - 0.65) < 0.02 && Math.abs(s.tops[0]!.y - 0.3) < 0.02, JSON.stringify(s.tops));
  assert.ok(Math.abs(s.tops[0]!.height_m - 500) < 5);
});

test("liquid carries a shore and no height lines; level ground has none at all", () => {
  const s = contourSheet(patch(hill, 100), whole);
  assert.ok(s.shore.length > 0);
  const p = patch(hill);
  const read = patchReader(p, p.height_m);
  for (const seg of [s.lines, s.index]) for (let q = 0; q < seg.length; q += 2) assert.ok(read((2 * seg[q]! - 1) * HALF, (1 - 2 * seg[q + 1]!) * HALF) > 95);
  const flat = contourSheet(patch(() => 12), whole);
  assert.equal(flat.lines.length + flat.index.length + flat.tops.length, 0);
});
