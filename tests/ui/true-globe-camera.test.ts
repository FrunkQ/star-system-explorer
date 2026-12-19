// The card's True globe shows a world's day side first, wherever the world is in its orbit (3 Dec 2026: Earth and
// Mars near periapsis drew a black disc with a thin crescent, because the camera's turn was counted from the orbit's
// own axis, which points away from the star at periapsis).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cameraFrom, DAY_SIDE, globeAxes } from "../../packages/views/body/src/true-globe-camera.ts";
import type { Vec3 } from "../../packages/renderer/src/index.ts";

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const AXES: [Vec3, Vec3, Vec3] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

test("at periapsis (the world out along e0, its star behind it) the camera is on the star's side", () => {
  const sunFrom: Vec3 = [-1, 0, 0];
  const cam = cameraFrom(sunFrom, AXES, 0, 20);
  assert.ok(dot(cam, sunFrom) > 0.7, `camera faces the day: ${dot(cam, sunFrom).toFixed(3)}`);
});

test("anywhere round the orbit the first view is mostly day, with the terminator a little round", () => {
  for (let deg = 0; deg < 360; deg += 30) {
    const t = (deg * Math.PI) / 180;
    const sunFrom: Vec3 = [-Math.cos(t), -Math.sin(t), 0];
    const cam = cameraFrom(sunFrom, AXES, 0, 0);
    assert.ok(Math.abs(dot(cam, sunFrom) - Math.cos(DAY_SIDE)) < 1e-9, `at ${deg} degrees round the orbit`);
  }
});

test("a tilted world with no spin model leans on the card as in the main view, so its rings face its star (issue 1236)", async () => {
  const { poleOf } = await import("../../packages/renderer/src/index.ts");
  const { ringLight } = await import("../../packages/renderer/src/rings.ts");
  const tilt = (27 * Math.PI) / 180;
  const [e0, e1, z] = globeAxes(null, tilt);
  assert.deepEqual(z, poleOf(tilt), "the main view's pole");
  // Square and right-handed, and upright with no tilt.
  assert.ok(Math.abs(dot(e0, z)) < 1e-12 && Math.abs(dot(e1, z)) < 1e-12 && Math.abs(dot(e0, e1)) < 1e-12);
  assert.deepEqual(globeAxes(null, undefined).flat().map((x) => x + 0), [1, 0, 0, 0, 1, 0, 0, 0, 1]);
  // The star out along the orbit's plane, on the side the pole leans: its rings (in the equator, normal z) are lit, not
  // edge on to it, which an upright pole left them (lit share about nothing).
  const sunFrom: Vec3 = [-1, 0, 0];
  const eye = cameraFrom(sunFrom, [e0, e1, z], 0, 20);
  assert.ok(Math.abs(dot(z, sunFrom)) > 0.4, `the star sees the rings' face: ${dot(z, sunFrom).toFixed(3)}`);
  assert.ok(ringLight(z, sunFrom, eye) > 0.1, `lit: ${ringLight(z, sunFrom, eye).toFixed(3)}`);
  // A spin model's axes win.
  const own: [Vec3, Vec3] = [[0, 1, 0], [1, 0, 0]];
  assert.deepEqual(globeAxes(own, tilt)[2], [1, 0, 0]);
});

test("the card's own turn still turns it: half round shows the night", () => {
  const sunFrom: Vec3 = [-1, 0, 0];
  assert.ok(dot(cameraFrom(sunFrom, AXES, 180, 0), sunFrom) < -0.7);
});
