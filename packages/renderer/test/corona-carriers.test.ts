// The corona carriers (store-packs/corona-carriers): every ship lays out whole from the parts it names, with nothing left
// out, too big for its bay or refusing its size, and is the size its job asks for.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildSize, placeBuild, type BuildRecipe } from "../src/ship-build.ts";
import { shipPose, type ShipState } from "../src/ship-states.ts";
import type { PartsPalette } from "../../ui-contract/src/index.ts";
import { Matrix4, Vector3 } from "three";

const other = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}/pack.json`, import.meta.url), "utf8")).provides.other;
const base = other("packs/base-parts").palette as PartsPalette;
const fleet = other("store-packs/corona-carriers");
const PALETTE: PartsPalette = { ...base, parts: [...base.parts, ...other("store-packs/starship-parts").palette.parts, ...fleet.palette.parts] };

/** Least and most overall length in metres, by job. */
const LONG: Record<string, [number, number]> = {
  "plated-carrier": [800, 1000], "racked-carrier": [650, 850], "gallery-lighter": [24, 30], "rack-frigate": [90, 105], "antimatter-tender": [90, 120],
};

test("every corona carrier and what rides with it lays out whole, at its size", () => {
  assert.equal(fleet.designs.length, Object.keys(LONG).length);
  for (const d of fleet.designs as { id: string; made: { build: BuildRecipe } }[]) {
    const { placed, notes } = placeBuild(d.made.build, PALETTE);
    assert.deepEqual(notes, [], d.id);
    assert.equal(placed.length, d.made.build.parts.length, d.id);
    const long = buildSize(placed).length_m;
    const [least, most] = LONG[d.id.split(".").pop()!]!;
    assert.ok(long >= least && long <= most, `${d.id}: ${long} m`);
  }
});

test("for the dive the plated carrier's blades fold back, and the racked carrier's slabs fold forward into the plough's shade", () => {
  for (const [job, key, way] of [["plated-carrier", "blade", -1], ["racked-carrier", "slab", 1]] as const) {
    const d = fleet.designs.find((x: { id: string }) => x.id.endsWith(job)) as { made: { build: BuildRecipe }; states: ShipState[] };
    const { placed } = placeBuild(d.made.build, PALETTE);
    const [open, dive] = ["under-way", "dive"].map((id) => shipPose(placed, null, d.states.find((s) => s.id === id)!, 1));
    for (let i = 1; i <= 4; i++) {
      const q = placed.find((x) => x.key === `${key}-${i}`)!;
      const middle = new Vector3(...q.c!);
      const at = (p: typeof open) => middle.clone().applyMatrix4(p!.moved.get(q.key) ?? new Matrix4());
      assert.ok(way * (at(dive).x - at(open).x) > 40, `${key}-${i} folds the right way: from ${at(open).x} to ${at(dive).x} m`);
    }
  }
});
