import { test } from "node:test";
import assert from "node:assert/strict";
import { namesSeen, topsOf, type NamedTop } from "../src/index.ts";

// Standing at the site, looking north and level.
const lens = { eye: [0, 0, 2], fwd: [0, 1, 0], up: [0, 0, 1], fov_deg: 60 } as const;
const at = (id: string, x: number, y: number, z = 10): NamedTop => ({ id, name: `Base ${id}`, at: [x, y, z] });

test("names stand over what they name, nearest first, and none lies over another", () => {
  const seen = namesSeen([at("far", 1, 400, 34), at("near", 0, 100), at("east", 60, 120), at("behind", 0, -50)], lens, 1200, 800);
  assert.deepEqual(seen.map((s) => s.id), ["near", "east"], "one behind the nearer name waits, one behind the eye is not written");
  const [near, east] = seen;
  assert.ok(Math.abs(near!.x - 600) < 1 && near!.y < 400, "straight ahead, and over the horizon as its top is over the eye");
  assert.ok(east!.x > 600, "what is east is on the right");
  assert.deepEqual(namesSeen([{ ...at("near", 0, 100), of: "far" }, at("far", 1, 400, 34)], lens, 1200, 800).map((s) => s.id), ["far"], "a base is named before what belongs to it");
  assert.equal(namesSeen([at("near", 0, 100), at("east", 60, 120)], lens, 1200, 800, 1).length, 1);
});

test("what belongs to a base says only what it adds to the base's own name", () => {
  const stand = { origin: [0, 0, 0] };
  const of = (name: string) => ({ thing: { id: name, name, model: { bounds: [[0, 0, 0], [12, 1, 1]] } }, stand });
  const tops = topsOf([of("Ares dish"), of("Ares dish under a radome 2"), of("Ares"), of("Aresville")] as never);
  assert.deepEqual(tops.map((t) => t.name), ["dish", "dish under a radome 2", "Ares", "Aresville"]);
  assert.equal(tops[1]!.of, "Ares");
  assert.equal(tops[2]!.at[2], 12);
});
