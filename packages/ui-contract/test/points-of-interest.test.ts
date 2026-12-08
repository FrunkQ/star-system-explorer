// NAV1: one list of a world's points of interest from the kernel's own reads, never a made-up name for a real place.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickPois, poisFromCaves, poisFromGroundRead, poisFromLandmarks, poiWords, surfaceDistance, worldPois, type LabelledGroundRead } from "../src/points-of-interest.ts";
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
  const p = poisFromCaves([
    { passage: "lava-tube@1.2.3.0", kind: "skylight", lat_deg: 1, lon_deg: 1, width_m: 20 },
    { passage: "lava-tube@1.2.3.0", kind: "skylight", lat_deg: 1.01, lon_deg: 1, width_m: 20 },
  ]);
  assert.equal(p.length, 1);
  assert.equal(p[0]!.id, "cave@lava-tube@1.2.3.0");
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
