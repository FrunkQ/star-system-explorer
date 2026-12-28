// A running light's glare goes by its own light and how far off it is, never by the ship it is on.
import assert from "node:assert/strict";
import test from "node:test";
import { glareOf } from "../src/lamp-glare.ts";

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
