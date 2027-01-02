// Air in True at system scale: a giant's face is its cloud decks (bands from the cells, colours from the sheet), and a
// rocky world's clouds and haze lie over its ground.
import { test } from "node:test";
import assert from "node:assert/strict";
import { albedoOfColour, CHANNEL_NM, CLOUD_ROW_NAMES, deepAirOf, deepReflectance, flowFace, forgetCloudRows, nameKey, readCloudRows, sheetColours, trueGiant, withAir, type SheetSubstance } from "../src/true-air.ts";
import { readFileSync } from "node:fs";
import type { TrueTexture } from "../src/true-look.ts";
import { coverThreshold } from "../src/cloud-cover.ts";
import type { WeatherCell, WeatherTile } from "../src/weather.ts";

const layer = (condensate: string, cover: number, tau: number) => ({ cloud_cover: cover, cloud_type: "deck", condensate, optical_depth: tau, wind_m_s: [0, 0] as [number, number], turbulence: 0 });
const cell = (lat: number, lon: number, layers: ReturnType<typeof layer>[], aerosols: WeatherCell["aerosols"] = []): WeatherCell => ({ lat_deg: lat, lon_deg: lon, layers, precip_kind: "none", precip_mm_day: 0, temp_offset_k: 0, lightning_km2_yr: 0, aerosols });

/** A grid of cells every 10°, from a rule per latitude. */
function tiles(rule: (lat: number) => WeatherCell["layers"], aerosols?: (lat: number) => WeatherCell["aerosols"]): WeatherTile[] {
  const cells: WeatherCell[] = [];
  for (let lat = -85; lat <= 85; lat += 10) for (let lon = -175; lon <= 175; lon += 10) cells.push(cell(lat, lon, rule(lat), aerosols?.(lat) ?? []));
  return [{ key: { face: 0, level: 0, x: 0, y: 0 }, n: 0, cells }];
}

const SHEET: SheetSubstance[] = [
  { id: "nh3", names: { physics: "ammonia", plain: "ammonia" }, optical: { condensed_colour_rgb: { v: [0.98, 0.96, 0.9] } } },
  { id: "h2s", names: { plain: "hydrogen sulfide" } },
];

test("condensate names match the sheet's names, whatever the phase word or spelling", () => {
  assert.equal(nameKey("Ammonia ice"), "ammonia");
  assert.equal(nameKey("hydrogen sulphide ice"), "hydrogen sulfide");
  const c = sheetColours(SHEET);
  assert.deepEqual(c("ammonia ice"), [0.98, 0.96, 0.9]);
  // On the sheet but with no colour: none, not invented.
  assert.equal(c("hydrogen sulphide ice"), null);
  assert.equal(c("unobtainium"), null);
});

/** The climate thread's red chromophore (W10a, Sromovsky et al. 2017): thin over zones, thicker over belts. */
const chromophore = (tau: number): WeatherCell["aerosols"] => [{ kind: "chromophore", optical_depth: tau, colour: [0.55, 0.27, 0.13] }];

test("a giant's zones are brighter than its belts, its belts redder by their chromophore, and its bands follow latitude", () => {
  // Zones between ±20° and poleward of 40°, a belt between: as the weather op's cells give them.
  const zone = (lat: number) => Math.abs(lat) < 20 || Math.abs(lat) > 40;
  const look = trueGiant(
    tiles(
      (lat) => [layer("water", 0.6, 10), layer("ammonium hydrosulphide", 0.8, 4), zone(lat) ? layer("ammonia ice", 0.95, 6) : layer("ammonia ice", 0.55, 1.5)],
      (lat) => chromophore(zone(lat) ? 0.06 : 0.6),
    ),
    sheetColours(SHEET),
    64,
    32,
  )!;
  const { width, data } = look.tex;
  // Row j's latitude is 90 - 180(j + ½)/32, north at the last row.
  const lum = (j: number) => {
    let s = 0;
    for (let i = 0; i < width; i++) s += data[(j * width + i) * 4 + 1]!;
    return s / width;
  };
  const rowAt = (lat: number) => Math.round(((lat + 90) / 180) * 32 - 0.5);
  assert.ok(lum(rowAt(0)) > lum(rowAt(30)) + 5, `zone ${lum(rowAt(0))} belt ${lum(rowAt(30))}`);
  assert.ok(Math.abs(lum(rowAt(30)) - lum(rowAt(-30))) < 2, "the bands mirror about the equator");
  // Ammonia's sheet colour is warm: red at least blue on the zone; the belt's chromophore takes its blue out.
  const o = (rowAt(0) * width + 10) * 4;
  assert.ok(data[o]! >= data[o + 2]!);
  const b = (rowAt(30) * width + 10) * 4;
  assert.ok(data[b]! > data[b + 2]! + 40, `belt brown: ${data[b]} ${data[b + 1]} ${data[b + 2]}`);
  // NH4SH has no colour on the sheet: said, and drawn white.
  assert.ok(look.said.some((s) => s.includes("ammonium hydrosulphide")), look.said.join(" "));
});

test("a haze is laid over the ground in its own colour, and clear air leaves the ground as it was", () => {
  const ground = { width: 16, height: 8, data: new Uint8Array(16 * 8 * 4).fill(100), mean: [100, 100, 100] as [number, number, number] };
  const clear = withAir(ground, tiles(() => [layer("water", 0, 0)]), sheetColours(SHEET));
  assert.equal(clear.tex.data[0], 100);
  // The date its weather is for goes with it, so a view at another date knows to read it again.
  assert.equal(withAir(ground, tiles(() => [layer("water", 0.5, 8)]), sheetColours(SHEET), null, "", 853_315_269).sky_at_s, 853_315_269);
  const hazy = withAir(ground, tiles(() => [layer("water", 0, 0)], () => [{ kind: "organic haze", optical_depth: 5, colour: [0.85, 0.55, 0.25] }]), sheetColours(SHEET));
  const [r, g, b] = [hazy.tex.data[0]!, hazy.tex.data[1]!, hazy.tex.data[2]!];
  assert.ok(r > g && g > b, `orange haze: ${r} ${g} ${b}`);
  assert.equal(hazy.said.length, 0);
});

test("a giant's deep air below thin decks sends light back, not black; an absorbing haze takes its colour's complement out", () => {
  const thin = trueGiant(tiles(() => [layer("ammonia ice", 0.3, 0.5)]), sheetColours(SHEET), 16, 8)!;
  assert.ok(thin.tex.data[1]! > 200, `deep air bright: ${thin.tex.data[1]}`);
  assert.ok(thin.said.some((s) => s.includes("gases are not known")), thin.said.join(" "));
  // Over a grey ground, a thick orange haze leaves less blue than a white one of the same depth.
  const ground = { width: 16, height: 8, data: new Uint8Array(16 * 8 * 4).fill(150), mean: [150, 150, 150] as [number, number, number] };
  const hz = (colour: [number, number, number]) => withAir(ground, tiles(() => [layer("water", 0, 0)], () => [{ kind: "haze", optical_depth: 2, colour }]), sheetColours(SHEET)).tex.data;
  const white = hz([1, 1, 1]);
  const orange = hz([0.85, 0.55, 0.25]);
  assert.ok(orange[2]! < white[2]! - 60, `blue taken out: ${orange[2]} vs ${white[2]}`);
});

test("a giant's deep air (TA4): Rayleigh scattering with methane eating the red is cyan; a thick layer's colour reads back as its albedo", () => {
  // Hydrogen-like Rayleigh cross-sections (falling as the fourth power of wavelength) and a methane-like absorption
  // that is strong in the red channel and weak elsewhere: the deep air comes out blue-green, brightest in the blue.
  const nm = CHANNEL_NM.flat();
  const ray = nm.map((l) => 1e-31 * (550 / l) ** 4);
  const ch4 = nm.map((l) => (l >= 600 ? 3e-31 : 1e-34));
  const deep = deepAirOf(ray, ch4);
  assert.ok(deep[2] > deep[1] && deep[1] > deep[0] && deep[0] < 0.5, `cyan: ${deep}`);
  assert.deepEqual(deepAirOf(ray, []), [1, 1, 1], "no absorber: all the light comes back");
  const giant = trueGiant(tiles(() => [layer("ammonia ice", 0.3, 0.5)]), sheetColours(SHEET), 16, 8, null, deep)!;
  assert.ok(giant.tex.data[2]! > giant.tex.data[0]! + 30, `blue over red: ${[...giant.tex.data.slice(0, 3)]}`);
  assert.ok(giant.said.some((s) => s.includes("methane")), giant.said.join(" "));
  // A colour is how a thick layer looks: its albedo's deep reflectance gives the colour back.
  for (const c of [0.13, 0.27, 0.55, 0.95]) assert.ok(Math.abs(deepReflectance(albedoOfColour(c)) - c) < 1e-9, `${c}`);
});

test("a world with no weather cells keeps its ground; a giant with none has no face", () => {
  const ground = { width: 4, height: 2, data: new Uint8Array(32).fill(7), mean: [7, 7, 7] as [number, number, number] };
  assert.equal(withAir(ground, [], sheetColours([])).tex, ground);
  assert.equal(trueGiant([], sheetColours([])), null);
});

// ------------------------------------------------------------------ carried by the winds (VP-A1)

const JUP_A = 7.0e7;
/** Cells with a deck everywhere, a wind rule per place, and a dark spot (a thin deck) where `spot` says. */
function windy(u: (lat: number) => number, spot?: { lat: number; lon: number; r_deg: number; v: number }): WeatherTile[] {
  const cells: WeatherCell[] = [];
  for (let lat = -87.5; lat <= 87.5; lat += 5)
    for (let lon = -177.5; lon <= 177.5; lon += 5) {
      let we = u(lat);
      let wn = 0;
      const tau = 6;
      let dark = false;
      if (spot) {
        const dx = (lon - spot.lon) * Math.cos((lat * Math.PI) / 180);
        const dy = lat - spot.lat;
        const r = Math.hypot(dx, dy) / spot.r_deg;
        if (r < 2) {
          // Anticlockwise, solid in the core.
          const vt = spot.v * r * Math.exp(0.5 * (1 - r * r));
          const d = Math.hypot(dx, dy) || 1;
          we += -vt * (dy / d);
          wn += vt * (dx / d);
        }
        // A dark east half inside the spot (thick red chromophore over it), so turning shows.
        if (r < 1 && dx > 0) dark = true;
      }
      const l = { ...layer("ammonia ice", 0.95, tau), wind_m_s: [we, wn] as [number, number] };
      cells.push(cell(lat, lon, [l], dark ? chromophore(1.5) : []));
    }
  return [{ key: { face: 0, level: 0, x: 0, y: 0 }, n: 0, cells }];
}

test("each band slides east at its own jet's speed: a fast equator laps a still band", () => {
  // A stripe of dark cloud along one meridian, at every latitude; the equator's wind is 100 m/s, the rest still.
  const look = trueGiant(windy((lat) => (Math.abs(lat) < 10 ? 100 : 0)), sheetColours(SHEET), 72, 36)!;
  assert.ok(look.flow, "a giant whose cells carry wind has a flow");
  const f = look.flow!;
  const eq = Math.round(f.height / 2);
  assert.ok(f.rowEast[eq]! > 80 && Math.abs(f.rowEast[rowAtLat(f.height, 45)]!) < 5, `${f.rowEast[eq]} ${f.rowEast[rowAtLat(f.height, 45)]}`);
  // Mark a meridian: paint column 10 dark in the face, then let it run for one day.
  const face = { ...look.tex, data: Uint8Array.from(look.tex.data) };
  for (let j = 0; j < face.height; j++) face.data.set([0, 0, 0, 255], (j * face.width + 10) * 4);
  const day = 86400;
  const later = flowFace(face, f, { radius_m: JUP_A, dt_s: day });
  const darkest = (j: number) => {
    let best = 0;
    let lo = 999;
    for (let i = 0; i < face.width; i++) if (later.data[(j * face.width + i) * 4 + 1]! < lo) (lo = later.data[(j * face.width + i) * 4 + 1]!), (best = i);
    return best;
  };
  // 100 m/s for a day round a 70 000 km equator: 100 × 86400 / 7e7 rad, about 7.1°, about 1.4 columns of 5°.
  const moved = ((darkest(eq) - 10) * 360) / face.width;
  const expect = (f.rowEast[eq]! * day) / JUP_A / (Math.PI / 180) / Math.cos(((eq + 0.5) / f.height) * Math.PI - Math.PI / 2);
  assert.ok(Math.abs(moved - expect) <= 360 / face.width, `moved ${moved}°, expected ${expect}°`);
  assert.equal(darkest(rowAtLat(f.height, 45)), 10, "the still band stays");
  // No time, no change.
  assert.deepEqual(flowFace(face, f, { radius_m: JUP_A, dt_s: 0 }).data, face.data);
});

test("a storm moves as one piece and turns the way its winds go round it", () => {
  const spot = { lat: -20, lon: 0, r_deg: 10, v: 120 };
  const look = trueGiant(windy(() => 0, spot), sheetColours(SHEET), 144, 72)!;
  const f = look.flow!;
  const storm = { lat_deg: spot.lat, lon_deg: spot.lon, size_km: 2 * spot.r_deg * (Math.PI / 180) * JUP_A * Math.cos((spot.lat * Math.PI) / 180) / 1000 };
  // The winds go round at v / R at the storm's edge; the drawing turns in cycles of a quarter turn there, and half
  // way through a cycle only that cycle shows.
  const R = storm.size_km * 500;
  const half = (0.5 * (Math.PI / 2) * R) / spot.v;
  const grey = (t: TrueTexture, lat: number, lon: number) => {
    const i = Math.floor(((lon + 180) / 360) * t.width);
    const j = Math.floor(((lat + 90) / 180) * t.height);
    return t.data[(j * t.width + i) * 4 + 1]!;
  };
  const off = 5;
  const east0 = grey(look.tex, spot.lat, spot.lon + off);
  const north0 = grey(look.tex, spot.lat + off, spot.lon);
  assert.ok(east0 < north0 - 10, `dark east half at the start: ${east0} vs ${north0}`);
  // Anticlockwise: the dark east half has gone round toward the north-east.
  const later = flowFace(look.tex, f, { radius_m: JUP_A, dt_s: half, storms: [storm] });
  // At 120° round from east (west of north, bright at the start) it is now dark; at -60° (south of east, dark at
  // the start) it is now bright: the dark half went round anticlockwise, by about 65° this far out.
  const at = (t: TrueTexture, deg: number) => grey(t, spot.lat + off * Math.sin((deg * Math.PI) / 180), spot.lon + (off * Math.cos((deg * Math.PI) / 180)) / Math.cos((spot.lat * Math.PI) / 180));
  assert.ok(at(later, 120) < at(look.tex, 120) - 10, `went dark: ${at(look.tex, 120)} to ${at(later, 120)}`);
  assert.ok(at(later, -60) > at(look.tex, -60) + 10, `went bright: ${at(look.tex, -60)} to ${at(later, -60)}`);
  // Away from the storm nothing changes.
  assert.equal(grey(later, 40, 120), grey(look.tex, 40, 120));
  // In a 60 m/s wind a still storm, dark half and all, is carried east by u Δt / (a cos φ) and keeps its shape.
  const still = { ...spot, v: 0 };
  const carried = trueGiant(windy(() => 60, still), sheetColours(SHEET), 144, 72)!;
  // Four pixels' worth (10°), so the picture is compared pixel for pixel.
  const dlon = 10;
  const dt = (((dlon * Math.PI) / 180) * JUP_A * Math.cos((spot.lat * Math.PI) / 180)) / 60;
  const moved = flowFace(carried.tex, carried.flow!, { radius_m: JUP_A, dt_s: dt, storms: [storm] });
  for (const [dy, dx] of [[0, 5], [6, -4], [-6, 4]] as const)
    assert.ok(Math.abs(grey(moved, spot.lat + dy, spot.lon + dx + dlon) - grey(carried.tex, spot.lat + dy, spot.lon + dx)) <= 6, `carried ${dlon.toFixed(1)}° east at ${dy}, ${dx}: ${grey(moved, spot.lat + dy, spot.lon + dx + dlon)} vs ${grey(carried.tex, spot.lat + dy, spot.lon + dx)}`);
});

const rowAtLat = (h: number, lat: number) => Math.min(h - 1, Math.floor(((lat + 90) / 180) * h));

test("the one True door carries a giant's face by its winds, and the size comparison's watch is the body's own time", async () => {
  const { trueLook } = await import("../src/true-body.ts");
  const { bodySeconds, SECONDS_PER_TURN } = await import("../src/lineup-3d.ts");
  const look = trueGiant(windy((lat) => (Math.abs(lat) < 10 ? 100 : 0)), sheetColours(SHEET), 72, 36)!;
  // A dark meridian, so the slide shows.
  const tex = { ...look.tex, data: Uint8Array.from(look.tex.data) };
  for (let j = 0; j < tex.height; j++) tex.data.set([0, 0, 0, 255], (j * tex.width + 10) * 4);
  const base = { key: "j", star: false, colour: "#888", radius_m: JUP_A, surface: tex, pole: [0, 0, 1] as [number, number, number] };
  assert.equal(trueLook(base).surface!.texture, tex, "no flow: the face as read");
  // A new picture under the same key (a giant's stirred still) gets a new version, so the GPU uploads it.
  assert.notEqual(trueLook({ ...base, surface: { ...tex } }).surface!.version, trueLook(base).surface!.version);
  assert.equal(trueLook(base).surface!.version, trueLook(base).surface!.version, "the same picture keeps its version");
  const moved = trueLook({ ...base, flow: { flow: look.flow!, dt_s: 86400 } }).surface!;
  assert.notEqual(moved.version, trueLook({ ...base, flow: { flow: look.flow!, dt_s: 2 * 86400 } }).surface!.version, "a new moment, a new upload");
  assert.notDeepEqual(moved.texture.data, tex.data);
  // One turn watched is one of the body's days at "same" pace; at "true" pace the quickest body's day.
  assert.equal(bodySeconds(9.9, SECONDS_PER_TURN, "same", 9.9), 9.9 * 3600);
  assert.equal(bodySeconds(24, SECONDS_PER_TURN, "true", 9.9), 9.9 * 3600);
  assert.equal(bodySeconds(undefined, 10, "true", 9.9), 0);
});

test("a world's clouds come alone beside its ground, and laid together they make the face", () => {
  const ground = { width: 16, height: 8, data: new Uint8Array(16 * 8 * 4).fill(100), mean: [100, 100, 100] as [number, number, number] };
  const clear = withAir(ground, tiles(() => [layer("water", 0, 0)]), sheetColours(SHEET));
  assert.equal(clear.ground, ground, "the ground is the ground's own picture, faces and all");
  assert.equal(clear.clouds!.data[3], 0, "clear air: the clouds cover nothing");
  const cloudy = withAir(ground, tiles(() => [layer("water", 0.95, 40)]), sheetColours(SHEET));
  // PQ-CL1: the decks go to the GPU as cover (cloud over 95% of each cell, clear sky over the rest), not as a veil;
  // the clouds layer itself holds the haze alone, here none.
  assert.equal(cloudy.clouds!.data[3], 0, "no haze: the layer lets everything through");
  const decks = cloudy.clouds!.decks!;
  assert.ok(decks && decks.layers.length === 1 && decks.width === 16 && decks.height === 8, "one deck, in the face's layout");
  const px = decks.layers[0]!;
  // In cloud: the slab's own reflectance at the cloud's optical depth, (1 - g) τ / (2 + (1 - g) τ) = 6 / 8, white.
  for (let ch = 0; ch < 3; ch++) assert.ok(Math.abs(px[ch]! / 255 - 0.75) < 0.01, `in-cloud reflectance ${px[ch]! / 255}`);
  assert.equal(px[3], Math.round(255 * coverThreshold(0.95)), "the threshold that leaves 95% of the ground under cloud");
  // The face drawn without a GPU keeps the mean of the two, cloud over 95% of the ground.
  const lin = (v: number) => ((v / 255) <= 0.04045 ? v / 255 / 12.92 : Math.pow((v / 255 + 0.055) / 1.055, 2.4));
  const face = lin(cloudy.tex.data[0]!);
  assert.ok(face > 0.6, `the face without a GPU is mostly cloud: ${face}`);
});

test("a world with no air and no cloud is drawn without a clouds layer; one with air, or any cloud, keeps it", async () => {
  const { trueLook } = await import("../src/true-body.ts");
  const ground = { width: 16, height: 8, data: new Uint8Array(16 * 8 * 4).fill(100), mean: [100, 100, 100] as [number, number, number] };
  const of = (cover: number, tau: number) => withAir(ground, tiles(() => [layer("water", cover, tau)]), sheetColours(SHEET)).clouds!;
  const body = { key: "p", star: false, colour: "#888", radius_m: 11e3, surface: ground, pole: [0, 0, 1] as [number, number, number] };
  const figure = { kind: "irregular", axes_m: [13e3, 11e3, 9e3], relief: 0.1, lobes: [], albedo: 0.07 } as never;
  const air = { beta: [1e-3, 1e-3, 1e-3], scale_height: 0.01 } as never;
  assert.equal(trueLook({ ...body, figure, clouds: of(0, 0) }).clouds, undefined, "Phobos: its lump alone");
  assert.equal(trueLook({ ...body, clouds: of(0, 0) }).clouds, undefined, "a round airless moon as well");
  assert.ok(trueLook({ ...body, clouds: of(0.01, 5) }).clouds, "a wisp of cloud is drawn");
  assert.ok(trueLook({ ...body, clouds: of(0, 0), air }).clouds, "a clear sky keeps its layer for clouds to come");
});

test("RC3: a picture read without its flow is not carried; with it, each deck's rows are the kernel's flow's", async () => {
  const ground = { width: 16, height: 8, data: new Uint8Array(16 * 8 * 4).fill(100), mean: [100, 100, 100] as [number, number, number] };
  // The cells' own winds no longer roll the decks (the side channel from paint is gone): the flow carries them.
  const t = tiles((lat) => [{ ...layer("water", 0.5, 10), wind_m_s: [Math.abs(lat) < 30 ? -8 : 15, 0] as [number, number] }]);
  const d = withAir(ground, t, sheetColours(SHEET)).clouds!.decks!;
  assert.equal(d.zonal.length, 8 * 4, "one RGBA row per picture row");
  assert.ok(d.zonal.every((u) => u === 0), "no flow, no carrying");
  const { flowRows } = await import("../src/deck-folds.ts");
  // Easterlies in the tropics, westerlies at mid latitudes, every degree as the kernel samples them; decks rise 30% each.
  const flow = { day: 0, radius_m: 6.371e6, turn: 1, renewal_days: 1.2, u_step_deg: 1, u_m_s: Array.from({ length: 181 }, (_, i) => (Math.abs(i - 90) < 30 ? -8 : 15)), layer_rise: 0.3, storms: [] };
  const z = flowRows(flow, 8);
  // Row 0 at the south: rows 3 and 4 straddle the equator, rows 1 and 6 lie near ±45°.
  for (const j of [3, 4]) assert.ok(Math.abs(z[j * 4]! + 8) < 1e-5 && Math.abs(z[j * 4 + 2]! + 8 * 1.6) < 1e-5, `tropical row ${j}`);
  for (const j of [1, 6]) assert.ok(Math.abs(z[j * 4]! - 15) < 1e-5 && Math.abs(z[j * 4 + 1]! - 15 * 1.3) < 1e-5, `mid-latitude row ${j}`);
});

test("a giant's surface tiles are its cloud deck's relief, so True draws its decks over its deep air, not a grey ground", async () => {
  const { readTrueFace } = await import("../src/true-air.ts");
  const deck = tiles(() => [layer("ammonia ice", 0.6, 2)], () => chromophore(0.6));
  // Relief tiles at mid grey, as the kernel's cloud-deck regime gives them.
  const relief = [{ key: { face: 0, level: 0, x: 0, y: 0 }, n: 2, samples: [] }];
  const reader = (kind: string) => ({
    surfaceTiles: async () => ({ ok: true as const, tiles: relief as never, refused: [], kind }),
    campaignNow: async () => ({ ok: true as const }),
    weather: async (q: { want: string }) => ({ ok: true as const, data: (q.want === "field" ? deck[0] : []) as never }),
    readMatter: async () => ({ ok: true as const, value: { substances: [] } as never }),
  });
  const giant = await readTrueFace(reader("cloud-deck") as never, "s", "j");
  assert.ok(typeof giant !== "string", String(giant));
  assert.equal(giant.ground, undefined, "no ground under a giant's decks");
  assert.equal(giant.decks, true, "marked as decks alone");
  assert.ok(giant.said.some((s) => s.includes("deep air")), giant.said.join(" "));
  // Brown from its chromophore: red over blue.
  assert.ok(giant.tex.mean[0] > giant.tex.mean[2] + 20, `mean ${giant.tex.mean}`);
});

test("Venus's acid droplets are coloured from the sheet's measured n,k through the kernel, by the weather op's name", async () => {
  const sheet = JSON.parse(readFileSync(new URL("../../../packs/base-reference/pack.json", import.meta.url), "utf8")).provides.reference;
  // Every row cloud-rows.json names is on the sheet with a measured refractive index.
  for (const [name, c] of Object.entries(CLOUD_ROW_NAMES)) {
    const row = sheet.mixtures.find((m: { id: string }) => m.id === c.row) ?? sheet.substances.find((m: { id: string }) => m.id === c.row);
    assert.ok(row?.optical?.refractive_index?.k?.length, `${name}: ${c.row} has n,k on the sheet`);
    assert.ok(c.radius_um > 0, name);
  }
  forgetCloudRows();
  const asked: unknown[] = [];
  const k = {
    lightThroughGas: async (p: unknown[]) => {
      asked.push(...p);
      return { ok: true as const, passages: [{ reflected: { reflectance_rgb: [0.997, 0.997, 0.996] } }] };
    },
  };
  const drops = await readCloudRows(k);
  const ask = asked[0] as { particles: { material: string; radius_m: number }[] };
  assert.equal(ask.particles[0]!.material, "sulfuric-acid-75");
  assert.ok(Math.abs(ask.particles[0]!.radius_m - 1.05e-6) < 1e-12);
  // The weather op says "sulphuric acid"; the sheet's substances have no colour for it, the droplets do.
  assert.equal(sheetColours(SHEET)("sulphuric acid"), null);
  assert.deepEqual(sheetColours(SHEET, drops)("sulphuric acid"), [0.997, 0.997, 0.996]);
  // A reader without the op leaves it uncoloured (drawn white and said), not invented.
  forgetCloudRows();
  assert.deepEqual(await readCloudRows({}), {});
  forgetCloudRows();
});

test("a giant's face keeps most of its bands' contrast: read at GIANT_AIR_N cells a face edge, painted on GIANT_FACE_W", async () => {
  // Jupiter's belts and zones are 4 to 5 degrees wide (Hubble's OPAL maps): a period of 9 degrees in green between 0.64
  // and 0.80, as the kernel gives them. Cells spread evenly over the sphere (a Fibonacci lattice), as many as the six
  // faces hold. At 24 a face edge the blend halved the bands (13 Dec 2026); at 48 it keeps most of them.
  const { GIANT_AIR_N, GIANT_FACE_W, AIR_N } = await import("../src/true-air.ts");
  const kept = (perEdge: number) => {
    const n = 6 * perEdge * perEdge;
    const cells: WeatherCell[] = [];
    for (let k = 0; k < n; k++) {
      const z = 1 - (2 * (k + 0.5)) / n;
      const lat = (Math.asin(z) * 180) / Math.PI;
      const lon = (((k * 137.50776405) % 360) + 360) % 360 - 180;
      const g = 0.72 + 0.08 * Math.cos((2 * Math.PI * lat) / 9);
      cells.push({ ...cell(lat, lon, [layer("ammonia ice", 1, 10)]), seen_rgb: [g, g, g] });
    }
    const look = trueGiant([{ key: { face: 0, level: 0, x: 0, y: 0 }, n: 0, cells }], sheetColours(SHEET), GIANT_FACE_W, GIANT_FACE_W / 2)!;
    const { width, height, data } = look.tex;
    const lin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    let lo = Infinity;
    let hi = -Infinity;
    for (let j = 0; j < height; j++) {
      const lat = 90 - (180 * (j + 0.5)) / height;
      if (Math.abs(lat) > 30) continue;
      let s = 0;
      for (let i = 0; i < width; i++) s += lin(data[(j * width + i) * 4 + 1]!);
      const m = s / width;
      lo = Math.min(lo, m);
      hi = Math.max(hi, m);
    }
    return (hi - lo) / 0.16;
  };
  const fine = kept(GIANT_AIR_N);
  const coarse = kept(AIR_N);
  assert.ok(fine > 0.7, `at ${GIANT_AIR_N} a face edge the bands keep ${fine.toFixed(2)} of their contrast`);
  assert.ok(coarse < fine - 0.15, `at ${AIR_N} they kept ${coarse.toFixed(2)}, at ${GIANT_AIR_N} ${fine.toFixed(2)}`);
});

test("OB1: decks stand in the air above them, counted from them up on Venus, and stay under it where a haze hangs over them", async () => {
  const { airOverDecks } = await import("../src/true-air.ts");
  const above = { step_m: 1000, share: [1, 0.5, 0.25, 0.1] };
  const clear = tiles(() => [layer("water", 0.5, 5)]);
  assert.deepEqual(airOverDecks(above, 1, clear), above);
  assert.deepEqual(airOverDecks(above, 0.25, clear)!.share, [4, 2, 1, 0.4], "the deck at a quarter of the air has all the counted air over it");
  const hung = tiles(() => [layer("water", 0.5, 5)], () => chromophore(2).map((x) => ({ ...x, at_bar: 0.01 })));
  assert.equal(airOverDecks(above, 1, hung), undefined);
  assert.equal(airOverDecks(undefined, 1, clear), undefined, "no air read");
});
