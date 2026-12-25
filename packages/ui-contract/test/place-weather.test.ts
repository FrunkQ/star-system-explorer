// WX0: the Weather section's words, from the kernel's own answers (the area golden), and the press on a globe.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { groundUnder, latLonOf, latLonWords, placeOnGlobe, placeWeatherForPlayers, placeWeatherOf, stormAt, stormCard, viewToWorld, waitWords, weatherWords, type PlaceWeather, type StormMark } from "../src/index.ts";

const golden = readFileSync(new URL("../../../tests/golden/areas/place-weather.jsonl", import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l) as { world: string; data: unknown });
const at = (i: number): PlaceWeather => placeWeatherOf(golden[i]!.data)!;
const line = (p: PlaceWeather, id: string) => weatherWords(p).now.concat(weatherWords(p).sea).find((l) => l.id === id)?.says;

test("every world of the golden reads as words, with no raw number or missing value", () => {
  for (const g of golden) {
    const w = weatherWords(placeWeatherOf(g.data)!);
    const all = JSON.stringify(w);
    assert.ok(!/NaN|undefined|Infinity|null m/.test(all), `${g.world}: ${all}`);
    assert.ok(w.outside, `${g.world} says whether it is safe outside`);
  }
});

test("outside: Earth, Everest, Mars, Titan, Venus and Jupiter, each with its reason", () => {
  const o = (i: number) => weatherWords(at(i)).outside!;
  assert.deepEqual([o(0).level, o(0).why], ["safe", ""]);
  assert.deepEqual([o(2).says, o(2).why], ["Safe with breathing apparatus", "too little oxygen"]);
  assert.deepEqual([o(3).says, o(3).why], ["Safe in a suit", "too little air and too cold"]);
  assert.equal(o(4).why, "too cold");
  assert.deepEqual([o(5).level, o(5).why], ["deadly", "too much pressure and too hot"]);
  assert.deepEqual([o(6).level, o(6).why], ["deadly", "nothing to stand on"]);
  // What nothing on record says is named, never passed over.
  assert.match(o(0).more!, /Not counted: surface radiation dose, wind/);
});

test("the world's own liquids and its own day", () => {
  assert.match(line(at(0), "falling")!, /^Rain, 9\.\d mm a day$/);
  const methane = { ...at(0), now: { ...at(0).now, falling_of: "methane" } };
  assert.match(line(methane, "falling")!, /^Methane rain/);
  assert.equal(waitWords(3, 1), "3 days");
  assert.equal(waitWords(3, 0.41), "7.5 local days");
  // A day longer than the wait, or none at all, is no clock: plain hours.
  assert.equal(waitWords(0.25, 16), "6.0 h");
  assert.equal(waitWords(0.25, undefined), "6.0 h");
});

test("the year's quarters are the hemisphere's own seasons, and now is marked once", () => {
  const north = weatherWords(at(0)).year!;
  const south = weatherWords(at(3)).year!;
  assert.deepEqual(north.map((y) => y.label), ["Spring", "Summer", "Autumn", "Winter"]);
  assert.deepEqual(south.map((y) => y.label), ["Autumn", "Winter", "Spring", "Summer"]);
  assert.equal(north.filter((y) => y.now).length, 1);
  // Titan's deep air holds one temperature.
  assert.equal(weatherWords(at(4)).year![0]!.label, "All year");
});

test("players get what it is like there and outside; the rest only when shown", () => {
  const p = placeWeatherForPlayers(at(0), false);
  const w = weatherWords(placeWeatherOf(JSON.parse(JSON.stringify(p)))!);
  assert.ok(w.now.length && w.outside);
  assert.equal(w.coming, null);
  assert.equal(w.year, null);
  assert.ok(weatherWords(placeWeatherForPlayers(at(0), true)).coming!.length > 0);
});

test("a press on the globe and the mark it leaves are one place, seen from anywhere", () => {
  for (const [lon, lat] of [[0, 20], [137, -65], [350, 90]] as const)
    for (const [x, y] of [[0, 0], [0.5, -0.3], [-0.7, 0.6]] as const) {
      const p = latLonOf(viewToWorld(x, y, lon, lat)!);
      const back = placeOnGlobe(p.lat, p.lon, lon, lat)!;
      assert.ok(Math.abs(back.x - x) < 1e-9 && Math.abs(back.y - y) < 1e-9, `${lon},${lat} ${x},${y}`);
    }
  assert.equal(placeOnGlobe(0, 180, 0, 0), null);
  assert.equal(viewToWorld(0.9, 0.9, 0, 0), null);
  assert.equal(latLonWords(-12.34, 190), "12.3° S, 170.0° W");
});

test("the ground under a press comes from the world's own tiles", () => {
  const tile = { key: { face: 0, level: 0, x: 0, y: 0 }, samples: 1, elevation_dm: [12_340], cover: [0] };
  assert.deepEqual(groundUnder([tile as never], 0, 0), { height_m: 1234, sea: false });
  assert.deepEqual(groundUnder([{ ...tile, elevation_dm: [-40_000], cover: [1] } as never], 0, 0), { height_m: -4000, sea: true });
  assert.equal(groundUnder([], 0, 0), null);
});

test("a pressed storm says its size, winds and way, and is where its track has it", () => {
  const s: StormMark = { id: "c", kind: "tropical-cyclone", lat_deg: 0, lon_deg: 0, track: [[10, 10, 178], [11, 12, -178]], size_km: 300, strength: 60, born: 10, ends: 14, why: "warm sea" };
  assert.deepEqual(stormAt(s, 10.5, false), { lat: 11, lon: -180 });
  const c = stormCard(s, 10, false, 1);
  assert.equal(c.name, "Tropical cyclone");
  assert.equal(c.says, "600 km across, winds to 60 m/s");
  assert.equal(c.track, "Heading north-east, over in 4 days.");
});
