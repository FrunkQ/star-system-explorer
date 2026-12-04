// The card's True globe shows a world's day side first, wherever the world is in its orbit (3 Dec 2026: Earth and
// Mars near periapsis drew a black disc with a thin crescent, because the camera's turn was counted from the orbit's
// own axis, which points away from the star at periapsis).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cameraFrom, DAY_SIDE } from "../../packages/views/body/src/true-globe-camera.ts";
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

test("the card's own turn still turns it: half round shows the night", () => {
  const sunFrom: Vec3 = [-1, 0, 0];
  assert.ok(dot(cameraFrom(sunFrom, AXES, 180, 0), sunFrom) < -0.7);
});
