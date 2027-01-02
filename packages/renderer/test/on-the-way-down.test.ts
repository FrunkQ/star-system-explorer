// What is left of a craft on its way down (LA6), read from its parts' own figures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { placeBuild, type BuildRecipe } from "../src/ship-build.ts";
import { buildShape, shipMesh } from "../src/index.ts";
import { shipFooting } from "../src/lander-rest.ts";
import { wayDown, wayDownAt, type WayDown } from "../src/on-the-way-down.ts";
import type { PartsPalette } from "../../ui-contract/src/index.ts";

const json = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const BASE = json("../../../packs/base-parts/pack.json").provides.other.palette as PartsPalette;
const PALETTE: PartsPalette = { ...BASE, parts: [...BASE.parts, ...json("../../../store-packs/spaceflight-parts/builds/studies.json").parts] };
const DESIGNS = json("../../../store-packs/spaceflight-parts/pack.json").provides.other.designs as { id: string; made: { build: BuildRecipe } }[];
const build = (id: string) => DESIGNS.find((d) => d.id === id)!.made.build;
const keys = (id: string, at: WayDown) => wayDown(build(id), PALETTE, at).build.parts.map((p) => p.key).filter((k) => !/^[er]\d/.test(k));
const long = (id: string, at: WayDown) => {
  const d = wayDown(build(id), PALETTE, at);
  const { placed, notes } = placeBuild(d.build, d.palette);
  assert.deepEqual(notes, []);
  const q = placed.filter((p) => p.part.kind !== "engine");
  return Math.max(...q.map((p) => p.x0 + p.part.shape.length_m)) - Math.min(...q.map((p) => p.x0));
};

test("Pathfinder drops its shield, and is let go in a ball of bags", () => {
  const id = "mars-pathfinder-entry";
  assert.deepEqual(keys(id, "whole"), ["lander", "shield", "shell"]);
  assert.deepEqual(keys(id, "braking"), ["lander", "shell"]);
  assert.deepEqual(keys(id, "let-go"), ["lander"]);
  assert.ok(Math.abs(long(id, "down") - 5.8) < 1e-9);
});

test("Curiosity drops out of its shell, is let down on its lines and stands by itself", () => {
  const id = "curiosity-entry";
  assert.deepEqual(keys(id, "braking"), ["crane", "lines", "rover"]);
  assert.ok(long(id, "braking") > 9 && long(id, "braking") < 10, `${long(id, "braking")}`);
  assert.deepEqual(wayDown(build(id), PALETTE, "down").build.parts.map((p) => p.key), ["rover"]);
});

test("a craft that drops nothing stays the very same", () => {
  const b = build("starship-v3");
  for (const at of ["braking", "let-go", "down"] as const) assert.equal(wayDown(b, PALETTE, at).build, b);
  const e = [{ kind: "burn", t_s: 10 }, { kind: "let-go", t_s: 12 }];
  assert.deepEqual([5, 11, 13].map((t) => wayDownAt(e, t, false)), ["whole", "braking", "let-go"]);
});

test("what is left stands on the ground it covers, whatever it is made of", () => {
  for (const id of ["mars-pathfinder-entry", "curiosity-entry"]) {
    const d = wayDown(build(id), PALETTE, "down");
    const f = shipFooting(shipMesh(buildShape(d.build, d.palette), { segments: 16, panel_m: 1 }));
    assert.ok(f.com > 0 && f.com < 1, `${id} ${f.com}`);
    assert.ok(f.feet.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)) && Math.hypot(...f.feet[0]!) > 0.1, id);
  }
});
