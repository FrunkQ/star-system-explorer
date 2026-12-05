import { test } from "node:test";
import assert from "node:assert/strict";
import { frameSteps, frameStepWords, nextFrameStep, pressFrames, setSphere, shotFor, shotForSet, sphereDistance, type Reach } from "../src/framing.ts";

const reach: Reach = { min: 0.3, max: 60, fov_min_deg: 2, fov_max_deg: 90 };
const lens = { fov_deg: 45, aspect: 16 / 9 };

test("the ladder: with moons, alone, with parent; steps that do not exist are skipped", () => {
  assert.deepEqual(frameSteps({ radius: 0.13, satellites: 8, parent: 7 }), ["moons", "alone", "parent"]);
  assert.deepEqual(frameSteps({ radius: 0.13, parent: 7 }), ["alone", "parent"]);
  // A barycentre (a point) has no close-up.
  assert.deepEqual(frameSteps({ radius: 0, satellites: 2, parent: 7 }), ["moons", "parent"]);
});

test("the central star leads with its close-up, then the whole system", () => {
  assert.deepEqual(frameSteps({ radius: 0.55, satellites: 10, system: 10 }), ["alone", "system"]);
  assert.deepEqual(frameSteps({ radius: 0, satellites: 10 }), ["system"]);
});

test("a press starts a new subject at its first step, and each further press steps round", () => {
  const s = frameSteps({ radius: 0.13, satellites: 8, parent: 7 });
  assert.equal(nextFrameStep(s, null), "moons");
  assert.equal(nextFrameStep(s, "moons"), "alone");
  assert.equal(nextFrameStep(s, "alone"), "parent");
  assert.equal(nextFrameStep(s, "parent"), "moons");
  // A step the subject lacks (pressed on the strip for another) starts it again.
  assert.equal(nextFrameStep(["alone", "parent"], "moons"), "alone");
});

test("Frame these: the set's sphere holds every member, and the one shot function frames it", () => {
  const ms = [
    { at: [0, 0, 0] as const, r: 1 },
    { at: [10, 0, 0] as const, r: 0.5 },
    { at: [3, 4, 0] as const, r: 0.2 },
  ];
  const s = setSphere(ms)!;
  for (const m of ms) assert.ok(Math.hypot(m.at[0] - s.centre[0], m.at[1] - s.centre[1], m.at[2] - s.centre[2]) + m.r <= s.radius + 1e-9, "every member inside");
  // Two members: the least sphere exactly, from the far side of one to the far side of the other.
  const two = setSphere(ms.slice(0, 2))!;
  assert.ok(Math.abs(two.radius - 5.75) < 1e-12 && Math.abs(two.centre[0] - 4.75) < 1e-12, JSON.stringify(two));
  assert.equal(setSphere([]), null);
  const shot = shotForSet(ms.slice(0, 2), { fov_deg: 45, aspect: 1.5 }, { min: 0.1, max: 1000, fov_min_deg: 0.5, fov_max_deg: 90 })!;
  assert.equal(shot.extent, two.radius);
  assert.deepEqual(shot.centre, two.centre);
  assert.ok(Math.abs(shot.distance - sphereDistance(two.radius, 0.9, (45 * Math.PI) / 360)) < 1e-9);
});

test("words on the strip name the parent", () => {
  assert.equal(frameStepWords("parent", "Vault"), "With Vault");
  assert.equal(frameStepWords("moons"), "With moons");
});

test("a sphere fills what was asked through the lens, from any side", () => {
  const half = (22.5 * Math.PI) / 180;
  const d = sphereDistance(1, 0.9, half);
  // Its limb lies at asin(r/d) from the centre; through a pinhole that is tan() of it on the picture.
  assert.ok(Math.abs(Math.tan(Math.asin(1 / d)) / Math.tan(half) - 0.9) < 1e-12);
});

test("the whole system at 45 degrees stands where the view has always opened (about 26 for an outer orbit of 10)", () => {
  const s = shotFor("system", { radius: 0.55, satellites: 10, system: 10 }, lens, reach);
  assert.equal(s.fov_deg, 45);
  assert.ok(s.distance > 25 && s.distance < 29, `${s.distance}`);
});

test("too near for the camera: it stands back and takes a longer lens, and the subject still fills the frame", () => {
  const r: Reach = { ...reach, min: 4 };
  const s = shotFor("alone", { radius: 0.55, parent: 7 }, lens, r);
  assert.equal(s.distance, 4 * 1.05);
  assert.ok(s.fov_deg < 45 && s.fov_deg > 2, `${s.fov_deg}`);
  // Check the fill through the chosen lens, absolutely: six tenths of the shorter half-width.
  const half = (s.fov_deg * Math.PI) / 360;
  const filled = Math.tan(Math.asin(0.55 / s.distance)) / Math.tan(half);
  assert.ok(Math.abs(filled - 0.6) < 1e-9, `${filled}`);
});

test("too far for the camera: it stands at its furthest and takes a wider lens, within the range", () => {
  const s = shotFor("parent", { radius: 0.1, parent: 40 }, lens, reach);
  assert.equal(s.distance, 60);
  assert.ok(s.fov_deg > 45 && s.fov_deg <= 90);
});

test("a tall picture fits the subject across its width", () => {
  const wide = shotFor("moons", { radius: 0.1, satellites: 5, parent: 9 }, { fov_deg: 45, aspect: 2 }, reach);
  const tall = shotFor("moons", { radius: 0.1, satellites: 5, parent: 9 }, { fov_deg: 45, aspect: 0.5 }, reach);
  assert.ok(tall.distance > wide.distance * 1.5);
});

test("Explore and Play frame on a press; Edit only selects", () => {
  assert.equal(pressFrames("explore"), true);
  assert.equal(pressFrames("run"), true);
  assert.equal(pressFrames("build"), false);
  assert.equal(pressFrames("edit"), false);
});
