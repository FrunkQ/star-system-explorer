// The one world stage's pure parts (world stage design, section 3): the camera controller every 3D view shares, and the
// projection and picking that put labels and presses exactly on what the world layer draws.
import { test } from "node:test";
import assert from "node:assert/strict";
import { keyCam, orbitCamEye, orbitCamLook, slideCam, turnCam, wheelCam, zoomCam, KEY_TURN, TURN_PER_PX, WHEEL_STEP, type OrbitCam } from "../src/stage/control.ts";
import { cameraAxes, discPx, pickItem, projectPoint, type StageCamera } from "../src/stage/project.ts";

const near = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} against ${b}`);
const o0: OrbitCam = { yaw: 0, pitch: 0.2, dist: 10, pan: [0, 0] };
const lim = { pitch: 1.5, near: 1, far: 100 };

test("a drag turns 0.008 radians a pixel and tilts within the limit, from where the drag began", () => {
  const t = turnCam(o0, 100, -50, lim);
  near(t.yaw, -100 * TURN_PER_PX);
  near(t.pitch, 0.2 - 50 * TURN_PER_PX);
  near(TURN_PER_PX, 0.008);
  assert.equal(turnCam(o0, 0, 1e6, lim).pitch, 1.5);
  assert.equal(turnCam(o0, 0, -1e6, { pitch: 1.45 }).pitch, -1.45);
  // From the drag's start, not compounding: the same drag twice lands in the same place.
  assert.deepEqual(turnCam(o0, 30, 0, lim), turnCam(o0, 30, 0, lim));
});

test("the wheel and keys step by the shared constants and stay within the distances", () => {
  near(wheelCam(o0, 1, lim).dist, 10 * WHEEL_STEP);
  near(wheelCam(o0, -1, lim).dist, 10 / WHEEL_STEP);
  assert.equal(zoomCam(o0, 1e-6, lim).dist, 1);
  assert.equal(zoomCam(o0, 1e6, lim).dist, 100);
  near(keyCam(o0, "ArrowLeft", lim)!.yaw, -KEY_TURN);
  near(keyCam(o0, "ArrowRight", lim)!.yaw, KEY_TURN);
  near(keyCam(o0, "-", lim)!.dist, 12.5);
  assert.equal(keyCam(o0, "x", lim), null, "a key the controller does not take is left to the view");
});

test("the eye circles the slid centre, z up, and a level head looks at the centre", () => {
  const e = orbitCamEye({ yaw: Math.PI / 2, pitch: 0, dist: 5, pan: [1, 2] });
  near(e[0], 1), near(e[1], 7), near(e[2], 0);
  assert.deepEqual(orbitCamLook({ ...o0, pan: [3, 4] }), [3, 4, 0]);
  // A slide moves the centre across the plane by the picture's scale.
  const s = slideCam(o0, 0, 100, 1000);
  near(Math.hypot(s.pan[0], s.pan[1]), 1);
});

test("a looking-around head keeps the eye and turns the line of sight", () => {
  const o = { ...o0, head: { yaw: 0.3, pitch: 0 } };
  const e = orbitCamEye(o);
  const l = orbitCamLook(o);
  const f0 = [-e[0], -e[1], -e[2]];
  const f1 = [l[0] - e[0], l[1] - e[1], l[2] - e[2]];
  const a0 = Math.atan2(f0[1]!, f0[0]!);
  const a1 = Math.atan2(f1[1]!, f1[0]!);
  near(a1 - a0, 0.3, 1e-9);
  near(Math.hypot(...f1), Math.hypot(...f0), 1e-9);
});

const persp: StageCamera = { forward: [0, 0, -1], up: [0, 1, 0], fovY: Math.PI / 2 };

test("the camera's axes are right-handed as three.js lookAt builds them: right = forward × up", () => {
  const { r, u, f } = cameraAxes(persp);
  assert.deepEqual(f, [0, 0, -1]);
  near(r[0], 1), near(r[1], 0), near(r[2], 0);
  near(u[1], 1);
});

test("a point projects to pixels from the top left, behind the camera to nothing", () => {
  // 90° field: at depth 1, one unit up is the top edge.
  const c = projectPoint(persp, 200, 100, [0, 0, -1])!;
  near(c.x, 100), near(c.y, 50), near(c.depth, 1);
  const top = projectPoint(persp, 200, 100, [0, 1, -1])!;
  near(top.y, 0);
  const right = projectPoint(persp, 200, 100, [1, 0, -1])!;
  near(right.x, 150);
  assert.equal(projectPoint(persp, 200, 100, [0, 0, 1]), null);
  // Straight on (ortho): display units map evenly whatever the depth.
  const flat: StageCamera = { ...persp, ortho: { width: 200, height: 100, near: 1, far: 10 } };
  const p = projectPoint(flat, 400, 200, [50, -25, -5])!;
  near(p.x, 300), near(p.y, 150);
});

test("a press picks the item whose drawn disc it lands on, else the nearest within reach, else nothing", () => {
  const items = [
    { id: "big", rel: [0, 0, -10] as [number, number, number], radius: 2 },
    { id: "small", rel: [3, 0, -10] as [number, number, number], radius: 0.01 },
  ];
  // The big disc is 2/10 of the half-height (50 px) = 10 px across its radius.
  near(discPx(persp, 200, 100, 2, 10), 10);
  assert.equal(pickItem(persp, 200, 100, items, 92, 50), "big");
  // The small one is a point: picked within the reach round it.
  const sx = 100 + (3 / 10) * 50;
  assert.equal(pickItem(persp, 200, 100, items, sx + 5, 50), "small");
  assert.equal(pickItem(persp, 200, 100, items, sx + 30, 90), null);
});
