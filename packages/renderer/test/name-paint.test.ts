// Where a ship's name is painted: round a ball or a drum, straight on a flat side, always short enough to be read from
// one side, and on the hull when the part it would go on is inside one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { placeBuild } from "../src/ship-build.ts";
import { nameCarrier } from "../src/builder-shapes.ts";
import { nameLay } from "../src/name-paint.ts";
import { packDesigns } from "../src/assembly.ts";
import type { PartsPalette } from "../../ui-contract/src/index.ts";

const pack = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}/pack.json`, import.meta.url), "utf8"));
const base = pack("packs/base-parts").provides.other.palette as PartsPalette;
const [parts, ships] = [pack("store-packs/starship-parts"), pack("store-packs/mothership-ships")];
const PALETTE: PartsPalette = { ...base, parts: [...base.parts, ...parts.provides.other.palette.parts] };
const DESIGNS = packDesigns([parts, ships]);
const carrier = (id: string) => nameCarrier(placeBuild(DESIGNS.find((d) => d.id.endsWith(`.${id}`))!.build, PALETTE).placed)!;

test("a name follows the shape it is on: a ball, a drum, a flat side", () => {
  assert.equal(nameLay(carrier("metamorphosis"), 8).lie, "ball");
  assert.equal(nameLay(carrier("aava-s5"), 8).lie, "drum");
  assert.equal(nameLay(carrier("dunlin"), 8).lie, "flat");
});

test("a name on a ball stays on the side that faces you, at the ball's middle", () => {
  const ball = carrier("metamorphosis");
  const r = ball.part.shape.radius_m;
  const lay = nameLay(ball, 8);
  assert.ok(lay.wide_m / 2 / r < 0.8, "each end is under 46 degrees round");
  assert.ok(Math.abs(lay.at[0] - (ball.x0 + r)) < 0.2);
  assert.ok(Math.abs(lay.wide_m / lay.high_m - 8) < 1e-9);
  assert.equal(lay.down_m, 0);
  // A short name is held by its height instead.
  assert.equal(nameLay(ball, 1).high_m, 0.5 * r);
});

test("on a deck the name hangs clear of the windows along its middle", () => {
  for (const id of ["aava-s5", "boarding-skiff", "arma-type-19"]) {
    const lay = nameLay(carrier(id), 8);
    assert.ok(lay.down_m - lay.high_m / 2 > 0.05 * lay.r, id);
  }
});

test("a deck inside a hull gives its name to the hull", () => {
  assert.equal(carrier("gauss-fac-grendel").key, "armour");
  assert.equal(carrier("aava-s5").key, "drum");
});
