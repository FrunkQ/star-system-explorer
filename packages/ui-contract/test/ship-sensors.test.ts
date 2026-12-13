// SN1: a ship's sensors give its seats their lenses. The kernel's ship_sums names the bands each instrument catches;
// these helpers turn that answer into the band switch's limits and the builder's words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sensorLimits, sensorWords } from "../src/ship-sums.ts";
import { viewOptions, WHY_NOT_SENSED, type ViewControlsSpec } from "../src/view-controls.ts";

const ALL: ViewControlsSpec = { styles: { chart: true, "3d": true, true: true }, bands: { visible: true, infrared: true, ultraviolet: true, xray: true, radio: true, mag: true }, composite: { "3d": true, true: true } };

test("a ship with a camera and a magnetometer offers its seat visible, infrared and mag, and greys the rest", () => {
  const limits = sensorLimits({ bands: ["visible", "infrared", "mag"] });
  const o = viewOptions(ALL, { style: "true", seen: "tilted" }, limits);
  const why = Object.fromEntries(o.bands.map((b) => [b.value, b.unavailable]));
  assert.equal(why.infrared, undefined);
  assert.equal(why.mag, undefined);
  assert.equal(why.xray, WHY_NOT_SENSED);
  assert.equal(why.radio, WHY_NOT_SENSED);
  assert.equal(why.visible, undefined, "visible is never taken away");
  assert.equal(sensorWords({ bands: ["visible", "infrared", "mag"] }).split(", ").length, 3);
});

test("a ship the sums name no sensors for claims nothing: the switch is left unlimited", () => {
  assert.deepEqual(sensorLimits({}), {});
  assert.deepEqual(sensorLimits(null), {});
  assert.equal(sensorWords(undefined), "");
  const o = viewOptions(ALL, { style: "true", seen: "tilted" }, sensorLimits({}));
  assert.ok(o.bands.every((b) => b.unavailable !== WHY_NOT_SENSED));
});
