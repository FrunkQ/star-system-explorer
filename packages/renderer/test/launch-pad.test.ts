import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { PartsPalette } from "../../ui-contract/src/index.ts";
import { builtModel } from "../src/ground-built.ts";
import { launchPad, PAD_LOOKS, STANDING_PADS, standingPad } from "../src/launch-pad.ts";
import { LAUNCH } from "../src/launch-pieces.ts";
import { placeBuild } from "../src/ship-build.ts";

const pack = JSON.parse(readFileSync(new URL("../../../packs/base-parts/pack.json", import.meta.url), "utf8")).provides.other as { palette: PartsPalette; designs: { id: string; class: string; made: { build: { parts: unknown } } }[] };
const palette = pack.palette;
const saturn = { length_m: 110.6, width_m: 10.06, hold_m: 3.7, widths_m: [[0, 10.06], [67, 6.6], [92, 3.9]] as [number, number][] };

test("a pad of every look stands on one slab for a rocket of any size, with nothing left out", () => {
  for (const look of PAD_LOOKS)
    for (const rocket of [saturn, { length_m: 18, width_m: 1.2 }, { length_m: 123, width_m: 9 }]) {
      const pad = launchPad({ look, rocket });
      const { placed, notes } = placeBuild(pad.build, palette);
      assert.deepEqual(notes, [], look);
      assert.equal(placed.length, pad.build.parts.length);
      const m = builtModel(pad.build, palette)!;
      assert.ok(m.slab && !m.floors, "founded as one");
      assert.ok(m.lamps.length > 0);
      assert.ok(m.indices.length / 3 < 40000, `${m.indices.length / 3} triangles`);
      assert.ok([...m.positions].every(Number.isFinite));
      assert.ok(pad.clear_m > pad.stand_m && pad.stand_m < m.bounds[1][0]);
    }
});

test("nothing of the pad stands where the rocket is, but the clamps that hold it and the arms at its skin", () => {
  for (const look of PAD_LOOKS) {
    const pad = launchPad({ look, rocket: saturn });
    const m = builtModel({ ...pad.build, parts: pad.build.parts.filter((p) => !p.key.startsWith("clamp") && !p.key.startsWith("arm")) }, palette)!;
    for (let i = 0; i < m.positions.length; i += 3) {
      const [x, y, z] = [m.positions[i]!, m.positions[i + 1]!, m.positions[i + 2]!];
      assert.ok(x < pad.stand_m + 0.01 || Math.hypot(y, z) > 5.03, `${look}: ${[x, y, z]}`);
    }
  }
});

test("an arm ends at the skin of the stage it reaches, and swings from the tower's face", () => {
  const pad = launchPad({ look: "apollo", rocket: { ...saturn, arms_m: [30, 80] } });
  const { placed } = placeBuild(pad.build, palette);
  for (const [i, r] of [5.03, 3.3].entries()) {
    const a = placed.find((q) => q.key === `arm-${i + 1}`)!;
    assert.ok(Math.abs(a.z - a.part.shape.radius_m - r) < 1e-6, `${a.z - a.part.shape.radius_m}`);
    assert.ok(Math.abs(a.x0 + a.part.shape.length_m / 2 - pad.stand_m - pad.moves.arms[i]!.height_m) < 1e-6);
    assert.ok(Math.abs(a.z + a.part.shape.radius_m - pad.moves.arms[i]!.hinge[1]) < 1e-6);
  }
});

test("the palette has a part for everything a pad is drawn from", () => {
  for (const roof of LAUNCH) assert.ok(palette.parts.some((p) => p.id === roof && p.shape.roof === roof), roof);
});

test("the parts pack holds a pad of each look as launchPad sets it out (node scripts/launch-pads.mjs, then build-base-parts.py)", () => {
  for (const p of STANDING_PADS) {
    const d = pack.designs.find((x) => x.id === p.id);
    assert.equal(d?.class, "site", p.id);
    assert.deepEqual(d!.made.build.parts, standingPad(p).parts, p.id);
  }
});
