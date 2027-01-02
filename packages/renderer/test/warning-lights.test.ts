// The red aircraft warning lights on launch and landing pads (WL1).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { BuildRecipe, PartsPalette } from "../../ui-contract/src/index.ts";
import { builtModel } from "../src/ground-built.ts";
import { launchPad, PAD_LOOKS, STANDING_PADS } from "../src/launch-pad.ts";
import { placeBuild } from "../src/ship-build.ts";
import { warningLights } from "../src/warning-lights.ts";

const pack = JSON.parse(readFileSync(new URL("../../../packs/base-parts/pack.json", import.meta.url), "utf8")).provides.other as { palette: PartsPalette; designs: { id: string; made: { build: BuildRecipe } }[] };
const lightsOf = (b: BuildRecipe) => warningLights(placeBuild(b, pack.palette).placed);
const BEACON = 4 * Math.PI * 2000;
const near = (a: number, b: number) => Math.abs(a - b) < 1;
const saturn = launchPad(STANDING_PADS.find((s) => s.id === "launch-pad-apollo")!.ask).build;

test("every pad's tallest thing carries a red light at its top, and it flashes 30 times a minute", () => {
  for (const look of PAD_LOOKS)
    for (const rocket of [{ length_m: 110.6, width_m: 10.06 }, { length_m: 18, width_m: 1.2 }, { length_m: 123, width_m: 9 }]) {
      const b = launchPad({ look, rocket }).build;
      const lights = lightsOf(b);
      const top = builtModel(b, pack.palette)!.bounds[1][0];
      const high = Math.max(...lights.map((l) => l.at[0]));
      // Only a rod may stand over it: 40 feet of one at most.
      assert.ok(high > top - 12.6 && high < top + 1, `${look}: light at ${high} m, top ${top} m`);
      for (const l of lights.filter((q) => q.at[0] === high)) assert.equal(l.flash_s, 2);
      for (const l of lights) assert.ok(l.colour_nm > 610 && l.colour_nm < 700 && l.at.every(Number.isFinite));
    }
});

test("Apollo's tower has a 2,000 candela beacon beside its rod, and two more half way up", () => {
  const lights = lightsOf(saturn);
  const top = lights.reduce((a, b) => (b.at[0] > a.at[0] ? b : a));
  assert.equal(top.key, "crane");
  assert.ok(near(top.flux_lm, BEACON) && top.at[0] > 150 && top.at[0] < 160);
  const heights = [...new Set(lights.map((l) => l.at[0]))].sort((a, b) => a - b);
  // Over 350 feet and up to 700: the top, and two as bright half way up, on opposite corners.
  assert.equal(heights.length, 2);
  const half = lights.filter((l) => l.at[0] === heights[0]);
  assert.equal(half.length, 2);
  assert.ok(half.every((l) => near(l.flux_lm, BEACON)) && near(heights[0]!, heights[1]! / 2));
  assert.ok(Math.hypot(half[0]!.at[1] - half[1]!.at[1], half[0]!.at[2] - half[1]!.at[2]) > 12);
  // They all go together.
  assert.ok(lights.every((l) => l.flash_s === 2 && l.lit === top.lit));
});

test("a mast of 150 to 350 feet has small lights below its beacons, and a long rod has two within 40 feet of its tip", () => {
  const b = launchPad(STANDING_PADS.find((s) => s.id === "launch-pad-modern")!.ask).build;
  const one = lightsOf(b).filter((l) => l.key === "mast-1");
  const mast = placeBuild(b, pack.palette).placed.find((q) => q.key === "mast-1")!;
  const tip = mast.x0 + mast.part.shape.length_m;
  assert.deepEqual(one.map((l) => near(l.flux_lm, BEACON)), [true, true, false, false]);
  for (const l of one.slice(0, 2)) assert.ok(tip - l.at[0] < 12.2);
});

test("a low pad gets small lights, not beacons, and a landing pad gets them on its masts", () => {
  for (const [id, n] of [["launch-pad-frontier", 2], ["landing-pad", 4]] as const) {
    const lights = lightsOf(pack.designs.find((d) => d.id === id)!.made.build);
    assert.ok(lights.every((l) => near(l.flux_lm, 4 * Math.PI * 32.5)));
    // What is lower than the tallest beside it burns steadily.
    assert.equal(lights.filter((l) => l.flash_s === 2).length, n);
  }
});

test("a part told to stay dark has none, and nothing that is not a pad has any", () => {
  const dark = { ...saturn, parts: saturn.parts.map((p) => (p.key === "tower" ? { ...p, unlit: true } : p)) } as BuildRecipe;
  assert.ok(lightsOf(dark).every((l) => l.key !== "tower" && l.key !== "crane"));
  for (const d of pack.designs)
    if (!/pad/.test(d.id)) assert.deepEqual(lightsOf(d.made.build), [], d.id);
});

test("they are among the built thing's lamps, which is what the ground draws", () => {
  const red = (b: BuildRecipe) => builtModel(b, pack.palette)!.lamps.filter((l) => l.colour_nm === 625 && l.flash_s === 2);
  assert.equal(red(saturn).length, lightsOf(saturn).length);
});

test("an arm, a clamp or a catch carriage drawn by itself never takes itself for the tallest thing", () => {
  for (const look of PAD_LOOKS) {
    const { build, moves } = launchPad({ look, rocket: { length_m: 123, width_m: 9 } });
    for (const { key } of [...moves.arms, ...moves.clamps]) {
      const only = new Set([key]);
      for (let n = 0; n !== only.size; ) ((n = only.size), build.parts.forEach((p) => p.on !== undefined && only.has(p.on) && only.add(p.key!)));
      assert.ok(!builtModel(build, pack.palette, undefined, 12, { only })?.lamps.some((l) => l.colour_nm), `${look}: ${key}`);
    }
  }
});
