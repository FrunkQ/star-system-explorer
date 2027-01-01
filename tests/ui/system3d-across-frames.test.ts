// UR6, on to the world under the hand: its own frame takes over, and gives back, with the camera where it stands.
import { test } from "node:test";
import assert from "node:assert/strict";
import { acrossFrames, COME_IN, GO_OUT } from "../../packages/views/system-3d/src/bodies.ts";

const at = [10, -4, 0.7] as const;
const size = 0.05;
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b)), `${a} is not ${b}`);

test("the same camera looks the same from either frame, and comes back where it was", () => {
  const cam = { pan: [10.3, -4.1, 0.9] as const, dist: COME_IN * size };
  const own = acrossFrames(cam, at, size, true);
  close(own.dist, COME_IN);
  // The world stands as far off the middle, as a share of the distance, in both.
  close(own.pan[0] / own.dist, (cam.pan[0] - at[0]) / cam.dist);
  close(own.pan[1] / own.dist, (cam.pan[1] - at[1]) / cam.dist);
  close(own.pan[2] / own.dist, (cam.pan[2] - at[2]) / cam.dist);
  const back = acrossFrames(own, at, size, false);
  for (const [a, b] of [[back.pan[0], cam.pan[0]], [back.pan[1], cam.pan[1]], [back.pan[2], cam.pan[2]], [back.dist, cam.dist]] as const) close(a, b);
});

test("a world with the hand on it is in the middle of its own frame", () => {
  assert.deepEqual(acrossFrames({ pan: [10, -4, at[2]], dist: 1 }, at, size, true), { pan: [0, 0, 0], dist: 20 });
});

test("a frame is gone from farther off than it is come to, so one notch back does not flip it", () => assert.ok(GO_OUT > COME_IN * 1.2));
