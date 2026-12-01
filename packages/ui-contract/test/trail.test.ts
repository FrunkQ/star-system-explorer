import { test } from "node:test";
import assert from "node:assert/strict";
import { insideOf, levelOf, trailDown } from "../src/trail.ts";
import type { SceneSubject } from "../src/scene.ts";

const s = (address: string, label: string, parent?: string) => ({ address, label, kind: "body", ...(parent ? { parent } : {}) }) as SceneSubject;
const sol = [s("sun", "Sun"), s("earth", "Earth", "sun"), s("moon", "Moon", "earth"), s("iss", "ISS", "earth"), s("mars", "Mars", "sun"), s("phobos", "Phobos", "mars")];

test("the trail runs from the system down to the selection, the star left to the system's name", () => {
  assert.deepEqual(trailDown(sol, "moon").map((x) => x.label), ["Earth", "Moon"]);
  assert.deepEqual(trailDown(sol, "sun").map((x) => x.label), ["Sun"]);
  assert.deepEqual(trailDown(sol, null), []);
});

test("each step lists only its own level", () => {
  assert.deepEqual(levelOf(sol, "moon").map((x) => x.label), ["Moon", "ISS"]);
  // Just below the system: the star first, then what goes round it.
  assert.deepEqual(levelOf(sol, "earth").map((x) => x.label), ["Sun", "Earth", "Mars"]);
  assert.deepEqual(levelOf(sol, "sun").map((x) => x.label), ["Sun", "Earth", "Mars"]);
});

test("what is inside a step, for the next one down", () => {
  assert.deepEqual(insideOf(sol, "mars").map((x) => x.label), ["Phobos"]);
  assert.deepEqual(insideOf(sol, null).map((x) => x.label), ["Sun", "Earth", "Mars"]);
  assert.deepEqual(insideOf(sol, "phobos"), []);
});
