// A rocket under a gas bag (LA5): the bag and the line that lets go with it lift the rocket and are not flown.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stagedRocket } from "../src/rocket-stages.ts";
import type { BuildRecipe } from "../src/ship-build.ts";
import type { PartsPalette } from "../../ui-contract/src/index.ts";

const json = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const BASE = json("../../../packs/base-parts/pack.json").provides.other.palette as PartsPalette;
const OWN = json("../../../store-packs/spaceflight-parts/builds/studies.json").parts as PartsPalette["parts"];
const PALETTE: PartsPalette = { ...BASE, parts: [...BASE.parts, ...OWN] };
const BUILD = json("../../../store-packs/spaceflight-parts/pack.json").provides.other.designs.find((d: { id: string }) => d.id === "air-launch-balloon").made.build as BuildRecipe;

test("the bag and its line stay behind, and the rocket is flown as it would be without them", () => {
  const r = stagedRocket(BUILD, PALETTE)!;
  const bare = stagedRocket({ ...BUILD, parts: BUILD.parts.filter((p) => p.key !== "bag" && p.key !== "line") }, PALETTE)!;
  assert.equal(r.hung, true);
  assert.equal(bare.hung, false);
  assert.deepEqual(r.flown, bare.flown);
  assert.equal(r.flown.stages.length, 2);
  assert.equal(r.flown.payload_kg, 100);
  assert.ok(!r.bodies.some((b) => b.parts.includes("bag") || b.parts.includes("line")));
});

test("a bag with nothing marked to let go still stays behind by itself", () => {
  const parts = BUILD.parts.map(({ lets_go: _, ...p }) => p);
  const r = stagedRocket({ ...BUILD, parts }, PALETTE)!;
  assert.equal(r.hung, true);
  assert.equal(Math.round(r.flown.payload_kg), 150);
});
