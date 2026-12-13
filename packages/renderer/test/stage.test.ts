// The one world stage's pure parts (world stage design, section 3): the camera controller every 3D view shares, and the
// projection and picking that put labels and presses exactly on what the world layer draws.
import { test } from "node:test";
import assert from "node:assert/strict";
import { betweenCams, flyCam, holdCam, keyCam, lookCam, orbitCamEye, orbitCamLook, orbitCamSight, releaseCam, slideCam, turnCam, wheelCam, wheelNotches, zoomCam, KEY_TURN, TURN_PER_PX, WHEEL_STEP, type OrbitCam } from "../src/stage/control.ts";
import { cameraAxes, clearCentre, coverOf, discPx, pickItem, projectPoint, sameCover, type StageCamera } from "../src/stage/project.ts";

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
  near(wheelCam(o0, 100, lim).dist, 10 * WHEEL_STEP);
  near(wheelCam(o0, -100, lim).dist, 10 / WHEEL_STEP);
  assert.equal(zoomCam(o0, 1e-6, lim).dist, 1);
  assert.equal(zoomCam(o0, 1e6, lim).dist, 100);
  near(keyCam(o0, "ArrowLeft", lim)!.yaw, -KEY_TURN);
  near(keyCam(o0, "ArrowRight", lim)!.yaw, KEY_TURN);
  near(keyCam(o0, "-", lim)!.dist, 12.5);
  assert.equal(keyCam(o0, "x", lim), null, "a key the controller does not take is left to the view");
});

test("a wheel event zooms by its share of a notch, so many small events make one gentle zoom", () => {
  // A mouse notch: 100 px (Chrome, Edge), 3 lines (Firefox), one Mac Chrome notch of 4.000244140625 px.
  assert.equal(wheelNotches({ deltaY: 100, deltaMode: 0 }), 1);
  assert.equal(wheelNotches({ deltaY: -3, deltaMode: 1 }), -1);
  assert.equal(wheelNotches({ deltaY: 4.000244140625, deltaMode: 0 }), 1);
  assert.equal(wheelNotches({ deltaY: 0, deltaMode: 0 }), 0);
  assert.equal(wheelNotches({ deltaY: 1e5, deltaMode: 0 }), 3, "one flung event moves at most three notches");
  // The trailer's shot 08 (13 Dec 2026): -120 px of wheel sent as 171 events over the film's frames. Before, each event
  // was a whole notch and the lens went 1.12^171 (about 2.6e8) narrower; now the whole move is 1.2 notches.
  let o = o0;
  for (let i = 0; i < 171; i++) o = wheelCam(o, -120 / 171, lim);
  near(o.dist, 10 / WHEEL_STEP ** 1.2);
  assert.ok(o.dist > 8 && o.dist < 9.5, `171 small events moved the camera to ${o.dist}, not about 8.7`);
});

test("the eye circles the slid centre, z up, and a level head looks at the centre", () => {
  const e = orbitCamEye({ yaw: Math.PI / 2, pitch: 0, dist: 5, pan: [1, 2] });
  near(e[0], 1), near(e[1], 7), near(e[2], 0);
  assert.deepEqual(orbitCamLook({ ...o0, pan: [3, 4] }), [3, 4, 0]);
  // A slide moves the centre across the plane by the picture's scale.
  const s = slideCam(o0, 0, 100, 1000);
  near(Math.hypot(s.pan[0], s.pan[1]), 1);
});

test("looking around holds the eye where it stood and turns the line of sight; back to orbit lands where it looks", () => {
  const e0 = orbitCamEye(o0);
  const held = holdCam(o0);
  assert.deepEqual(orbitCamEye(held), e0, "the eye stays put");
  const s0 = orbitCamSight(o0);
  const s1 = orbitCamSight(held);
  near(s0[0], s1[0]), near(s0[1], s1[1]), near(s0[2], s1[2]);
  // A drag turns the head, the picture following the hand; the eye never moves.
  const turned = lookCam(held, 100, 0, 0.8, 800);
  assert.deepEqual(orbitCamEye(turned), e0);
  near(turned.held!.head.yaw - held.held!.head.yaw, 0.1);
  // Released while still looking at the plane: an orbit round the point it looks at, the eye where it was.
  const back = releaseCam(held, lim);
  assert.equal(back.held, undefined);
  const e1 = orbitCamEye(back);
  near(e1[0], e0[0], 1e-9), near(e1[1], e0[1], 1e-9), near(e1[2], e0[2], 1e-9);
});

test("fly moves the held eye along the head; the keep-out puts it back outside", () => {
  const held = holdCam({ ...o0, pitch: 0 });
  const f = orbitCamSight(held);
  const moved = flyCam(held, [1, 0, 0], 2);
  const e0 = held.held!.eye;
  const e1 = moved.held!.eye;
  near(e1[0] - e0[0], f[0] * 2), near(e1[1] - e0[1], f[1] * 2), near(e1[2] - e0[2], f[2] * 2);
  const kept = flyCam(held, [1, 0, 0], 100, () => [5, 5, 5]);
  assert.deepEqual(kept.held!.eye, [5, 5, 5]);
});

test("between two cameras: the turn takes the short way, distance goes in proportion, the end is the target", () => {
  const a: OrbitCam = { yaw: 3, pitch: 0, dist: 1, pan: [0, 0] };
  const b: OrbitCam = { yaw: -3, pitch: 0.4, dist: 100, pan: [2, 0], fov: 0.4 };
  const mid = betweenCams(a, b, 0.5);
  near(mid.dist, 10);
  assert.ok(Math.abs(mid.yaw) > 3, `the short way round passes through pi: ${mid.yaw}`);
  assert.deepEqual(betweenCams(a, b, 1), b);
  near(betweenCams(a, b, 0).dist, 1);
});

test("held, the arrows turn the head by a tenth of the field and the zoom changes the field, not the distance", () => {
  const held = holdCam(o0);
  const l = keyCam(held, "ArrowLeft", { ...lim, fov: [0.01, 1.4] }, 0.8)!;
  near(l.held!.head.yaw - held.held!.head.yaw, 0.08);
  const z = keyCam(held, "+", { ...lim, fov: [0.01, 1.4] }, 0.8)!;
  assert.equal(z.dist, held.dist);
  near(z.fov!, 0.8 / 1.25);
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

// PRESS2 (7 Dec 2026): the side card covered Uranus and Neptune at a laptop's size; the line of sight now goes through
// the middle of what the card leaves clear, the same way in the live picture, the labels and presses.
test("a card over the picture moves the line of sight to the middle of what it leaves clear", () => {
  const pic = { left: 0, top: 0, right: 1000, bottom: 600, width: 1000, height: 600 };
  const card = { left: 596, top: 24, right: 976, bottom: 500, width: 380, height: 476 };
  const cover = coverOf(pic, card)!;
  assert.deepEqual(cover, { left: 0, top: 0, right: 416, bottom: 0 });
  const c = clearCentre(1000, 600, cover);
  near(c[0], 0.292), near(c[1], 0.5);
  // The camera's axis lands there, so a world straight ahead is drawn left of the card.
  const p = projectPoint({ ...persp, centre: c }, 1000, 600, [0, 0, -1])!;
  near(p.x, 292), near(p.y, 300);
  assert.ok(p.x < card.left);
  // A phone's sheet up from the foot, a card off the picture, and a card past half the width (held at half).
  assert.deepEqual(coverOf(pic, { left: 0, top: 400, right: 1000, bottom: 600, width: 1000, height: 200 }), { left: 0, top: 0, right: 0, bottom: 212 });
  assert.equal(coverOf(pic, { left: 1010, top: 0, right: 1300, bottom: 600, width: 290, height: 600 }), null);
  near(clearCentre(1000, 600, { left: 0, top: 0, right: 900, bottom: 0 })[0], 0.25);
  assert.deepEqual(clearCentre(1000, 600, null), [0.5, 0.5]);
  assert.ok(sameCover(cover, { ...cover, right: 416.3 }) && !sameCover(cover, null) && sameCover(null, undefined));
});
