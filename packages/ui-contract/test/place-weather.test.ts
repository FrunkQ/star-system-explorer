// WX0: the Weather section's words, from the kernel's own answers (the area golden), and the press on a globe.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bareGroundK, groundUnder, latLonOf, latLonWords, outsideFigures, placeOnGlobe, placeWeatherForPlayers, placeWeatherOf, readPlaceWeather, stormAt, stormCard, viewToWorld, waitWords, weatherWords, type PlaceWeather, type StormMark } from "../src/index.ts";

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

test("cloud is the area's share, and what stands over the place itself where the sky is drawn", () => {
  const cloudy = { ...at(0), now: { ...at(0).now, clouds: [{ kind: "stratocumulus", of: "water", cover: 0.55, base_m: 470, top_m: 2000, optical_depth: 9 }] } } as PlaceWeather;
  const over = (p: PlaceWeather, x: number | null) => weatherWords(p, null, x).now.find((l) => l.id === "overhead")?.says;
  assert.match(line(cloudy, "cloud-0")!, /^Stratocumulus over 55\s?% of the area, from /);
  assert.equal(over(cloudy, null), undefined, "a globe's press has no sky drawn");
  assert.deepEqual([over(cloudy, 0), over(cloudy, 1)], ["open sky", "covered"]);
  assert.match(over(cloudy, 0.42)!, /^about 40\s?% cloud$/);
  const clear = { ...cloudy, now: { ...cloudy.now, clouds: [] } } as PlaceWeather;
  assert.equal(over(clear, 0), undefined, "clear sky is said once");
});

test("a tide is what comes and goes: a planet's bulge that stands still on its moon is none", () => {
  const sea = (by: object[]) => ({ ...at(0), sea: { liquid: "methane", wave_m: 0.5, period_s: 6, tides: { by } } }) as PlaceWeather;
  const still = { raiser: "host", range_m: 150, period_h: null };
  assert.equal(line(sea([still]), "tide"), undefined);
  assert.match(line(sea([still, { raiser: "moon 1", range_m: 2, period_h: 12 }]), "tide")!, /^2(\.0)?\s?m between/);
});

test("the world's own liquids and its own day", () => {
  const mm = (i: number) => at(i).now.falling_mm_day!.toFixed(1);
  assert.equal(line(at(0), "falling"), `Rain, ${mm(0)} mm a day`);
  const methane = { ...at(0), now: { ...at(0).now, falling_of: "methane" } };
  assert.match(line(methane, "falling")!, /^Methane rain/);
  // FE3f: a day's trace of snow, whose word from the kernel is "none", and Titan's dry day are not named; 3 mm of snow is.
  assert.equal(line(at(2), "falling"), `Snow, ${mm(2)} mm a day`);
  const trace = { ...at(2), now: { ...at(2).now, falling: "none", falling_mm_day: 0.09 } };
  for (const p of [trace, at(4)]) assert.equal(line(p, "falling"), undefined);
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

/** The Moon at 5 N, 25 E as the kernel answers (star_weather_tests.rs holds its numbers), with two storms on their way. */
const moon: PlaceWeather = {
  lat_deg: 5,
  lon_deg: 24.7,
  outside: at(3).outside,
  now: { ...at(0).now, temperature_k: 288, pressure_bar: 0, falling: "none" },
  solar_day_days: 29.53,
  coming: [],
  ahead_days: 10,
  year: at(0).year,
  airless: {
    ground_k: Array.from({ length: 48 }, (_, i) => (i === 24 ? 378 : i < 12 || i > 36 ? 116 : 300)),
    sun_w_m2: Array.from({ length: 48 }, (_, i) => (i > 12 && i < 36 ? 1350 : 0)),
    hottest_through_year_k: [376, 384],
    dose_sv_s: 1.013e-8,
    wind: { speed_m_s: 440_000, density_kg_m3: 1e-20 },
    dust: { kg_m2_s: 6.15e-16, speed_m_s: 18_600 },
    craters: { from_m: 10, per_km2_s: 2.7e-14 },
    storms: [
      { in_days: 2.5, speed_m_s: 9e5, warning_s: 160_000, flare_j: 3e25 },
      { in_days: 40, speed_m_s: 6e5, warning_s: 250_000, flare_j: 2e24 },
    ],
  },
};

test("a world with no air has star weather: its ground's own heat and the star's storms, never rain, storms or seasons", () => {
  const noon = weatherWords(moon, 12);
  assert.equal(noon.title, "Star weather");
  const says = (id: string, w = noon) => w.now.find((l) => l.id === id)?.says;
  assert.match(says("ground")!, /^105 °C at this hour$/);
  assert.match(says("ground", weatherWords(moon, 0))!, /^[−-]157 °C/);
  assert.match(says("ground-day")!, /[−-]157 °C at its coldest, 105 °C at its hottest/);
  assert.equal(says("sunlight", weatherWords(moon, 0)), "none now");
  assert.equal(says("pressure"), "none");
  assert.match(says("dose")!, /^0\.88 mSv a day/);
  assert.match(says("star-wind")!, /straight onto the ground$/);
  assert.match(says("impacts")!, /about every 37 yr/);
  for (const id of ["temperature", "falling", "clouds", "wind"]) assert.equal(says(id), undefined, `${id} needs air`);
  assert.deepEqual(noon.year!.map((y) => y.label), ["Hottest hour"]);
  // One storm inside the ten days, with its warning; the later one is only dated once nothing is nearer.
  assert.equal(noon.coming!.length, 1);
  assert.match(noon.coming![0]!.says, /^arrives in 2\.5 d, at 900 km\/s\. Radiation warning: nothing shields this ground/);
  const quiet = weatherWords({ ...moon, airless: { ...moon.airless!, storms: moon.airless!.storms!.slice(1) } }, 12);
  assert.deepEqual(quiet.coming, []);
  assert.equal(quiet.calm, "No storm from the star in the next 10 d; the next arrives in 1.5 local days.");
  // A star that was not read is not a quiet star.
  assert.equal(weatherWords({ ...moon, airless: { ...moon.airless!, storms: undefined } }).coming, null);
  // No hour in view: the day's range, not one hour passed off as now.
  assert.equal(says("ground", weatherWords(moon)), undefined);
  assert.ok(says("ground-day", weatherWords(moon)));
});

test("on bare ground the hour decides whether a suit will do, and with no hour in view the hardest one does", () => {
  const suit = { ...at(3).outside!, why: [] };
  const none = { ...at(5).outside!, steps: suit.steps };
  const hot: PlaceWeather = { ...moon, outside: { ...none, by_hour: [suit, none], hour: moon.airless!.ground_k.map((t) => (t > 350 ? 1 : 0)) } };
  assert.equal(weatherWords(hot, 0).outside!.level, "suit");
  assert.equal(weatherWords(hot, 12).outside!.level, "deadly");
  assert.match(weatherWords(hot, 12).outside!.more!, /Judged at this hour/);
  assert.equal(weatherWords(hot).outside!.level, "deadly");
  assert.match(weatherWords(hot).outside!.more!, /hardest hour of the day/);
  assert.doesNotMatch(weatherWords(moon, 12).outside!.more!, /Judged/);
  assert.equal(bareGroundK(moon, 12), 378);
  assert.ok(bareGroundK(moon)! > 116 && bareGroundK(moon)! < 300);
  assert.equal(bareGroundK(at(0)), null);
});

test("a world in a planet's radiation belts, and one its field covers, say whose", () => {
  const { dose_sv_s: _d, ...rest } = moon.airless!;
  const w = weatherWords({ ...moon, airless: { ...rest, belts_of: "Jupiter", wind: { ...rest.wind!, kept_off_by: "Jupiter" } } }, 12);
  assert.equal(w.now.find((l) => l.id === "dose")!.says, "inside Jupiter's radiation belts");
  assert.match(w.now.find((l) => l.id === "star-wind")!.says, /held off by Jupiter's magnetic field$/);
  assert.match(w.coming![0]!.says, /Jupiter's magnetic field takes the brunt/);
});

test("players on a world with no air get what it is like there, not what is on its way", () => {
  const w = weatherWords(placeWeatherOf(JSON.parse(JSON.stringify(placeWeatherForPlayers(moon, false))))!, 12);
  assert.equal(w.title, "Star weather");
  assert.ok(w.now.length > 4);
  assert.deepEqual([w.coming, w.year], [null, null]);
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
  // Ice is named: over a sea it stands on, the kernel must not read the air down at the floor (WX0c).
  assert.deepEqual(groundUnder([{ ...tile, elevation_dm: [-8_717_626], cover: [4] } as never], 0, 0), { height_m: -871_762.6, sea: false, ice: true });
  assert.equal(groundUnder([], 0, 0), null);
});

test("the ice over a press reaches the kernel", async () => {
  const asked: unknown[] = [];
  const reads = { weather: async (a: unknown) => (asked.push(a), { ok: false as const, message: "" }) };
  await readPlaceWeather(reads, { system: "s", body: "b", lat: 1, lon: 2, day: 3, ground: { height_m: -4000, sea: false, ice: true } });
  assert.deepEqual(asked, [{ want: "place", system: "s", body: "b", lat: 1, lon: 2, day: 3, height_m: -4000, sea: false, ice: true }]);
});

test("a pressed storm says its size, winds and way, and is where its track has it", () => {
  const s: StormMark = { id: "c", kind: "tropical-cyclone", lat_deg: 0, lon_deg: 0, track: [[10, 10, 178], [11, 12, -178]], size_km: 300, strength: 60, born: 10, ends: 14, why: "warm sea" };
  assert.deepEqual(stormAt(s, 10.5, false), { lat: 11, lon: -180 });
  const c = stormCard(s, 10, false, 1);
  assert.equal(c.name, "Tropical cyclone");
  assert.equal(c.says, "600 km across, winds to 60 m/s");
  assert.equal(c.track, "Heading north-east, over in 4 days.");
});

test("the box over the ground says the air at this place as its card does, and the world's own only as an average", () => {
  const world = { t_k: 288.2, pressure_bar: 1 };
  const warm = { ...at(0), now: { ...at(0).now, temperature_k: 294.7, pressure_bar: 0.978 } };
  assert.equal(outsideFigures(warm, world, 12), `${line(warm, "pressure")}, 22 °C`);
  assert.equal(line(warm, "temperature"), "22 °C");
  assert.match(outsideFigures(null, world, 12), /^1(\.0+)? bar, 15 °C on average over the world$/);
  assert.equal(outsideFigures(null, { t_k: 0, pressure_bar: 0 }), "no air");
  // Bare ground follows the hour, as the card's does.
  const bare = golden.map((g) => placeWeatherOf(g.data)!).find((p) => p.airless?.ground_k?.length);
  if (bare) assert.ok(weatherWords(bare, 12).now.find((l) => l.id === "ground")!.says.startsWith(outsideFigures(bare, world, 12).replace("no air, ground ", "")));
  const day = { ...warm, airless: { ground_k: [100, 390], sun_w_m2: [0, 1300] }, solar_day_days: 29.5 } as unknown as PlaceWeather;
  assert.equal(outsideFigures(day, world, 12), "no air, ground 117 °C");
  assert.equal(outsideFigures(day, world, 0), "no air, ground −173 °C");
});

test("where it seldom rains the card says where the next storm is; players are not told", () => {
  const titan: PlaceWeather = { ...at(0), solar_day_days: 15.9, ahead_days: 10, coming: [], storm_away: { lat_deg: -71, lon_deg: 161, in_days: 2, away_km: 1234 } };
  assert.match(weatherWords(titan).calm, /seldom rains.*comes in .*1,?2\d\d km away at 71° south, 161° east/);
  assert.match(weatherWords({ ...titan, storm_away: { ...titan.storm_away!, in_days: 0 } }).calm, /nearest storm is today/);
  assert.equal(placeWeatherForPlayers(titan, false).storm_away, undefined);
});
