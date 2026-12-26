// NAV1: one list of a world's points of interest from the kernel's own reads, never a made-up name for a real place.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickPois, placeKey, poisFromCaves, poisFromGroundRead, poisFromLandmarks, poisFromPlaces, poisFromRecord, poiWords, surfaceDistance, worldPois, WorldPois, type LabelledGroundRead } from "../src/points-of-interest.ts";
import type { Landmark } from "../src/landing.ts";

const scan: LabelledGroundRead = {
  landforms: {
    stamped: [
      { lat_deg: 1, lon_deg: 2, size_m: 1200, label: { id: "crater@0.9.1.2", address: "b/feature:crater@0.9.1.2", kind: "crater", name: "Velo Crater", notable: true } },
      { lat_deg: 1.1, lon_deg: 2.1, size_m: 500, label: { id: "cone@0.9.1.3", kind: "cone", name: "Ash Mount", notable: false } },
      { lat_deg: 1.2, lon_deg: 2.2, size_m: 700 },
    ],
  },
  rivers: [{ vertices: [{ lat_deg: 0, lon_deg: 0, channel_width_m: 30 }, { lat_deg: 0.5, lon_deg: 0.5, channel_width_m: 60 }, { lat_deg: 1, lon_deg: 1, channel_width_m: 40 }], label: { id: "river@3.77", kind: "river", name: "Sela River", notable: true } }],
  features: [{ id: "iau@1234", kind: "plains", name: "Utopia Planitia", lat_deg: 46, lon_deg: 117, extent_km: 3300, notable: true }],
};

test("a region scan's labelled stamps, rivers and register features become points; unlabelled stamps do not", () => {
  const p = poisFromGroundRead(scan);
  assert.deepEqual(p.map((x) => x.id), ["crater@0.9.1.2", "cone@0.9.1.3", "river@3.77", "iau@1234"]);
  const river = p.find((x) => x.kind === "river")!;
  assert.equal(river.lat_deg, 0.5, "a river is placed at the middle of its run in the window");
  assert.equal(river.size_m, 60, "a river's size is its widest channel");
  assert.equal(p[0]!.address, "b/feature:crater@0.9.1.2");
});

test("on a world with measured ground the kernel's made-up names are not shown, IAU names are", () => {
  const p = poisFromGroundRead(scan, true);
  assert.equal(p.find((x) => x.id === "crater@0.9.1.2")!.name, null);
  assert.equal(p.find((x) => x.id === "iau@1234")!.name, "Utopia Planitia");
  assert.equal(poiWords(p[0]!), "Crater, 1.2 km");
  // A made-up world keeps its generated names.
  assert.equal(poisFromGroundRead(scan, false)[0]!.name, "Velo Crater");
});

test("landmarks: a typed name or a GM's own name always shows, a made-up one on a measured world does not", () => {
  const base: Landmark = { id: "crater-3", address: "b/feature:crater-3", kind: "crater", lat_deg: 0, lon_deg: 0, extent_km: 40, cause: "impact", original_name: "Tosk", remarkable: [] };
  const [made, typed, gm] = poisFromLandmarks([base, { ...base, id: "crater-4", name: "Hope" }, { ...base, id: "site-1", authored: true }], true);
  assert.equal(made!.name, null);
  assert.equal(typed!.name, "Hope");
  assert.equal(gm!.name, "Tosk");
});

test("caves: one point per passage", () => {
  const p = poisFromCaves("b", [
    { passage: "lava-tube@1.2.3.0", kind: "skylight", lat_deg: 1, lon_deg: 1, width_m: 20 },
    { passage: "lava-tube@1.2.3.0", kind: "skylight", lat_deg: 1.01, lon_deg: 1, width_m: 20 },
  ]);
  assert.equal(p.length, 1);
  assert.equal(p[0]!.id, "lava-tube@1.2.3.0");
  assert.equal(p[0]!.address, "b/feature:lava-tube@1.2.3.0", "the passage's own address, so a kept cave is the same point");
});

test("the book keeps each point once, knows what it has scanned, and finds points near a place", () => {
  const b = worldPois("test|world", 3389.5e3);
  b.add(poisFromGroundRead(scan), { lat_deg: 1, lon_deg: 2, radius_m: 60000 });
  b.add(poisFromGroundRead(scan));
  assert.equal(b.all.length, 4);
  assert.equal(b.all[0]!.notable, true, "notable first");
  assert.ok(b.covered(1.1, 2.1, 30000));
  assert.ok(!b.covered(10, 2));
  const near = b.near(1, 2, 30000);
  assert.equal(near[0]!.id, "crater@0.9.1.2");
  assert.ok(near.every((x, i) => i === 0 || x.distance_m >= near[i - 1]!.distance_m));
  assert.equal(worldPois("test|world", 3389.5e3), b, "one book a world for the page's life");
});

test("the ladder's pick: notable first, one of each kind", () => {
  const picks = pickPois(poisFromGroundRead(scan), 3);
  assert.deepEqual(picks.map((p) => p.kind), ["plains", "crater", "river"]);
});

test("distance on the sphere", () => {
  const d = surfaceDistance(0, 0, 0, 1, 6371e3);
  assert.ok(Math.abs(d - 111195) < 5);
});

test("NAV5: a world's hand-made places come from its system read's facts, named by the one rename", () => {
  const b = "u:t/sys:0/body:3";
  const facts = {
    [b]: { "body.radius": 6.371e6 },
    [`${b}/feature:@port-ashby`]: { "thing.level": "place", "feature.kind": "city", "name.common": "Port Ashby", "place.lat": 12.5, "place.lon": -40 },
    [`${b}/feature:@unnamed`]: { "thing.level": "place", "place.lat": 1, "place.lon": 2 },
    [`${b}/feature:crater@0.9.1.2`]: { "thing.level": "crater", "place.lat": 1, "place.lon": 2 },
    [`${b}/feature:@x/rock:1`]: { "thing.level": "place", "place.lat": 1, "place.lon": 2 },
    ["u:t/sys:0/body:4/feature:@elsewhere"]: { "thing.level": "place", "place.lat": 1, "place.lon": 2 },
  };
  const ps = poisFromPlaces(facts, b);
  assert.deepEqual(ps.map((p) => [p.id, p.name, p.kind, p.from]), [["@port-ashby", "Port Ashby", "city", "place"], ["@unnamed", null, "site", "place"]]);
  assert.equal(poiWords(ps[1]!), "Site");
  // Places lead the list, and a later read replaces them (a rename shows at once).
  const book = new WorldPois(6.371e6);
  book.add([{ id: "crater@1", kind: "crater", name: null, lat_deg: 0, lon_deg: 0, size_m: 9e4, notable: true, from: "register" }]);
  book.setRecord(ps);
  assert.equal(book.all[0]!.from, "place");
  book.setRecord([{ ...ps[0]!, name: "New Ashby" }]);
  assert.deepEqual(book.all.map((p) => p.name ?? p.id), ["New Ashby", "crater@1"]);
});

test("R3: features on record come back with the places, over the drawn point of the same id, and leave with it", () => {
  const b = "u:t/sys:0/body:3";
  const facts = {
    [`${b}/feature:@port-ashby`]: { "thing.level": "place", "feature.kind": "city", "place.lat": 0, "place.lon": 0 },
    [`${b}/feature:crater@12`]: { "thing.level": "crater", "feature.kind": "crater", "feature.name": "Velo Crater", "place.lat": Math.PI / 6, "place.lon": -Math.PI / 2, "place.size": 4200 },
    [`${b}/feature:rock@0.24.5.6`]: { "thing.level": "rock", "feature.name": "Tosk Rock", "name.common": "Big Joe", "place.lat": 0, "place.lon": 0, "place.size": 0.4 },
    [`${b}/feature:lava-tube@1.2.3.0`]: { "thing.level": "cave", "place.lat": 0, "place.lon": 0, "place.size": 90 },
    // A name typed on a feature nobody kept is no thing on the record.
    [`${b}/feature:crater@13`]: { "name.common": "Hope" },
  };
  const ps = poisFromRecord(facts, b);
  assert.deepEqual(ps.map((p) => [p.id, p.kind, p.name, p.from]), [
    ["@port-ashby", "city", null, "place"],
    ["crater@12", "crater", "Velo Crater", "landform"],
    ["rock@0.24.5.6", "rock", "Big Joe", "landform"],
    ["lava-tube@1.2.3.0", "lava-tube", null, "cave"],
  ]);
  assert.ok(Math.abs(ps[1]!.lat_deg - 30) < 1e-9 && Math.abs(ps[1]!.lon_deg + 90) < 1e-9 && ps[1]!.size_m === 4200);
  assert.deepEqual(poisFromPlaces(facts, b).map((p) => p.id), ["@port-ashby"], "only what was made by hand is a place");
  const book = new WorldPois(6.371e6);
  book.setRecord(ps);
  book.add([{ id: "crater@12", kind: "crater", name: "Drawn", lat_deg: 1, lon_deg: 1, size_m: 1, notable: true, from: "landform" }]);
  assert.equal(book.all.find((p) => p.id === "crater@12")!.name, "Velo Crater", "the record wins, whichever came first");
  assert.equal(book.all.length, 4);
  book.setRecord([]);
  assert.deepEqual(book.all.map((p) => p.name), ["Drawn"], "undone, the drawn point is back");
});

test("NAV5: a place's key keeps the kernel's authored-key rules and never repeats one on the world", () => {
  assert.equal(placeKey("Port Ashby", new Set()), "port-ashby");
  assert.equal(placeKey("Port Ashby", new Set(["port-ashby", "port-ashby-2"])), "port-ashby-3");
  assert.equal(placeKey("  ¡Ñandú Station!  ", new Set()), "nandu-station");
  assert.equal(placeKey("???", new Set()), "place");
  const long = placeKey("a".repeat(60), new Set(["a".repeat(44)]));
  assert.ok(/^[a-z0-9-]{1,48}$/.test(long), long);
});
