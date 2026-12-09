// The place line (U24): the ladder of scales, the trail back down, recent places and deep links.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LOCAL_GALAXY_SCREEN, groundPlace, isLocalGalaxy, nextTrail, parsePlaceHash, placeHash, placeSteps, readRecent, rememberPlace, type Place } from "../src/place.ts";
import { mayScout } from "../src/scout.ts";

const names = { system: "Kestrel", world: "Tarn" };
const sys: Place = { scale: "system", system: "" };
const tarn: Place = { scale: "world", system: "", world: "u:kestrel/sys:1/body:3" };
const galaxy: Place = { scale: "galaxy", system: "" };

test("the line runs from the cosmic web down to the place in view", () => {
  const s = placeSteps(tarn, null, names);
  assert.deepEqual(s.map((x) => x.label), ["Cosmic web", "Galaxies nearby", "Whole galaxy", "Local galaxy", "Kestrel", "Tarn"]);
  assert.deepEqual(s.map((x) => x.current), [false, false, false, false, false, true]);
  assert.ok(s.every((x) => !x.below));
});

test("going up keeps the way back down on the line", () => {
  const trail = nextTrail(nextTrail(null, tarn), galaxy);
  assert.deepEqual(trail, tarn);
  const s = placeSteps(galaxy, trail, names);
  assert.deepEqual(s.map((x) => x.label), ["Cosmic web", "Galaxies nearby", "Whole galaxy", "Local galaxy", "Kestrel", "Tarn"]);
  assert.deepEqual(s.filter((x) => x.below).map((x) => x.label), ["Local galaxy", "Kestrel", "Tarn"]);
  assert.equal(s.find((x) => x.current)!.label, "Whole galaxy");
  assert.deepEqual(s.at(-1)!.place, { scale: "world", system: "", world: tarn.world });
});

test("going down, or to another system, starts a new trail", () => {
  assert.deepEqual(nextTrail(tarn, sys), tarn);
  const moon: Place = { scale: "world", system: "", world: "u:kestrel/sys:1/body:3/body:0" };
  assert.deepEqual(nextTrail(tarn, moon), moon);
  const other: Place = { scale: "galaxy", system: "u:kestrel/sys:@seed" };
  assert.deepEqual(nextTrail(tarn, other), other);
  assert.deepEqual(placeSteps(other, tarn, { system: "Seed" }).map((x) => x.label), ["Cosmic web", "Galaxies nearby", "Whole galaxy", "Local galaxy"]);
});

test("the Local galaxy sits between the whole galaxy and the system, on the galaxy's Local galaxy screen", () => {
  const local: Place = { scale: "galaxy", system: "", screen: LOCAL_GALAXY_SCREEN };
  assert.ok(isLocalGalaxy(local) && !isLocalGalaxy(galaxy) && !isLocalGalaxy(sys));
  const s = placeSteps(local, tarn, names);
  assert.deepEqual(s.map((x) => [x.label, x.current, x.below]), [
    ["Cosmic web", false, false],
    ["Galaxies nearby", false, false],
    ["Whole galaxy", false, false],
    ["Local galaxy", true, false],
    ["Kestrel", false, true],
    ["Tarn", false, true],
  ]);
  assert.deepEqual(s[3]!.place, local);
  assert.equal(s[2]!.place.screen, undefined, "the whole galaxy opens on its own first instrument");
  assert.deepEqual(parsePlaceHash(placeHash(local)), local);
  // Above the galaxy nothing says which local galaxy: the step is not drawn.
  assert.ok(!placeSteps({ scale: "web", system: "" }, null, names).some((x) => x.local));
});

test("recent places: newest first, no repeats, at most six", () => {
  let r: Place[] = [];
  for (const p of [sys, tarn, galaxy, { ...sys, screen: "life" }]) r = rememberPlace(r, p);
  assert.deepEqual(r.map((p) => p.scale), ["system", "galaxy", "world"]);
  for (let i = 0; i < 9; i++) r = rememberPlace(r, { scale: "world", system: "", world: `w${i}` });
  assert.equal(r.length, 6);
  assert.deepEqual(readRecent(JSON.stringify([tarn, { scale: "nowhere", system: "" }, 7, { scale: "world", system: "" }])), [tarn]);
  assert.deepEqual(readRecent("not json"), []);
});

test("a place is a deep link and back", () => {
  assert.equal(placeHash(sys), "#chart");
  assert.equal(placeHash(galaxy), "#chart/galaxy");
  for (const p of [sys, tarn, galaxy, { scale: "web", system: "u:kestrel/sys:@seed", screen: "explore" } as Place, { ...tarn, screen: "cutaway" }]) assert.deepEqual(parsePlaceHash(placeHash(p)), p);
  assert.deepEqual(parsePlaceHash("#chart"), sys);
  assert.equal(parsePlaceHash("#elsewhere"), null);
  assert.equal(parsePlaceHash("#chart/nowhere"), null);
  assert.equal(parsePlaceHash("#chart/world"), null);
});

test("above a system, a place is one of that scale's own (a cell, a galaxy), named by its view", () => {
  const cell: Place = { scale: "cluster", system: "", id: "cell:0.0.0" };
  const halo: Place = { scale: "galaxy", system: "", id: "u:kestrel/cell:0.0.0/halo:3" };
  for (const p of [cell, halo, { ...halo, screen: "galaxy" }]) assert.deepEqual(parsePlaceHash(placeHash(p)), p);
  assert.equal(placeHash(cell), `#chart/cluster//${encodeURIComponent("cell:0.0.0")}`);
  const s = placeSteps(halo, null, { system: "Kestrel", above: { cluster: { id: "cell:0.0.0", name: "Cell 0 · 0 · 0" }, galaxy: { id: halo.id!, name: "Halo 3, cell 0.0.0" } } });
  assert.deepEqual(s.map((x) => x.label), ["Cosmic web", "Cell 0 · 0 · 0", "Halo 3, cell 0.0.0", "Local galaxy"]);
  assert.deepEqual(s[1]!.place, cell);
  assert.ok(!rememberPlace([cell], { ...cell, id: "cell:1.0.0" }).every((p) => p.id === "cell:0.0.0"));
  assert.equal(rememberPlace([cell], { ...cell, id: "cell:1.0.0" }).length, 2);
});

test("DN5: over a site without landing rides in the link as its height, and only a seat that may scout goes", () => {
  const p = groundPlace("sol", "sol/mars", 18.4, -133.5, { height_m: 2999.6, heading_deg: 40, pitch_deg: -20 });
  assert.equal(p.screen, "surface");
  const h = placeHash(p);
  assert.ok(h.endsWith("~surface?site=18.4,-133.5&over=3000"), h);
  assert.deepEqual(parsePlaceHash(h)?.site, { lat_deg: 18.4, lon_deg: -133.5, arrive: { height_m: 3000 } });
  // Standing on the ground (0) is an arrival too; no over= is today's choose-then-land.
  assert.deepEqual(parsePlaceHash(placeHash(groundPlace("sol", "sol/mars", 1, 2, { height_m: 0 })))?.site?.arrive, { height_m: 0 });
  assert.equal(parsePlaceHash("#chart/world/sol/sol%2Fmars~surface?site=1,2")?.site?.arrive, undefined);
  assert.equal(mayScout({ authority: "gm" }), true);
  assert.equal(mayScout({ authority: "player" }), false, "players land");
  assert.equal(mayScout({ authority: "player", roles: ["scout"] }), true, "unless their seat holds the role");
  assert.equal(mayScout(null), false);
});

test("a landing site rides in the link after its screen (Voyages' Land here)", () => {
  const p: Place = { scale: "world", system: "u/sys:sol", world: "u/sys:sol/planet:3", screen: "surface", site: { lat_deg: 10.5, lon_deg: 75.97 } };
  const h = placeHash(p);
  assert.equal(h, "#chart/world/u%2Fsys%3Asol/u%2Fsys%3Asol%2Fplanet%3A3~surface?site=10.5,75.97");
  assert.deepEqual(parsePlaceHash(h), p);
  assert.deepEqual(parsePlaceHash("#chart/world/s/w~surface?site=-12.25,200")?.site, { lat_deg: -12.25, lon_deg: -160 });
  assert.equal(parsePlaceHash("#chart/world/s/w~surface?site=95,0")?.site, undefined, "no such latitude");
  assert.equal(parsePlaceHash("#chart/world/s/w~surface")?.screen, "surface");
  assert.equal(placeHash({ scale: "world", system: "s", world: "w", site: { lat_deg: 1, lon_deg: 2 } }), "#chart/world/s/w", "a site needs its screen");
});

test("a whole landing rides in the link: its hour and its lander too (LR5, a bookmark or a Playbook preset)", () => {
  const p: Place = { scale: "world", system: "s", world: "w", screen: "surface", site: { lat_deg: 20.43, lon_deg: -108.71, time: "midday", lander: "party" } };
  const h = placeHash(p);
  assert.equal(h, "#chart/world/s/w~surface?site=20.43,-108.71&time=midday&lander=party");
  assert.deepEqual(parsePlaceHash(h), p);
  assert.deepEqual(parsePlaceHash("#chart/world/s/w~surface?site=1,2&lander=capsule")?.site, { lat_deg: 1, lon_deg: 2, lander: "capsule" });
  assert.deepEqual(parsePlaceHash("#chart/world/s/w~surface?site=1,2&time=teatime&lander=%3Cx%3E")?.site, { lat_deg: 1, lon_deg: 2 }, "an unknown hour or a strange lander is dropped");
});
