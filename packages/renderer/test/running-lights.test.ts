// A ship's running lights find their own places: red to port, green to starboard, several sets on a long ship, more as
// the slider goes up, none on real craft or buildings, and never flashing faster than twice a second.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { placeBuild, type BuildRecipe } from "../src/ship-build.ts";
import { beatAt, lightsSetting, runningLights, SIMPLE_LIGHTS, type ShipLamp } from "../src/running-lights.ts";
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

test("every ship of the fan pack has its lights without being asked: red to port, green to starboard, a stern light and a strobe", () => {
  for (const d of packDesigns([parts, ships])) {
    const l = lightsOf(d.id);
    // They are what a thing that flies shows: a ground vehicle has headlamps instead.
    if (d.class === "vehicle") {
      assert.deepEqual(l, [], d.id);
      continue;
    }
    const [port, starboard] = [l.filter((x) => red(x) && steady(x)), l.filter((x) => x.colour_nm !== undefined && !red(x))];
    assert.ok(port.length >= 1 && port.length === starboard.length, `${d.id}: ${port.length} red, ${starboard.length} green`);
    // Port is the ship's left: its y is more than its other side's.
    port.forEach((p, i) => assert.ok(p.at[1] > starboard[i]!.at[1] + 0.5, d.id));
    assert.equal(l.filter((x) => x.colour_nm === undefined && x.flash_s).length, 1, `${d.id} has one strobe`);
    assert.equal(l.filter((x) => x.colour_nm === undefined && !x.flash_s).length, 1, `${d.id} has one stern light`);
    assert.ok(l.some((x) => red(x) && x.flash_s), `${d.id} has a beacon`);
  }
});

test("a long ship has several sets", () => {
  const sets = (id: string) => lightsOf(id).filter((x) => red(x) && steady(x)).length;
  assert.equal(sets("dunlin"), 1);
  assert.equal(sets("metamorphosis"), 2);
  assert.ok(sets("northstar-paragon") >= 4);
});

test("the slider runs from none to many", () => {
  assert.equal(lightsOf("metamorphosis", 0).length, 0);
  const counts = [SIMPLE_LIGHTS, 0.3, 0.6, 1].map((k) => lightsOf("metamorphosis", k).length);
  for (let i = 1; i < counts.length; i++) assert.ok(counts[i]! > counts[i - 1]!, counts.join(" "));
  assert.ok(counts[3]! > 60 && counts[3]! < 200, `${counts[3]}`);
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
