// FC2 and FC3 (free camera design 4.1 to 4.3): the camera record's look and frame, the Zoom's sums, the slide solver
// that turns a record back into System 3D's orbit-and-slide camera, and the Sky switch in the shared view controls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPose, lookDir, poseFrom, type Pose } from "../src/pose.ts";
import { FLY_FAST, ZOOM_STOPS, clampMm, eyeOfOrbit, flySpeed, fovOfMm, headOf, holdSizeDistance, lookOfHead, mmOfFov, mmOfSlider, orbitOfEye, rollFor, rollWords, sameDirection, upOfRoll, zoomSlider, zoomWords } from "../src/free-camera.ts";
import { viewOptions, type ViewControlsSpec } from "../src/view-controls.ts";
import { frontView } from "../src/postcard.ts";

const pose: Pose = { about: "@sol/earth", eye_dir: [1, 0, 0], eye_m: 4e7, up: [0, 0, 1], fov_deg: 20, exposure: { mode: "long", ev: 0 }, keep: [0, 0, 1, 1] };

test("a camera without look or frame reads as before", () => {
  const p = poseFrom(pose)!;
  assert.equal(p.look, undefined);
  assert.equal(p.frame, undefined);
  assert.ok(sameDirection(lookDir(p)!, [-1, 0, 0]), "toward the centre");
});

test("a camera can look at another object or along a direction, and say whether it rides with the ground", () => {
  const at = poseFrom({ ...pose, look: { at: "@sol/luna" }, frame: "still" })!;
  assert.deepEqual(at.look, { at: "@sol/luna" });
  assert.equal(at.frame, "still");
  assert.equal(lookDir(at), null, "only a view that places the Moon knows which way that is");
  const dir = poseFrom({ ...pose, look: { dir: [0, 3, 0] }, frame: "turning" })!;
  assert.deepEqual(dir.look, { dir: [0, 1, 0] });
  assert.deepEqual(lookDir(dir), [0, 1, 0]);
  // Up is made square to the line of sight along the look, not toward the centre.
  const tipped = poseFrom({ ...pose, up: [0, 1, 1], look: { dir: [0, 1, 0] } })!;
  assert.ok(Math.abs(tipped.up[1]) < 1e-12 && Math.abs(tipped.up[2] - 1) < 1e-12);
});

test("roll (FC5): the record's up and the roll turn into each other; level brings a world's vertical to the top", () => {
  const f = lookOfHead({ yaw: 0.4, pitch: -0.3 });
  for (const roll of [0, 0.3, -1.2, 2.5]) {
    const up = upOfRoll(f, roll);
    assert.ok(Math.abs(up[0] * f[0] + up[1] * f[1] + up[2] * f[2]) < 1e-12, "up is square to the line of sight");
    assert.ok(Math.abs(rollFor(f, up) - roll) < 1e-12, `round trip at ${roll}`);
  }
  assert.ok(Math.abs(rollFor(f, [0, 0, 1])) < 1e-12, "the pole up is no roll");
  // Over a world's ground, looking along it: level puts the local vertical (out from the centre) at the top.
  const eye: [number, number, number] = [0.6, 0.8, 0];
  const along: [number, number, number] = [0, 0, 1];
  const r = rollFor(along, eye);
  const u = upOfRoll(along, r);
  assert.ok(Math.abs(u[0] - 0.6) < 1e-9 && Math.abs(u[1] - 0.8) < 1e-9, JSON.stringify(u));
  assert.equal(rollWords(0), "Level");
  assert.equal(rollWords((15 * Math.PI) / 180), "15° clockwise");
  assert.equal(rollWords((-90 * Math.PI) / 180), "90° anticlockwise");
});

test("fly (FC6): speed is a share of the clearance, Shift four times that, never negative", () => {
  assert.ok(Math.abs(flySpeed(10) - 8) < 1e-12);
  assert.ok(Math.abs(flySpeed(10, true) - 8 * FLY_FAST) < 1e-12);
  assert.equal(flySpeed(-1), 0);
});

test("a bad look or frame is refused, never half read", () => {
  for (const bad of [{ look: {} }, { look: { at: "" } }, { look: { dir: [0, 0, 0] } }, { look: { at: "@x", dir: [1, 0, 0] } }, { look: "luna" }, { look: { dir: [0, 0, 1] } }, { frame: "spinning" }]) {
    assert.notEqual(checkPose({ ...pose, ...bad }), null, JSON.stringify(bad));
    assert.equal(poseFrom({ ...pose, ...bad }), null);
  }
});

test("the Zoom: a 50 mm lens is 27 degrees across a 24 mm frame, and back", () => {
  assert.ok(Math.abs(fovOfMm(50) - 26.99) < 0.01, String(fovOfMm(50)));
  assert.ok(Math.abs(mmOfFov(fovOfMm(250)) - 250) < 1e-9);
  assert.equal(zoomWords(fovOfMm(50)), "50 mm, 27° across");
  assert.equal(zoomWords(fovOfMm(250)), "250 mm, 5.5° across");
  assert.equal(zoomWords(fovOfMm(2000)), "2,000 mm, 0.69° across");
  assert.deepEqual(ZOOM_STOPS.map((s) => s.name), ["Wide", "Normal", "Portrait", "Long", "Telescope"]);
  assert.equal(clampMm(5), 14);
  assert.equal(clampMm(9000), 2000);
  for (const mm of [14, 24, 50, 250, 1000, 2000]) assert.ok(Math.abs(mmOfSlider(zoomSlider(mm)) - mm) <= mm * 0.01, String(mm));
});

test("Hold its size: the subject keeps its size on the picture as the zoom changes", () => {
  const r = 1;
  const d0 = 10;
  const size = (d: number, fov: number) => r / (d * Math.tan(((fov / 2) * Math.PI) / 180));
  const d1 = holdSizeDistance(d0, fovOfMm(50), fovOfMm(250));
  assert.ok(Math.abs(size(d1, fovOfMm(250)) - size(d0, fovOfMm(50))) < 1e-12);
  assert.ok(Math.abs(d1 - 50) < 1e-9, "five times the focal length, five times the distance");
});

test("a slid camera comes back exactly from its eye and look (sliding keeps the camera)", () => {
  for (const o of [
    { pan: [3, -2] as [number, number], yaw: 0.7, pitch: 0.55, dist: 12 },
    { pan: [-40, 5] as [number, number], yaw: -2.9, pitch: -0.3, dist: 1.5 },
    { pan: [0, 0] as [number, number], yaw: 1, pitch: 1.2, dist: 26 },
  ]) {
    const { eye, look } = eyeOfOrbit(o);
    const back = orbitOfEye(eye, look)!;
    assert.ok(back, JSON.stringify(o));
    assert.ok(Math.abs(back.pan[0] - o.pan[0]) < 1e-9 && Math.abs(back.pan[1] - o.pan[1]) < 1e-9);
    assert.ok(Math.abs(back.dist - o.dist) < 1e-9 && Math.abs(back.pitch - o.pitch) < 1e-12);
    assert.ok(Math.abs(Math.atan2(Math.sin(back.yaw - o.yaw), Math.cos(back.yaw - o.yaw))) < 1e-12);
  }
  // Absolute: an eye 10 up over (5, 0) looking straight down at 45 degrees toward -x meets the plane at (-5, 0).
  const s = orbitOfEye([5, 0, 10], [-1, 0, -1])!;
  assert.ok(Math.abs(s.pan[0] + 5) < 1e-12 && Math.abs(s.pan[1]) < 1e-12);
  assert.ok(Math.abs(s.dist - Math.hypot(10, 10)) < 1e-12);
});

test("a look that never meets the plane ahead is no slide: Look around holds it", () => {
  assert.equal(orbitOfEye([0, 0, 5], [1, 0, 0]), null, "level");
  assert.equal(orbitOfEye([0, 0, 5], [1, 0, 0.2]), null, "upward, away from the plane");
  assert.equal(orbitOfEye([0, 0, 5], [0.01, 0, -1]), null, "so steep the view would clamp it");
  const h = headOf([0, 1, 1]);
  assert.ok(sameDirection(lookOfHead(h), [0, 1, 1]));
});

const SPEC: ViewControlsSpec = { styles: { chart: true, "3d": true, true: true }, long: true, sky: true };

test("Sky: on by default, offered beside the HUD only where True draws the sky behind", () => {
  const on = viewOptions(SPEC, { style: "true", seen: "free" });
  assert.equal(on.shown.sky, true);
  assert.ok(on.skies.every((o) => !o.unavailable));
  const off = viewOptions(SPEC, { style: "true", seen: "free", sky: false });
  assert.equal(off.shown.sky, false);
  // Not True, or a view that cannot leave its sky out: listed quiet, and the sky is drawn as it always was.
  const chart = viewOptions(SPEC, { style: "3d", seen: "free", sky: false });
  assert.equal(chart.shown.sky, true);
  assert.ok(chart.skies.every((o) => o.unavailable));
  const noSky = viewOptions({ ...SPEC, sky: undefined }, { style: "true", seen: "free", sky: false });
  assert.equal(noSky.shown.sky, true);
  assert.ok(noSky.skies.every((o) => o.unavailable));
});

test("a postcard keeps its Sky and HUD with its lens (the card is a record, drawn again)", () => {
  const v = frontView({ style: "true", seen: "free", lens: "eye", hud: true, sky: false });
  assert.equal(v.sky, false);
  assert.equal(v.hud, true);
  // Drawn under another lens for a look: the sky and HUD stay as the card has them.
  const other = frontView({ style: "true", seen: "free", lens: "eye", hud: true, sky: false }, { lens: "mid-ir" });
  assert.equal(other.sky, false);
  assert.equal(other.lens, "mid-ir");
});

test("camera numbers: the field at the subject and how much of the picture it fills", async () => {
  const { cameraNumbers } = await import("../src/free-camera.ts");
  // Absolute: a 6,371 km world from 63,710 km (ten radii) through 27 degrees (50 mm).
  const n = cameraNumbers(63_710e3, 6_371e3, fovOfMm(50))!;
  assert.ok(Math.abs(n.field_m - 2 * 63_710e3 * Math.tan((fovOfMm(50) / 2) * (Math.PI / 180))) < 1);
  assert.ok(Math.abs(n.field_m / 1e3 - 30_580.8) < 0.1, String(n.field_m));
  assert.ok(Math.abs(n.fills - 0.4189) < 1e-3, String(n.fills));
  assert.equal(cameraNumbers(1, 2, 50), null, "inside the world");
});
