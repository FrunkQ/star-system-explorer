// The Longburn fleet (store-packs/longburn-fleet): every ship lays out whole from the parts it names, with nothing left
// out, too big for its bay or refusing its size, and is the size its job asks for.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildSize, placeBuild, type BuildRecipe } from "../src/ship-build.ts";
import type { PartsPalette } from "../../ui-contract/src/index.ts";

const other = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}/pack.json`, import.meta.url), "utf8")).provides.other;
const base = other("packs/base-parts").palette as PartsPalette;
const fleet = other("store-packs/longburn-fleet");
const PALETTE: PartsPalette = { ...base, parts: [...base.parts, ...other("store-packs/starship-parts").palette.parts, ...fleet.palette.parts] };

/** Least and most overall length in metres, by job. */
const LONG: Record<string, [number, number]> = {
  "torpedo-frigate": [40, 60], "ice-hauler": [250, 350], battleship: [280, 400], "generation-ship": [800, 1300], "racing-pinnace": [14, 25], "rock-hopper": [20, 35],
  "heavy-cruiser": [140, 220], "troop-carrier": [90, 140], "patrol-destroyer": [80, 130], "passenger-liner": [220, 340], "salvage-tug": [55, 100], "patched-gunship": [70, 120],
};

test("every ship of the fleet lays out whole, at its job's size", () => {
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
