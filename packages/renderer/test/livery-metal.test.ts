// A livery whose plate is unpainted metal is lit as metal in the landing film; every other plate is paint.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bareMetal } from "../src/livery.ts";
import { Library } from "../src/materials/library.ts";

const ships = JSON.parse(readFileSync(new URL("../../../packs/base-ships/pack.json", import.meta.url), "utf8")).provides.other;
const library = new Library({ materials: ships.built_materials, textures: ships.built_textures });

test("bare steel is metal, armour plate is paint, and an unknown plate is paint", () => {
  assert.equal(bareMetal(library, { plate: "steel-bare" }), "steel-bare");
  assert.equal(bareMetal(library, { plate: "armour-plate" }), null);
  assert.equal(bareMetal(library, { plate: "no-such-plate" }), null);
  assert.equal(bareMetal(library, {}), null);
  assert.equal(bareMetal(undefined, { plate: "steel-bare" }), null);
});
