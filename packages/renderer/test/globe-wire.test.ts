// A world in Wireframe (WF2): the coarse globe's facets, its coasts where liquid meets ground, and its height contours,
// by marching squares; heights never raise the globe (true slopes).
import { test } from "node:test";
import assert from "node:assert/strict";
import { globeWire, march, WIRE_GLOBE_GRID } from "../src/globe-wire.ts";
import type { Prepared } from "../src/surface.ts";

test("marching squares: a straight shore across a grid is one segment a cell, placed between the samples", () => {
  const s = 4;
  const out: number[] = [];
  // Wet (−1) on the left two columns, dry (+1) on the right two: the crossing is halfway between x = 1 and x = 2.
  march(s, (k) => (k % s < 2 ? -1 : 1), 0, (x, y) => [x, y, 0], out);
  assert.equal(out.length / 6, s - 1, "one segment in each of the three cells the shore crosses");
  for (let i = 0; i < out.length; i += 3) assert.equal(out[i], 1.5);
  const none: number[] = [];
  march(s, () => 1, 0, (x, y) => [x, y, 0], none);
  assert.equal(none.length, 0, "no shore, no line");
  const gap: number[] = [];
  march(s, (k) => (k === 5 ? NaN : k % s < 2 ? -1 : 1), 0, (x, y) => [x, y, 0], gap);
  assert.ok(gap.length < out.length, "a cell with an unknown corner is left out");
});

test("the Wireframe globe: facets on the unit sphere, a coast where water meets ground, contours on the ground", () => {
  const s = 8;
  const face = (f: number) => ({
    s,
    rgb: new Uint8ClampedArray(s * s * 3),
    normal: new Float32Array(s * s * 3),
    // Face 0: the left half under water; every face: height rising across it.
    elev: Float32Array.from({ length: s * s }, (_, k) => (k % s) * 100),
    cover: Uint8Array.from({ length: s * s }, (_, k) => (f === 0 && k % s < s / 2 ? 1 : 0)),
    albedo: new Float32Array(s * s),
    tile: {} as never,
  });
  const p = { globe: {} as never, samples: s, faces: [0, 1, 2, 3, 4, 5].map(face), lowest_m: 0, highest_m: 700 } as Prepared;
  const w = globeWire(p);
  const G = WIRE_GLOBE_GRID;
  assert.equal(w.positions.length / 3, 6 * (G + 1) * (G + 1));
  assert.equal(w.index.length / 3, 6 * G * G * 2);
  for (let i = 0; i < w.positions.length; i += 3) assert.ok(Math.abs(Math.hypot(w.positions[i]!, w.positions[i + 1]!, w.positions[i + 2]!) - 1) < 1e-6, "true round shape");
  assert.equal(w.coast.length / 6, s - 1, "one coast segment a cell row on the wet face, none elsewhere");
  assert.ok(w.contours.length > 0);
  assert.ok(w.grid.length > 0);
});
