// Built things on the ground (GC1 to GC3): the designs the parts pack ships stand, found their slabs, know their deck, and
// lie as wrecks the same way every time.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { builtModel, builtPoint, footprint, standBuilt, type BuiltModel, type BuiltThing } from "../src/index.ts";

const pack = JSON.parse(readFileSync(new URL("../../../packs/base-parts/pack.json", import.meta.url), "utf8"));
const palette = pack.provides.other.palette;
const model = (id: string): BuiltModel => {
  const d = pack.provides.other.designs.find((x: { id: string }) => x.id === id);
  assert.ok(d, id);
  const m = builtModel(d.made.build, palette, {});
  assert.ok(m, id);
  return m;
};
const thing = (m: BuiltModel, more: Partial<BuiltThing> = {}): BuiltThing => ({ id: "u:x/construct:a", name: "A", at_m: [30, -10], model: m, wrecked: false, ...more });
/** A hillside, one in ten up to the east. */
const hill = (x: number) => x / 10;

test("a pad is a deck: rated, clear, and level over a hillside on a foundation that reaches the low side", () => {
  const m = model("landing-pad");
  assert.ok(m.deck && m.slab, "it has a deck and a slab");
  assert.equal(m.deck.rated_kg, 250000);
  assert.ok(m.deck.radius_m > 10 && m.deck.radius_m < 13, `${m.deck.radius_m} m`);
  const s = standBuilt(thing(m), hill);
  assert.deepEqual(s.axes[0], [0, 0, 1], "upright, whatever the slope");
  const stern = builtPoint(s, [m.bounds[0][0], 0, 0]);
  const r = m.slab.radius_m;
  assert.ok(stern[2] >= hill(30 + r) - 0.05, "clear of the highest ground under it");
  assert.ok(stern[2] - s.foundation_m <= hill(30 - r), "and founded on the lowest");
});

test("a base and an air plant have slabs and no deck to land on, for what stands on them", () => {
  for (const id of ["ground-base", "air-plant"]) {
    const m = model(id);
    assert.ok(m.slab, id);
    assert.equal(m.deck, undefined, `${id} is no landing pad`);
  }
});

test("a wreck lies the same way every time, another lies another way, and a building leans on its slab", () => {
  const m = model("ground-base");
  const a = standBuilt(thing(m, { wrecked: true }), hill);
  assert.deepEqual(standBuilt(thing(m, { wrecked: true }), hill), a);
  assert.notDeepEqual(standBuilt(thing(m, { wrecked: true, id: "u:x/construct:b" }), hill).axes, a.axes);
  assert.ok(a.axes[0][2] > 0.95 && a.axes[0][2] < 0.9995, "tipped, not toppled");
  const { slab: _, ...ship } = m;
  const lies = standBuilt(thing(ship as BuiltModel, { wrecked: true }), () => 0);
  assert.ok(Math.abs(lies.axes[0][2]) < 1e-9, "a hull lies along the ground");
  for (const s of [a, lies]) {
    const [x, y, z] = s.axes;
    for (const v of [x, y, z]) assert.ok(Math.abs(Math.hypot(...v) - 1) < 1e-9);
    const det = x[0] * (y[1] * z[2] - y[2] * z[1]) - x[1] * (y[0] * z[2] - y[2] * z[0]) + x[2] * (y[0] * z[1] - y[1] * z[0]);
    assert.ok(Math.abs(det - 1) < 1e-9, "a turn, never a mirror");
  }
  assert.ok(footprint(thing(m)) > 5);
});

test("a winged craft by itself lies on its belly, and on its launcher it points up", () => {
  const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../store-packs/${p}`, import.meta.url), "utf8"));
  const held = ["parts", "rockets", "craft-parts"].flatMap((f) => read(`spaceflight-parts/builds/${f}.json`).parts);
  const all = { ...palette, parts: [...palette.parts, ...held] };
  const of = (p: string, id: string) => builtModel(read(`${p}/pack.json`).provides.other.designs.find((x: { id: string }) => x.id === id).made.build, all, {})!;
  const down = of("spaceflight-parts", "space-shuttle-orbiter");
  const s = standBuilt(thing(down), () => 5);
  assert.equal(s.axes[0][2], 0, "level");
  assert.deepEqual(s.axes[2], [0, 0, 1], "its fin up");
  assert.ok(Math.abs(builtPoint(s, [0, 0, down.bounds[0][2]])[2] - 5) < 1e-9, "its lowest point on the ground");
  const up = standBuilt(thing(of("for-all-mankind-parts", "fan.for-all-mankind-parts.space-shuttle-stack")), () => 5);
  assert.ok(up.axes[0][2] > 0.99, "upright on its pad");
});

test("a dome among a base's rooms has its foot carried down on a slope, as the rooms have", () => {
  const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../store-packs/${p}`, import.meta.url), "utf8")).provides.other;
  const [star, fam] = [read("starship-parts/pack.json"), read("for-all-mankind-parts/pack.json")];
  const all = { ...palette, parts: [...palette.parts, ...(star.palette ?? star).parts, ...(fam.palette ?? fam).parts] };
  const build = JSON.parse(readFileSync(new URL("../../../store-packs/for-all-mankind-parts/builds/isn-mars-base.json", import.meta.url), "utf8"));
  const m = builtModel({ parts: build.elements }, all, {})!;
  assert.equal(m.skirts?.length, 1);
  const s = standBuilt(thing(m), hill);
  assert.deepEqual(s.axes[0], [0, 0, 1], "level");
  assert.ok(s.foundation_m > 1);
});
