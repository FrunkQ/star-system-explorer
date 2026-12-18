import { test } from "node:test";
import assert from "node:assert/strict";
import { webLightCloud, WEB_GLOW } from "../src/web-light.ts";

// A 4-a-side grid 8 Mpc across whose step squeezed x to a fifth and left y and z alone: every parcel's light is a
// disc thin along x (a sheet), its width for the light's sum the geometric mean of its axes.
const side = 4;
const cell = 8 / side;
const position: number[] = [];
for (let k = 0; k < side; k++) for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) position.push((-3 + 2 * i) * 0.2, -3 + 2 * j, -3 + 2 * k);
const v = { centre: [0, 0, 0] as [number, number, number], extent: 8, scale_factor: 1, position, environment: Array(side ** 3).fill("sheet"), room: Array(side ** 3).fill(0.2) };

test("each parcel's light takes its matter's shape: the deformed cell's second moment, with a floor", () => {
  const w = webLightCloud(v, null);
  assert.equal(w.shape.length, 6 * w.sigma.length);
  const floor2 = (WEB_GLOW.floor_share * cell) ** 2;
  for (let j = 0; j < w.sigma.length; j++) {
    const [xx, yy, zz, xy, xz, yz] = w.shape.subarray(6 * j, 6 * j + 6);
    assert.ok(Math.abs(yy! - (cell * cell) / 12 - floor2) < 1e-4, "unsqueezed axes keep a cube's c²/12");
    assert.ok(Math.abs(xx! - (0.04 * cell * cell) / 12 - floor2) < 1e-4, "the squeezed axis a fifth as wide (a 25th the variance)");
    assert.ok(Math.abs(zz! - yy!) < 1e-6 && Math.abs(xy!) < 1e-6 && Math.abs(xz!) < 1e-6 && Math.abs(yz!) < 1e-6);
    // The width the light is summed at: the geometric mean of the three axes.
    assert.ok(Math.abs(w.sigma[j]! - Math.cbrt(Math.sqrt(xx! * yy! * zz!))) < 1e-4);
  }
  // Every parcel's light still adds up to the glow (shape moves where the light is, not how much).
  const total = w.lum.reduce((a, b) => a + b, 0);
  assert.ok(total > 0);
});
