// A ship is lit inside by its lights' one setting, and one with none is dark (IL1).
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { Vector3 } from "three";
import { packDesigns } from "../src/assembly.ts";
import { partShapes, ROOM_M } from "../src/builder-shapes.ts";
import { inBay, litBays, stripOf } from "../src/bay-light.ts";
import { hullWindows, lookedInto, windowed, windowPieces } from "../src/hull-windows.ts";
import { indoorLights, lightsSetting, partLamps, roomsLit, runningLights } from "../src/running-lights.ts";
import { partToBuild, placeBuild, type BuildRecipe } from "../src/ship-build.ts";
import { builtModel } from "../src/ground-built.ts";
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

test("a real craft is given no windows it did not have, and is dark until somebody lights it", () => {
  const real = designs.map((d) => d.build as BuildRecipe).filter((b) => b.looks?.livery?.fittings === false);
  assert.ok(real.length > 10);
  for (const b of real) assert.ok(!windowed(b) && !windowed({ ...b, running_lights: 1 }), b.name);
  for (const b of real.filter((b) => b.running_lights === undefined || b.running_lights === 0)) assert.equal(indoorLights(b), 0, b.name);
  // The glass its maker gave it looks into rooms once there are lights on.
  const hotel = placeBuild(build(".polaris-hotel"), palette).placed;
  const lit = hotel.flatMap((q) => lookedInto(partShapes(q, 12)).filter((p) => p.finish === "window"));
  assert.ok(lit.length > 0 && lit.every((p) => p.geometry.attributes["tangent"] && !p.material));
});

test("on the ground a ship and a base have the same lit windows, and a wreck and a dark ship none", () => {
  const ship = builtModel(build(".metamorphosis"), palette)!;
  assert.ok(ship.rooms!.panes.length > 1000);
  assert.equal(ship.rooms!.uvs.length, 2 * ship.rooms!.panes.length);
  assert.equal(builtModel({ ...build(".metamorphosis"), running_lights: 0 }, palette)!.rooms, undefined);
  // A room of a base: each window its own, all facing out of a wall.
  const base = { format: "sse.build/1", name: "B", parts: [{ key: "a", part: "room-hall-3x3" }] } as unknown as BuildRecipe;
  const r = builtModel(base, palette)!.rooms!;
  assert.ok(r.panes.length >= 6 && r.panes.every((p) => p === 1));
  for (let i = 0; i < r.normals.length; i += 3) assert.ok(Math.abs(r.normals[i]!) < 0.7);
  const cells = new Set(Array.from(r.panes, (_, i) => Math.floor(r.uvs[2 * i]! / ROOM_M)));
  assert.equal(cells.size, r.keys.length, "a room to a window");
});

test("the room behind an open door is lit, along a strip that is inside it", () => {
  const { placed } = placeBuild(build("gannet"), palette);
  const [bay] = litBays(placed);
  assert.ok(bay);
  const strip = stripOf(bay.room);
  for (const x of [strip.from, strip.to]) assert.ok(inBay(bay.room, new Vector3(x, strip.y, strip.z)));
  assert.ok(!inBay(bay.room, new Vector3(bay.room.to_m + 1, 0, 0)));
  // Its metres are the build's: a point in the part is where partToBuild puts it.
  const q = placed.find((x) => x.key === bay.key)!;
  const p = new Vector3(3, 1, -1).applyMatrix4(bay.to);
  partToBuild(q, [3, 1, -1]).forEach((v, i) => assert.ok(Math.abs(v - p.getComponent(i)) < 1e-6));
  assert.equal(litBays(placed.map((x) => ({ ...x, built: { ...x.built, unlit: true } }))).length, 0);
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

test("alongside the Hail Mary, lit, Blip-A still has no lamp and no window of her own", () => {
  for (const pair of [".docked-pair", ".side-by-side"]) {
    const r = build(pair), { placed } = placeBuild(r, palette);
    const dark = new Set(placed.filter((q) => q.built.unlit).map((q) => q.key));
    assert.ok(dark.size > 0 && dark.size < placed.length);
    const lit = [...partLamps(placed), ...runningLights(placed, lightsSetting(r, placed)), ...hullWindows(placed)];
    assert.ok(lit.length > 10);
    assert.deepEqual(lit.filter((l) => dark.has(l.key)).map((l) => l.key), []);
  }
});
