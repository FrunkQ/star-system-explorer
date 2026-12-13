// The three camera moves' roles (Alex, 10 Dec 2026): Orbit circles the subject, over the poles too, the subject kept
// at the centre; Look around holds the eye and turns a tripod head about the vertical, the horizon staying level; Fly
// steers, rolls and moves in the camera's own frame, as a flight or space sim does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { camAxes, flyCam, holdCam, orbitCamEye, orbitCamLook, orbitCamSight, panFly, steerByDrag, steerCam, turnCam, turnHead, TURN_PER_PX, type OrbitCam } from "../src/stage/control.ts";
import { basis } from "../src/frames.ts";
import { orbitOfPose, poseOfOrbit } from "../src/stage/port.ts";
import type { Vec3 } from "../src/frames.ts";
import { rollFor } from "../../ui-contract/src/index.ts";

const near = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} against ${b}`);
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const over = { pitch: Math.PI / 2 };

test("Orbit goes on over the pole with no stop, the picture never flipping and the subject kept at the centre", () => {
  const o0: OrbitCam = { yaw: 0.3, pitch: 1.2, dist: 10, pan: [0, 0] };
  // Up past the pole in small steps, as a drag does: the picture's up never jumps.
  let prevUp: Vec3 | null = null;
  let o = o0;
  for (let i = 1; i <= 60; i++) {
    o = turnCam(o0, 0, (i * 0.02) / TURN_PER_PX, over);
    const eye = orbitCamEye(o);
    const b = basis(eye, [0, 0, 0], o.roll ?? 0);
    // Always looking straight at the subject.
    near(dot(orbitCamSight(o), b.f), 1, 1e-9);
    if (prevUp) assert.ok(dot(prevUp, b.u) > 0.99, `step ${i}: the picture's up jumped`);
    prevUp = b.u;
  }
  // 1.2 + 1.2 radians of tilt: over the top and down the far side, about 0.74 radians above the plane there.
  near(o.pitch, Math.PI - 2.4, 1e-9);
  assert.ok(Math.abs(Math.abs(o.roll ?? 0) - Math.PI) < 1e-9, "upside down the roll takes the half turn");
  // The distance never changes in an orbit.
  near(Math.hypot(...orbitCamEye(o)), 10, 1e-9);
});

test("Orbit sideways keeps the hand's way upside down, and is the old turn exactly when level", () => {
  const level: OrbitCam = { yaw: 0, pitch: 0.2, dist: 10, pan: [0, 0] };
  const t = turnCam(level, 100, -50, over);
  near(t.yaw, -100 * TURN_PER_PX);
  near(t.pitch, 0.2 - 50 * TURN_PER_PX);
  assert.equal(t.roll, undefined, "a level orbit takes no roll");
  // Upside down (over the pole), a drag right still moves the picture right: the eye turns the other way about the pole.
  const flipped = turnCam({ yaw: 0, pitch: 1.4, dist: 10, pan: [0, 0] }, 0, 0.4 / TURN_PER_PX, over);
  const before = basis(orbitCamEye(flipped), [0, 0, 0], flipped.roll ?? 0);
  const after = turnCam(flipped, 20, 0, over);
  const e0 = orbitCamEye(flipped);
  const e1 = orbitCamEye(after);
  // The eye moved toward the picture's left (the scene followed the hand to the right), as it does level.
  assert.ok(dot([e1[0] - e0[0], e1[1] - e0[1], e1[2] - e0[2]], before.r) < 0);
  const l0 = basis(orbitCamEye(level), [0, 0, 0]);
  const l1 = orbitCamEye(turnCam(level, 20, 0, over));
  const lo = orbitCamEye(level);
  assert.ok(dot([l1[0] - lo[0], l1[1] - lo[1], l1[2] - lo[2]], l0.r) < 0);
});

test("Look around turns about a world's local vertical and keeps its horizon level", () => {
  // An eye 1.1 radii out over a world at the origin, looking level along its horizon toward +y, the picture level.
  const eye: Vec3 = [0.6, 0, 0.9];
  const vert: Vec3 = [eye[0] / Math.hypot(...eye), 0, eye[2] / Math.hypot(...eye)];
  const along: Vec3 = [0, 1, 0];
  const held = holdCam({ yaw: 0, pitch: 0, dist: 1, pan: [0, 0] });
  const o0 = { ...held, held: { eye, head: { yaw: Math.atan2(along[1], along[0]), pitch: 0 } } } as OrbitCam;
  // Level its horizon first, as Level the horizon does; a turn keeps that level.
  const lv = { ...o0, roll: rollFor(along, vert) } as OrbitCam;
  const startUp = camAxes(lv).u;
  near(dot(startUp, vert), 1, 1e-9);
  for (const [dy, dp] of [[0.7, 0], [2.1, 0], [-1, 0.3], [0.4, -0.5]] as const) {
    const o = turnHead(lv, dy, dp, vert);
    const { f, r } = camAxes(o);
    // The picture's right lies in the horizon (square to the vertical): the horizon is level.
    near(dot(r, vert), 0, 1e-9);
    // The tilt is measured from the world's horizon.
    near(Math.asin(dot(f, vert)), dp, 1e-9);
  }
  // With the pole as the vertical it is the old head turn exactly.
  const plain = turnHead(o0, 0.2, 0.1);
  near(plain.held!.head.yaw, o0.held!.head.yaw + 0.2);
  near(plain.held!.head.pitch, 0.1);
});

test("Fly steers in its own frame: it loops over the top and rolls, the record keeping head and roll", () => {
  const o0 = holdCam({ yaw: 0, pitch: 0, dist: 5, pan: [0, 0] });
  // Twenty pitch-ups of a tenth of a turn's quarter: a loop past straight up, which Look around never does.
  let o = o0;
  for (let i = 0; i < 20; i++) o = steerCam(o, 0, Math.PI / 20, 0);
  const { f } = camAxes(o);
  const f0 = camAxes(o0).f;
  // Pitched up a half turn: now looking back the way it came, upside down.
  near(dot(f, f0), -1, 1e-9);
  near(Math.abs(o.roll ?? 0), Math.PI, 1e-9);
  // Roll turns the picture clockwise about the line of sight and leaves the sight alone.
  const rolled = steerCam(o0, 0, 0, 0.5);
  near(rolled.roll ?? 0, 0.5, 1e-12);
  near(dot(camAxes(rolled).f, f0), 1, 1e-12);
  // Rolled, steering "up" goes up the picture, not up the frame's pole.
  const up = steerCam({ ...o0, roll: Math.PI / 2 }, 0, 0.1, 0);
  const { u: u90 } = camAxes({ ...o0, roll: Math.PI / 2 });
  assert.ok(dot(camAxes(up).f, u90) > 0.09);
  // A drag right looks right (the head follows the hand).
  const dr = steerByDrag(o0, 50, 0, 0.8, 400);
  assert.ok(dot(camAxes(dr).f, camAxes(o0).r) > 0);
});

test("Fly moves along the picture's own axes and the right button pans across it", () => {
  const o0 = { ...holdCam({ yaw: 0, pitch: 0, dist: 5, pan: [0, 0] }), roll: Math.PI / 2 } as OrbitCam;
  const ax = camAxes(o0);
  const e0 = o0.held!.eye;
  // R (up the picture), rolled a quarter turn, goes along the picture's up, which is no longer the pole.
  const up = flyCam(o0, [0, 0, 1], 2);
  const d: Vec3 = [up.held!.eye[0] - e0[0], up.held!.eye[1] - e0[1], up.held!.eye[2] - e0[2]];
  near(dot(d, ax.u), 2, 1e-9);
  near(Math.abs(d[2]), 0, 1e-9);
  // A drag right by 100 px at 0.01 a pixel: the eye goes 1 to the picture's left, so the scene follows the hand.
  const p = panFly(o0, 100, 0, 0.01);
  const dp: Vec3 = [p.held!.eye[0] - e0[0], p.held!.eye[1] - e0[1], p.held!.eye[2] - e0[2]];
  near(dot(dp, ax.r), -1, 1e-9);
  // Kept out of a world by the view's keep.
  assert.deepEqual(panFly(o0, 100, 0, 0.01, () => [9, 9, 9]).held!.eye, [9, 9, 9]);
});

test("the camera record keeps the new freedom: an orbit over the pole and a rolled, looping flight come back exactly", () => {
  const f = { about: "moon", m_per_unit: 1737e3, fovY: 0.6, frame: "still" as const };
  const lim = { pitch: Math.PI / 2, near: 1.001, far: 60 };
  const overTop = turnCam({ yaw: 0.4, pitch: 1.3, dist: 3, pan: [0, 0] }, 0, 0.5 / TURN_PER_PX, lim);
  const flown = steerCam(steerCam(holdCam({ yaw: 1, pitch: 0.3, dist: 2, pan: [0, 0] }), 0.3, 2.2, 0), 0, 0, 0.7);
  for (const c of [overTop, flown]) {
    const p = poseOfOrbit(c, f)!;
    const back = orbitOfPose(p, f, lim, { slide: true, hold: true });
    assert.ok(typeof back !== "string", String(back));
    const a = basis(orbitCamEye(c), orbitCamLook(c), c.roll ?? 0);
    const b = basis(orbitCamEye(back), orbitCamLook(back), back.roll ?? 0);
    const ea = orbitCamEye(c);
    const eb = orbitCamEye(back);
    for (let i = 0; i < 3; i++) near(ea[i]!, eb[i]!, 1e-9);
    near(dot(a.f, b.f), 1, 1e-9);
    near(dot(a.u, b.u), 1, 1e-9);
  }
});
