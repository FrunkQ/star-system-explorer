// The starship parts pack and the ships built from it (the Mothership fan pack): every ship lays out whole, with nothing
// left out, sticking out of its bay or refusing its size, and is as long as the book says; a radiator vane narrows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Box3, Vector3, type BufferAttribute } from "three";
import { buildSize, placeBuild, type BuildRecipe } from "../src/ship-build.ts";
import { partShapes } from "../src/builder-shapes.ts";
import type { PartsPalette } from "../../ui-contract/src/index.ts";

const other = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}/pack.json`, import.meta.url), "utf8")).provides.other;
const base = other("packs/base-parts").palette as PartsPalette;
const PALETTE: PartsPalette = { ...base, parts: [...base.parts, ...other("store-packs/starship-parts").palette.parts] };
const DESIGNS = other("store-packs/mothership-ships").designs as { id: string; made: { build: BuildRecipe } }[];

/** Overall lengths in metres, from the Shipbreaker's Toolkit; the fighter's with its sail out. */
const LONG: Record<string, number> = {
  "aava-s5": 99, "sato-gs-grail-vi": 90, metamorphosis: 90, "valecore-t9lc-platypus": 119, "arma-type-19": 130, "sebaco-ras-62": 140, "gauss-fac-grendel": 135,
  "bas-lehman-contessa": 160, "tannhauser-hosho": 260, "northstar-paragon": 260, "boarding-skiff": 15.5, fighter: 127, "utility-pod": 5.5,
  "escape-pod": 3.5, "heavy-drop-pod": 6.5, "coffin-lander": 5.5, "comoco-sawtooth": 8,
};

test("every ship of the fan pack lays out whole, at the book's length", () => {
  assert.equal(DESIGNS.length, Object.keys(LONG).length);
  for (const d of DESIGNS) {
    const { placed, notes } = placeBuild(d.made.build, PALETTE);
    assert.deepEqual(notes, [], d.id);
    assert.equal(placed.length, d.made.build.parts.length, d.id);
    const want = LONG[d.id.split(".").pop()!]!;
    const long = buildSize(placed).length_m;
    assert.ok(Math.abs(long - want) <= Math.max(0.35, 0.02 * want), `${d.id}: ${long} m, the book says ${want}`);
  }
});

test("a drop ship's tiles lie flat under it, in the Kittiwake and in its little sister", () => {
  const builds = [other("packs/base-parts").designs.find((d: { id: string }) => d.id === "kittiwake"), other("store-packs/starship-parts").designs[0]];
  for (const d of builds) {
    const { placed, notes } = placeBuild(d.made.build, PALETTE);
    assert.deepEqual(notes, [], d.id);
    const tiles = placed.filter((q) => q.part.kind === "shield");
    assert.equal(tiles.length, 5, d.id);
    for (const q of tiles) {
      const box = new Box3();
      for (const p of partShapes(q, 16)) box.union(new Box3().setFromBufferAttribute(p.geometry.attributes.position as BufferAttribute));
      const size = box.getSize(new Vector3());
      assert.ok(size.y > 2 * size.z, `${d.id} ${q.key}: ${size.y} m across, ${size.z} m high`);
    }
  }
  assert.ok(Math.abs(buildSize(placeBuild(builds[1].made.build, PALETTE).placed).length_m - 17) < 0.35);
});

test("a radiator that gives a taper narrows to its tip", () => {
  const widthAt = (part: string, from: number, to: number) => {
    const [q] = placeBuild({ format: "sse.build/1", name: "one", parts: [{ key: "a", part }] }, PALETTE).placed;
    let [lo, hi] = [Infinity, -Infinity];
    const span = q!.part.shape.span_m!;
    for (const p of partShapes(q!, 16)) {
      const pos = p.geometry.attributes.position!;
      for (let i = 0; i < pos.count; i++) {
        const out = Math.hypot(pos.getY(i), pos.getZ(i)) / span;
        if (out >= from && out <= to) (lo = Math.min(lo, pos.getX(i))), (hi = Math.max(hi, pos.getX(i)));
      }
    }
    return hi - lo;
  };
  assert.ok(Math.abs(widthAt("radiator-vane", 0.9, 1.1) / widthAt("radiator-vane", 0, 0.1) - 0.4) < 0.01);
  assert.ok(Math.abs(widthAt("radiator-panel", 0.9, 1.1) / widthAt("radiator-panel", 0, 0.1) - 1) < 0.01);
});
