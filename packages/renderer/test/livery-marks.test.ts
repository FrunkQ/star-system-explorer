// Where a craft's livery marks fall: char round its engines' mouths, and the side of it that meets the air; and a
// pack's design opening in the livery it names.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { placeBuild, type BuildRecipe } from "../src/ship-build.ts";
import { hotSide, scorchOn } from "../src/livery-marks.ts";
import { dressed, packDesigns } from "../src/assembly.ts";
import { Library, readLooks } from "../src/materials/library.ts";
import type { PartsPalette } from "../../ui-contract/src/index.ts";

const pack = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}/pack.json`, import.meta.url), "utf8"));
const base = pack("packs/base-parts").provides.other.palette as PartsPalette;
const [parts, ships] = [pack("store-packs/starship-parts"), pack("store-packs/mothership-ships")];
const PALETTE: PartsPalette = { ...base, parts: [...base.parts, ...parts.provides.other.palette.parts] };
const DESIGNS = packDesigns([parts, ships]);
const placedOf = (id: string) => placeBuild(DESIGNS.find((d) => d.id.endsWith(`.${id}`))!.build, PALETTE).placed;

test("an engine chars its own mouth, less ahead of it and to the side, and leaves the far end alone", () => {
  const placed = placedOf("boarding-skiff");
  const at = scorchOn(placed);
  const e = placed.find((q) => q.key === "engine")!;
  const r = e.part.shape.radius_m;
  assert.equal(at(e.x0, 0, r), 1);
  assert.ok(at(e.x0 + 2 * r, 0, r) < 1 && at(e.x0 + 2 * r, 0, r) > 0);
  assert.ok(at(e.x0, 0, 2 * r) < at(e.x0, 0, r));
  assert.ok(at(14, 0, 1.6) <= 0);
  // Beside a plume it is no worse further aft than at the mouth.
  assert.equal(at(e.x0 - 50, 0, 2 * r), at(e.x0, 0, 2 * r));
  assert.equal(scorchOn([])(0, 0, 0), -1);
});

test("a drop ship meets the air on its belly, a pod on its tail", () => {
  const ship = hotSide(placedOf("dunlin"));
  assert.equal(ship.stance, "belly");
  assert.ok(ship.foot_m < -1 && ship.foot_m > -1.5, `${ship.foot_m}`);
  const pod = hotSide(placedOf("heavy-drop-pod"));
  assert.equal(pod.stance, "tail");
  assert.ok(Math.abs(pod.foot_m) < 1);
});

test("every ship of the pack opens in its own livery, whose plate and tiles the library holds", () => {
  const looks = readLooks(pack("packs/base-ships").provides.other);
  assert.equal(DESIGNS.length, 17);
  for (const d of DESIGNS) {
    const own = d.build.looks!;
    const lib = new Library(looks, own);
    assert.deepEqual(lib.refused, [], d.id);
    for (const id of [own.livery!.plate!, own.livery!.tiles!]) {
      const m = lib.material(id);
      assert.ok(m, `${d.id}: ${id}`);
      assert.deepEqual(lib.checkRefs(m!), [], d.id);
    }
  }
  const mine: BuildRecipe = { format: "sse.build/1", name: "mine", parts: [], looks: { livery: { plate: "chrome" } } };
  assert.equal(dressed(mine, { plate: "armour-plate" }).looks!.livery!.plate, "chrome");
});
