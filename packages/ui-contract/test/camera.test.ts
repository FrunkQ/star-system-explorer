// The camera (ui-contract camera.ts): shutter steps, auto against Manual, words, focal length.
import { test } from "node:test";
import assert from "node:assert/strict";
import { COMP_STEPS, HUMAN_EYE, SHUTTER_STEPS, compWords, exposureScale, eyeOver, focalForFov, meteredAt, nearestShutter, pupilFor, shutterFor, shutterInUse, shutterWords } from "../src/camera.ts";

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

test("the human eye: daylight as auto; dim scenes darker as they fall; nothing past its night limit; its pupil 2 to 8 mm", () => {
  assert.ok(Math.abs(eyeOver(HUMAN_EYE.day_cd) - 1) < 1e-9, "a daylit Earth scene: the eye and auto agree");
  const pluto = eyeOver(HUMAN_EYE.day_cd / 1000);
  assert.ok(pluto < 0.7 && pluto > 0.2, `noon at Pluto reads dimmer to an eye (${pluto})`);
  const starlit = eyeOver(1.7e-5);
  assert.ok(starlit < 0.06 && starlit > 0.01, `starlit ground: faint, about four stops under grey (${starlit})`);
  assert.ok(eyeOver(1e-8) < eyeOver(1e-6) / 50, "below the night limit the eye cannot open further");
  assert.equal(eyeOver(0), 0);
  assert.ok(Math.abs(pupilFor(1e5) - 2) < 0.02 && pupilFor(1e9) === 2, "closed in sunlight");
  assert.ok(pupilFor(1e-6) > 7.8 && pupilFor(1e-6) <= 8, "open at night");
  const m = meteredAt(HUMAN_EYE.day_cd / 1000);
  assert.ok(Math.abs(exposureScale({ mode: "eye", comp_ev: 2, shutter_s: 1 }, m.auto_s, m.eye_scale) - pluto) < 1e-12, "compensation is Auto's; the eye sets its own");
  assert.ok(Math.abs(shutterInUse({ mode: "eye", comp_ev: 0, shutter_s: 1 }, m.auto_s, m.eye_scale)! - m.auto_s * pluto) < 1e-12, "the dial shows the time a camera needs for the eye's picture");
  assert.equal(exposureScale({ mode: "eye", comp_ev: 0, shutter_s: 1 }, 1, null), 1, "no meter: as auto");
});
