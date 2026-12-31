// A ship is lit inside by its lights' one setting, and one with none is dark (IL1).
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { packDesigns } from "../src/assembly.ts";
import { partShapes, ROOM_M } from "../src/builder-shapes.ts";
import { hullWindows, windowed, windowPieces } from "../src/hull-windows.ts";
import { indoorLights, lightsSetting, partLamps, roomsLit, runningLights } from "../src/running-lights.ts";
import { placeBuild, type BuildRecipe } from "../src/ship-build.ts";
import { brokenModel } from "../src/space-broken.ts";
import { spaceModel } from "../src/space-built.ts";
import { stackPalette } from "../../ui-contract/src/index.ts";

const root = new URL("../../../", import.meta.url);
const read = (p: string) => JSON.parse(readFileSync(new URL(`${p}/pack.json`, root), "utf8"));
const stores = readdirSync(new URL("store-packs", root)).filter((d) => existsSync(new URL(`store-packs/${d}/pack.json`, root))).map((d) => `store-packs/${d}`);
const packs = ["packs/base-parts", ...stores].map(read);
const palette = stackPalette(packs[0].provides.other.palette, packs);
const designs = packDesigns(packs);
const build = (id: string) => designs.find((d) => d.id.endsWith(id))!.build as BuildRecipe;
const windows = (r: BuildRecipe) => hullWindows(placeBuild(r, palette).placed);

test("the rooms go from none lit to all of them as the lights go up", () => {
  const steps = [0, 0.05, 0.25, 0.5, 0.75, 1].map(roomsLit);
  assert.equal(steps[0], 0);
  assert.equal(steps.at(-1), 1);
  for (let i = 1; i < steps.length; i++) assert.ok(steps[i]! > steps[i - 1]!);
  assert.equal(indoorLights({}), 0.5, "a build that says nothing is lit as usual, engines or none");
});

test("a crew's decks have windows, and a ship with no lights is dark inside and out", () => {
  const ship = build(".metamorphosis");
  assert.ok(windowed(ship) && windows(ship).length > 20);
  const dark = { ...ship, running_lights: 0 };
  assert.ok(!windowed(dark));
  assert.equal(indoorLights(dark), 0);
  assert.equal(runningLights(placeBuild(dark, palette).placed, 0).length, 0);
});

test("the ship whose makers cannot see has no lamp and no window", () => {
  const { placed } = placeBuild(build("blip-a"), palette);
  assert.ok(placed.length && placed.every((q) => q.built.unlit));
  const r = build("blip-a");
  assert.equal(hullWindows(placed).length + partLamps(placed).length + runningLights(placed, lightsSetting(r, placed)).length, 0);
  assert.ok(placed.every((q) => partShapes(q, 12).every((p) => p.finish !== "window")));
});

test("a real craft is given no windows it did not have", () => {
  for (const d of designs) if ((d.build as BuildRecipe).looks?.livery?.fittings === false) assert.ok(!windowed(d.build as BuildRecipe), d.id);
});

test("every pane faces out from its own part, and looks into the middle of a room of its own", () => {
  const { placed } = placeBuild(build(".passenger-liner"), palette);
  const all = hullWindows(placed);
  assert.ok(all.length > 10);
  assert.equal(hullWindows(placed), all, "worked out once");
  for (const w of all) {
    assert.ok(Math.abs(w.out.length() - 1) < 1e-6 && Math.abs(w.out.dot(w.along)) < 1e-6);
    assert.equal(placed.find((q) => q.key === w.key)!.part.kind, "habitat");
  }
  for (const [pane, frame] of windowPieces(all).values()) {
    assert.deepEqual([pane!.finish, frame!.finish], ["window", "spine"]);
    const uv = pane!.geometry.attributes["uv"]!;
    // Eight faces to a pane, and none of them over the edge of its room.
    for (let i = 0; i < uv.count; i += 24) {
      const rooms = new Set(Array.from({ length: 24 }, (_, k) => `${Math.floor(uv.getX(i + k) / ROOM_M)}/${Math.floor(uv.getY(i + k) / ROOM_M)}`));
      assert.equal(rooms.size, 1);
    }
  }
});

test("a wreck is dark inside", () => {
  const m = spaceModel(build(".metamorphosis"), palette, { surfaces: {} } as never)!;
  assert.ok(m.windows && m.indoor === 0.5);
  const broken = brokenModel(m, { at_s: 1, pieces: [{ keys: m.placed.map((q) => q.key) }] } as never);
  assert.equal(broken.indoor, 0);
});
