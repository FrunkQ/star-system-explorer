// A ship's running lights find their own places: red to port, green to starboard, several sets on a long ship, more as
// the slider goes up, none on real craft or buildings, and never flashing faster than twice a second.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { placeBuild, type BuildRecipe } from "../src/ship-build.ts";
import { beatAt, lightsSetting, runningLights, shownFrom, SIMPLE_LIGHTS, type ShipLamp } from "../src/running-lights.ts";
import { lampRgb } from "../src/lights.ts";
import { flashAt } from "../src/ground-built.ts";
import { packDesigns } from "../src/assembly.ts";
import { bellyShip } from "../src/belly-lander.ts";
import type { PartsPalette } from "../../ui-contract/src/index.ts";

const pack = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}/pack.json`, import.meta.url), "utf8"));
const base = pack("packs/base-parts");
const [parts, ships, flown] = [pack("store-packs/starship-parts"), pack("store-packs/mothership-ships"), pack("store-packs/spaceflight-parts")];
const PALETTE: PartsPalette = { ...base.provides.other.palette, parts: [base, parts, flown].flatMap((p) => p.provides.other.palette?.parts ?? []) };
const DESIGNS = packDesigns([base, parts, ships]);
const lightsOf = (id: string, setting?: number) => {
  const build = DESIGNS.find((d) => d.id === id || d.id.endsWith(`.${id}`))!.build;
  const { placed } = placeBuild(build, PALETTE);
  return runningLights(placed, setting ?? lightsSetting(build, placed));
};
const red = (l: ShipLamp) => l.colour_nm !== undefined && l.colour_nm > 600;
const steady = (l: ShipLamp) => !l.flash_s;

const green = (l: ShipLamp) => l.colour_nm !== undefined && l.colour_nm < 560;
const orange = (l: ShipLamp) => l.colour_nm !== undefined && !red(l) && !green(l);
const white = (l: ShipLamp) => l.colour_nm === undefined;
const flashes = (l: ShipLamp) => l.flash_s !== undefined;

test("every ship of the fan pack has its lights without being asked: red to port, green to starboard, white aft, a white beacon above and an orange one below", () => {
  for (const d of packDesigns([parts, ships])) {
    const l = lightsOf(d.id);
    // They are what a thing that flies shows: a ground vehicle has headlamps instead.
    if (d.class === "vehicle") {
      assert.deepEqual(l, [], d.id);
      continue;
    }
    const [port, starboard] = [l.filter(red), l.filter(green)];
    assert.ok(port.length >= 1 && port.length === starboard.length, `${d.id}: ${port.length} red, ${starboard.length} green`);
    assert.ok([...port, ...starboard].every(steady), d.id);
    // Port is the ship's left: its y is more than its other side's.
    port.forEach((p, i) => assert.ok(p.at[1] > starboard[i]!.at[1] + 0.5, d.id));
    assert.equal(l.filter((x) => white(x) && x.arc).length, 1, `${d.id} has one stern light`);
    const [above, below] = [l.filter((x) => white(x) && flashes(x)), l.filter(orange)];
    assert.ok(above.length >= 1 && above.length === below.length && below.every(flashes), `${d.id} has beacons`);
    above.forEach((a, i) => assert.ok(a.at[2] > below[i]!.at[2], `${d.id}: white above orange`));
  }
});

test("a long ship has more of every colour, and no side is all one colour", () => {
  const sets = (id: string) => [red, green, orange, (x: ShipLamp) => white(x) && flashes(x)].map((is) => lightsOf(id).filter(is).length);
  assert.deepEqual(sets("dunlin"), [1, 1, 1, 1]);
  assert.deepEqual(sets("metamorphosis"), [2, 2, 2, 2]);
  assert.deepEqual(sets("northstar-paragon"), [3, 3, 3, 3]);
  // Between two sets stands a white one on each side.
  assert.equal(lightsOf("northstar-paragon").filter((x) => white(x) && steady(x) && !x.arc).length, 4);
});

test("the slider sets them closer, and only full on makes whole rows", () => {
  assert.equal(lightsOf("metamorphosis", 0).length, 0);
  const counts = [SIMPLE_LIGHTS, 0.3, 0.6, 0.95, 1].map((k) => lightsOf("metamorphosis", k).length);
  for (let i = 1; i < counts.length; i++) assert.ok(counts[i]! > counts[i - 1]!, counts.join(" "));
  assert.ok(counts[3]! < 60 && counts[4]! > 100 && counts[4]! < 200, counts.join(" "));
  const all = lightsOf("metamorphosis", 1);
  assert.ok(all.filter(white).length > 2 * all.filter((x) => red(x) || green(x)).length, "mostly white");
});

test("a side light is seen from its own side and ahead, the stern light from behind, a beacon from anywhere", () => {
  const l = lightsOf("dunlin");
  const seen = (x: number, y: number) => l.filter((p) => shownFrom(p, [x, y]) > 0.6 && p.arc).map((p) => (red(p) ? "red" : green(p) ? "green" : "white"));
  assert.deepEqual(seen(0, 1), ["red"]);
  assert.deepEqual(seen(0, -1), ["green"]);
  assert.deepEqual(seen(-1, 0), ["white"]);
  assert.deepEqual(seen(1, 0.1), ["red"]);
  assert.deepEqual(seen(1, -0.1), ["green"]);
  for (const [x, y] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) for (const p of l.filter(flashes)) assert.equal(shownFrom(p, [x, y]), 1);
});

test("a station, which goes nowhere, has beacons and white lights but no red or green", () => {
  const { build } = DESIGNS.find((d) => d.id === "ground-base")!;
  const l = runningLights(placeBuild(build, PALETTE).placed, SIMPLE_LIGHTS);
  assert.ok(l.length > 0 && !l.some((x) => red(x) || green(x) || x.arc));
});

// Its people have no eyes (Alex, 27 Dec 2026), so the ship carries no light at all; docked, only the Hail Mary's own show.
test("the Blip-A is dark, alone and docked", () => {
  const hm = pack("store-packs/hail-mary");
  const palette: PartsPalette = { ...PALETTE, parts: [...PALETTE.parts, ...hm.provides.other.palette.parts] };
  const ship = (id: string) => {
    const { build } = packDesigns([base, hm]).find((d) => d.id === `fan.hail-mary.${id}`)!;
    const { placed } = placeBuild(build, palette);
    return { build, lamps: runningLights(placed, lightsSetting(build, placed)) };
  };
  assert.ok(ship("hail-mary").lamps.length > 4);
  assert.equal(ship("blip-a").lamps.length, 0);
  const { build, lamps } = ship("docked-pair");
  assert.ok(lamps.length > 4, "the Hail Mary's own still show");
  assert.ok(lamps.every((l) => !build.parts.find((p) => p.key === l.key)?.unlit));
});

test("real craft and buildings are given no lights we made up, and a build's own setting wins", () => {
  const apollo = packDesigns([flown]).find((d) => (d.year ?? 0) < 1973 && d.build.parts.length > 2)!;
  assert.equal(apollo.build.running_lights, 0);
  const pad = DESIGNS.find((d) => d.id === "ground-base")!.build;
  assert.equal(lightsSetting(pad, placeBuild(pad, PALETTE).placed), 0);
  const own: BuildRecipe = { ...pad, running_lights: 0.5 };
  assert.equal(lightsSetting(own, placeBuild(own, PALETTE).placed), 0.5);
});

test("a ship whose makers cannot see carries none, alone or docked to one that does", () => {
  const hm = pack("store-packs/hail-mary").provides.other;
  const palette = { ...PALETTE, parts: [...PALETTE.parts, ...hm.palette.parts] };
  const lamps = (id: string) => runningLights(placeBuild(hm.designs.find((d: { id: string }) => d.id === `fan.hail-mary.${id}`).made.build, palette).placed, 1);
  assert.equal(lamps("blip-a").length, 0);
  const pair = lamps("docked-pair");
  assert.ok(pair.length > 20 && pair.every((l) => !l.key.startsWith("blip-")), "only the Hail Mary's half is lit");
});

test("they flash slower than twice a second, and burn steadily where motion is reduced", () => {
  for (const l of lightsOf("tannhauser-hosho", 1)) {
    if (!l.flash_s) continue;
    assert.ok(l.flash_s >= 0.5);
    assert.deepEqual(beatAt(l, null), { on: true, left_s: Infinity });
    assert.equal(beatAt(l, 0.01).on, true);
    const off = beatAt(l, 0.01).left_s + 0.02;
    assert.equal(beatAt(l, off).on, false);
    assert.equal(flashAt(l.flash_s, l.flash_s * 0.9, l.lit), 0);
  }
});

test("a red lamp is red and a green one green", () => {
  const [r, g] = [lampRgb(undefined, 625), lampRgb(undefined, 525)];
  assert.ok(r[0] > 10 * Math.max(r[1], r[2]));
  assert.ok(g[1] > 5 * g[0] && g[1] > 2 * g[2]);
});

test("a drop ship comes down with them, on the side they belong", () => {
  const d = pack("store-packs/starship-parts").provides.other.designs[0];
  const lamps = bellyShip(d.made.build, d.states, PALETTE)!.lamps;
  const green = lamps.find((l) => l.colour_nm === 525)!;
  assert.ok(green.at[1] < 0);
  assert.ok(lamps.filter((l) => l.beam_deg < 180).length >= 2, "its landing lamps are still there");
});
