// WP4, one relief rule (world-pictures design, accepted by Alex 1 Dec 2026): every True picture of a world draws its
// slopes at their true size, so the panel globe and the system view show the same craters at the same strength.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { LIBRARY, TRUE_RELIEF, type RecipeDoc } from "../src/index.ts";
import { plan } from "../src/recipe.ts";

const dir = new URL("../src/recipes/", import.meta.url);
const recipes: RecipeDoc[] = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")));
const root = new URL("../../../", import.meta.url);

test("True's relief knob at TRUE_RELIEF draws slopes at their true size", () => {
  const tc = recipes.find((r) => r.id === "true-colour")!;
  for (const tier of ["gpu-high", "gpu-basic", "canvas"] as const) {
    const p = plan(tc, LIBRARY, tier, 0, { relief: TRUE_RELIEF, detail: 0.5 });
    const relief = p.passes.find((x) => x.id === "relief");
    assert.equal(Number(relief?.params.exaggeration), 1, tier);
  }
});

test("the panel globe, a player's orbit view and a postcard all use the one relief rule", () => {
  for (const f of ["packages/views/body/src/BodyPicture.svelte", "packages/views/body/src/PlayerOrbit.svelte", "packages/shell/src/postcards/still.ts"]) {
    const src = readFileSync(new URL(f, root), "utf8");
    assert.match(src, /relief: TRUE_RELIEF/, f);
    assert.doesNotMatch(src, /relief: 0\.5/, f);
  }
});
