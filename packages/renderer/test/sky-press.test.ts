// A press on the sky (Y5e): one rule for every view that draws the sky's lights (the worlds: ground-worlds.test.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { lookProjection, pressSky } from "../src/sky-press.ts";
import { starColourWord } from "../../ui-contract/src/index.ts";

test("a press takes the brightest light within reach, and opens at the light, not the finger", () => {
  const project = lookProjection({ forward: [0, 1, 0], up: [0, 0, 1], fovY: Math.PI / 3, width: 800, height: 600 });
  // Straight ahead lands in the middle; behind the eye is never on the canvas.
  assert.deepEqual(project([0, 1, 0]), { x: 400, y: 300 });
  assert.equal(project([0, -1, 0]), null);
  const k = 300 / Math.tan(Math.PI / 6);
  // Three lights: a faint one under the finger, a bright one 5 px right, a brighter one 30 px away.
  const at = (px: number) => [px / k, 1, 0];
  const dirs = [...at(0), ...at(5), ...at(30)];
  const light = [0.1, 0.1, 0.1, 1, 1, 1, 9, 9, 9];
  const hit = pressSky(dirs, light, project, 400, 300);
  assert.equal(hit?.i, 1);
  assert.ok(Math.abs(hit!.x - 405) < 1e-6);
  // Nothing within reach: no light.
  assert.equal(pressSky(dirs, light, project, 400, 100), null);
  // A view that hides a light (behind the ground) gives null for it: the next brightest in reach is taken.
  assert.equal(pressSky(dirs, light, (d) => (d[0] > 4 / k ? null : project(d)), 400, 300)?.i, 0);
});

test("a star's colour word and letter by the Morgan-Keenan edges", () => {
  assert.deepEqual(starColourWord(5772), { word: "yellow", letter: "G" });
  assert.deepEqual(starColourWord(3300), { word: "red", letter: "M" });
  assert.deepEqual(starColourWord(9940), { word: "white", letter: "A" });
  assert.deepEqual(starColourWord(4500), { word: "orange", letter: "K" });
});
