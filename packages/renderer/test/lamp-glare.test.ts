// A running light's glare goes by its own light and how far off it is, never by the ship it is on.
import assert from "node:assert/strict";
import test from "node:test";
import { clearOf, glareOf } from "../src/lamp-glare.ts";

test("a lamp's glare on a carrier in full view is a few metres wide, not tens", () => {
  // A 25 m boat and a 900 m carrier, each just filling a view: the boat's as it was, the carrier's a pinpoint.
  assert.ok(Math.abs(glareOf(2000, 25).share - 0.034) < 1e-9);
  const { share, light } = glareOf(2000, 900);
  assert.ok(share * 900 < 12, `${share * 900} m`);
  assert.ok(share * 1080 > 8 && light === 1, "still seen");
});

test("nearer or brighter is wider, within bounds, and very far off it dims away", () => {
  assert.ok(glareOf(2000, 20).share > glareOf(2000, 40).share);
  assert.ok(glareOf(5000, 40).share > glareOf(500, 40).share);
  assert.equal(glareOf(2000, 0).share, glareOf(5000, 0.01).share);
  assert.ok(glareOf(2000, 50_000).light < 0.01);
});

test("a hull that slopes toward the eye below a lamp does not cut its glare, and one facing the eye moves it no further", () => {
  assert.equal(clearOf(0.03, 1), clearOf(0.03, -0.2));
  const facing = Math.cos((70 * Math.PI) / 180);
  // Half the glare down the screen, the hull has come this much nearer.
  const hull = 0.015 * Math.tan((70 * Math.PI) / 180);
  assert.ok(hull > clearOf(0.03, 1) && clearOf(0.03, facing) >= hull - 1e-9);
  assert.ok(clearOf(0.05, 0.001) < 0.2, "never far enough to show through what stands before it");
});
