import test from "node:test";
import assert from "node:assert/strict";
import { liquidOf, liquidSeaOptics, withLiquid } from "../src/liquid-optics.ts";
import { sampleColour, type SurfaceTile } from "../../ui-contract/src/index.ts";

const tile = (address: string, cover: number[]): SurfaceTile =>
  ({ address, key: { face: 0, level: 0, x: 0, y: 0 }, samples: 1, spacing_m: 1, epoch_myr: 0, elevation_dm: cover.map(() => -1000), material: cover.map(() => 0), cover, albedo: cover.map(() => 60), slope_ddeg: cover.map(() => 0), surface_age_myr: cover.map(() => 0), pending: [], hash: address }) as unknown as SurfaceTile;

test("a world's liquid optics come from its surface record and are found again by its tiles' addresses", () => {
  const rec = { address: "u:t/sys:a/b:wet", sea: { liquid: "water", deep_rgb: [0.0003, 0.0045, 0.059], absorb_per_m: [0.36, 0.055, 0.008], refractive_index: 1.335, note: "x" } };
  const o = liquidOf(rec);
  assert.deepEqual(o, { liquid: "water", deep_rgb: [0.0003, 0.0045, 0.059], absorb_per_m: [0.36, 0.055, 0.008], refractive_index: 1.335 });
  assert.deepEqual(liquidOf(undefined, "u:t/sys:a/b:wet/tile:0.3.1.2"), o, "a finer tile's address finds its world");
  assert.equal(liquidOf(undefined, "u:t/sys:a/b:dry"), null, "another world: none");
  assert.deepEqual(liquidOf({ address: "u:t/sys:a/b:methane", sea: { liquid: "methane", note: "the data sheet holds no liquid absorption" } }), { liquid: "methane" });
});

test("only tiles holding a sea are given the liquid, and a sea is coloured by it alone", () => {
  const o = { liquid: "water", deep_rgb: [0.0003, 0.0045, 0.059], absorb_per_m: [0.36, 0.055, 0.008], refractive_index: 1.335 };
  const [dry, wet] = withLiquid([tile("a", [0, 0]), tile("b", [0, 1])], o);
  assert.equal(dry!.liquid, undefined);
  assert.equal(wet!.liquid, o);
  const blue = sampleColour(wet!, 1);
  assert.ok(blue[2] > blue[0] + 20, `water is blue from its optics: ${blue}`);
  const clear = sampleColour(tile("c", [1]), 0);
  assert.ok(!(clear[2] > clear[0]), `a liquid without optics is not blue: ${clear}`);
  assert.deepEqual(withLiquid([tile("d", [1])], null).map((t) => t.liquid), [undefined]);
  assert.deepEqual(liquidSeaOptics(o), { deep_rgb: [0.0003, 0.0045, 0.059], absorb_per_m: [0.36, 0.055, 0.008], refractive_index: 1.335 });
});
