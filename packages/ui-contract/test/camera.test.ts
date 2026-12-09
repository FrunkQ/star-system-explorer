// The camera (ui-contract camera.ts): shutter steps, auto against Manual, words, focal length.
import { test } from "node:test";
import assert from "node:assert/strict";
import { COMP_STEPS, SHUTTER_STEPS, compWords, exposureScale, focalForFov, nearestShutter, shutterFor, shutterInUse, shutterWords } from "../src/camera.ts";

test("auto's shutter from a metered luminance: grey ground in full sun at f/8 is between 1/1000 and 1/500 s (sunny sixteen gives 1/400)", () => {
  // Grey ground under a high sun on Earth: 0.18 × 100,000 lux / π ≈ 5,700 cd/m²; K N² / (L S) = 12.5 × 64 / (5730 × 100).
  const t = shutterFor((0.18 * 1e5) / Math.PI);
  assert.ok(Math.abs(t - 8 / 5729.58) < 1e-6, `t ${t}`);
  assert.ok(t > 1 / 1000 && t < 1 / 500);
  assert.equal(nearestShutter(1 / 120), 1 / 125);
  assert.equal(shutterFor(0), Infinity);
});

test("compensation scales auto by stops; Manual by its time over auto's; no meter, Manual draws as auto", () => {
  assert.equal(exposureScale({ mode: "auto", comp_ev: 2, shutter_s: 1 }, 1 / 100), 4);
  assert.equal(exposureScale({ mode: "manual", comp_ev: 2, shutter_s: 1 / 25 }, 1 / 100), 4, "compensation is auto's");
  assert.equal(exposureScale({ mode: "manual", comp_ev: 0, shutter_s: 30 }, null), 1);
  assert.equal(shutterInUse({ mode: "auto", comp_ev: -1, shutter_s: 1 }, 1 / 100), 1 / 200);
  assert.equal(shutterInUse({ mode: "manual", comp_ev: 0, shutter_s: 8 }, 1 / 100), 8);
});

test("steps and words a camera would show", () => {
  assert.equal(SHUTTER_STEPS[0], 1 / 8000);
  assert.equal(SHUTTER_STEPS.at(-1), 3600);
  assert.equal(COMP_STEPS.length, 37);
  assert.ok(COMP_STEPS.includes(0) && COMP_STEPS.includes(-6) && COMP_STEPS.includes(6));
  assert.deepEqual([1 / 250, 1 / 2, 4, 30, 120, 3600].map(shutterWords), ["1/250 s", "1/2 s", "4 s", "30 s", "2 min", "1 h"]);
  assert.deepEqual([0, 1, 4 / 3, -2 / 3, -6].map(compWords), ["0 EV", "+1 EV", "+1⅓ EV", "−⅔ EV", "−6 EV"]);
  assert.equal(Math.round(focalForFov(60)), 21, "a 60° vertical field is a 21 mm lens on full frame");
});
