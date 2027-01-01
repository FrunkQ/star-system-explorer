// PQ4 (picture quality plan): the weather's haze in the picture. In the air's rim (air-luts.ts, gpu-air-shell.ts) the
// haze scatters and absorbs with its own colour, so a thick orange haze makes an orange limb, not clean air's blue;
// and the light reaching the ground through the clouds layer keeps the haze's colour (true-look.ts `filter`), where
// before one alpha dimmed it grey. On the catalogued Solar System: Titan's rim orange, Venus's haze cream.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { airLuts, hazeExt, readMultiple, readTransmittance, type AirShape } from "../src/air-luts.ts";
import { dryAirAbove, gasInFront, hazeOf, lagWords, readTrueFace, sheetColours, withAir, type AirLook } from "../src/true-air.ts";
import type { WeatherCell, WeatherTile } from "../src/weather.ts";
import { SURFACE_MATERIALS, type SurfaceTile } from "../../ui-contract/src/index.ts";
import { Session } from "../../ui-contract/src/session.ts";
import { gmSeat } from "../../ui-contract/src/seat.ts";
import { enterSol } from "../../ui-contract/src/sol.ts";
import { nodeKernel } from "../../ui-contract/test/node-kernel.ts";

const ORANGE: [number, number, number] = [0.85, 0.55, 0.25];
const cell = (lat: number, lon: number, aerosols: WeatherCell["aerosols"]): WeatherCell => ({ lat_deg: lat, lon_deg: lon, layers: [{ cloud_cover: 0, cloud_type: "deck", condensate: "water", optical_depth: 0, wind_m_s: [0, 0], turbulence: 0 }], precip_kind: "none", precip_mm_day: 0, temp_offset_k: 0, lightning_km2_yr: 0, aerosols });
function tiles(aerosols: WeatherCell["aerosols"]): WeatherTile[] {
  const cells: WeatherCell[] = [];
  for (let lat = -85; lat <= 85; lat += 10) for (let lon = -175; lon <= 175; lon += 10) cells.push(cell(lat, lon, aerosols));
  return [{ key: { face: 0, level: 0, x: 0, y: 0 }, n: 0, cells }];
}

/** The light the shell scatters towards the eye at one height, sun overhead, eye side-on (the rim): single plus many times. */
function rimLight(a: AirShape, h: number): number[] {
  const l = airLuts(a, 32, 12);
  const T = [0, 0, 0];
  const psi = [0, 0, 0];
  readTransmittance(l, h, 1, T);
  readMultiple(l, h, 1, psi);
  const rho = Math.exp(-h / a.scale_height);
  const ext = hazeExt(a);
  // Side-on: the scattering angle is 90°, Rayleigh's phase 3/(16π), the haze's Henyey-Greenstein at cos 0.
  const g = a.haze?.g ?? 0;
  const hg = (1 - g * g) / (4 * Math.PI * Math.pow(1 + g * g, 1.5));
  return [0, 1, 2].map((c) => {
    const ray = a.beta[c]! * rho;
    const hz = ext * (a.haze?.albedo[c] ?? 1) * rho;
    return T[c]! * (ray * (3 / (16 * Math.PI)) + hz * hg) + (ray + hz) * psi[c]!;
  });
}

// A thick nitrogen air in its own radius (Titan-like: Rayleigh small, scale height about a hundredth of the radius).
const CLEAN: AirShape = { beta: [0.02, 0.05, 0.11], scale_height: 0.008 };

test("an orange haze in the shell: the rim turns orange where clean air's is blue, and less light gets through", () => {
  const hazy: AirShape = { ...CLEAN, haze: hazeOf(tiles([{ kind: "organic haze", optical_depth: 9.6, colour: ORANGE }]))! };
  assert.ok(hazy.haze && Math.abs(hazy.haze.tau - 9.6) < 1e-9, "the mean depth over the cells");
  assert.ok(hazy.haze.albedo[0] > hazy.haze.albedo[1] && hazy.haze.albedo[1] > hazy.haze.albedo[2], `albedo ${hazy.haze.albedo}`);
  const h = 2 * CLEAN.scale_height;
  const clean = rimLight(CLEAN, h);
  const orange = rimLight(hazy, h);
  assert.ok(clean[2]! > clean[0]!, `clean air's rim is blue: ${clean}`);
  assert.ok(orange[0]! > orange[1]! && orange[1]! > orange[2]!, `the haze's rim is orange: ${orange}`);
  const a = airLuts(CLEAN, 16, 8);
  const b = airLuts(hazy, 16, 8);
  const ta = [0, 0, 0];
  const tb = [0, 0, 0];
  readTransmittance(a, 0, 1, ta);
  readTransmittance(b, 0, 1, tb);
  assert.ok(tb[1]! < 0.01 * ta[1]!, `a depth of 9.6 lets almost nothing through straight: ${tb[1]} against ${ta[1]}`);
});

test("a layer at a height of its own: left to the picture, and only the gas above it is drawn in front of it", () => {
  const GREEN: [number, number, number] = [0.17, 0.5, 0.12];
  const sheet = { kind: "a living layer", colour: GREEN, at_bar: 0.03, width_ln_p: 0.5 };
  assert.equal(hazeOf(tiles([{ ...sheet, optical_depth: 7 }])), undefined);
  assert.ok(Math.abs(gasInFront(tiles([{ ...sheet, optical_depth: 7 }]), 8) - 0.03 / 8) < 1e-4, "a thick layer hides the air under it");
  assert.equal(gasInFront(tiles([]), 8), 1);
  assert.equal(gasInFront(tiles([{ kind: "organic haze", optical_depth: 9.6, colour: ORANGE }]), 8), 1, "a haze mixed through the air");
  // A layer in one cell only is a patch: the air is seen beside it.
  const patchy = tiles([]);
  patchy[0]!.cells[0]!.aerosols = [{ ...sheet, optical_depth: 7 }];
  assert.ok(gasInFront(patchy, 8) > 0.99);
});

test("HZ1: gas under decks that close over the whole world is not drawn in front of them; one gap keeps it all", () => {
  const over = tiles([]);
  for (const c of over[0]!.cells) c.layers = [{ ...c.layers[0]!, cloud_cover: 1, optical_depth: 30, base_m: 44e3, top_m: 60e3 }];
  assert.ok(Math.abs(gasInFront(over, 92, { scale_height_m: 15e3 }) - Math.exp(-4)) < 1e-6);
  // Venus's carbon dioxide cooling on the way up: a tenth of a bar at 60 km of her 92. The probes read 0.24
  // (Seiff et al. 1985), her air being a little stiller than fully stirred; one temperature all the way says 2.
  const co2 = { id: "co2", thermal: { cp_ideal_gas: { rows: [[200, 32.359], [298.15, 37.129], [400, 41.325], [500, 44.627], [700, 49.564], [800, 51.434]] } } };
  const above = dryAirAbove({ pressure_pa: 9.2e6, temperature_k: 737, gravity_m_s2: 8.87, radius_m: 6.05e6, composition: { CO2: 1 } }, 15.7e3, [co2] as never)!;
  const bar = 92 * gasInFront(over, 92, { scale_height_m: 15.7e3, above });
  assert.ok(bar > 0.08 && bar < 0.4, `${bar} bar over the clouds`);
  over[0]!.cells[5]!.layers = [];
  assert.equal(gasInFront(over, 92, { scale_height_m: 15e3 }), 1);
});

test("no haze leaves the shell as it was", () => {
  assert.equal(hazeOf(tiles([])), undefined);
  assert.equal(hazeExt(CLEAN), 0);
});

test("the ground under an orange haze is lit orange through the clouds layer: C + (1 - alpha) F G is the face", () => {
  const ground = { width: 16, height: 8, data: new Uint8Array(16 * 8 * 4).fill(160), mean: [160, 160, 160] as [number, number, number] };
  const look = withAir(ground, tiles([{ kind: "organic haze", optical_depth: 1, colour: ORANGE }]), sheetColours([]));
  const c = look.clouds!;
  assert.ok(c.filter, "a filter beside the layer");
  const f = [c.filter![0]!, c.filter![1]!, c.filter![2]!];
  assert.equal(Math.max(...f), 255, "the colour that passes most is left to the alpha");
  assert.ok(f[2]! < f[0]! - 20, `the haze takes the blue out of the ground's light: ${f}`);
  const lin = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : Math.pow((v / 255 + 0.055) / 1.055, 2.4));
  const a = c.data[3]! / 255;
  for (let ch = 0; ch < 3; ch++) {
    const over = lin(c.data[ch]!) + (1 - a) * (f[ch]! / 255) * lin(160);
    const face = lin(look.tex.data[ch]!);
    assert.ok(Math.abs(over - face) < 0.02, `channel ${ch}: layered ${over.toFixed(3)}, face ${face.toFixed(3)}`);
  }
});

test("FE3k: a haze the air's shell carries adds its light once; what it lets through to the ground does not change", () => {
  const ground = { width: 16, height: 8, data: new Uint8Array(16 * 8 * 4).fill(160), mean: [160, 160, 160] as [number, number, number] };
  const dust = [{ kind: "dust", optical_depth: 0.5, colour: ORANGE }];
  const own = withAir(ground, tiles(dust), sheetColours([])).clouds!;
  const shared = withAir(ground, tiles(dust), sheetColours([]), null, "", undefined, true).clouds!;
  assert.ok(own.data[0]! > 20, `with no shell the layer lays the haze's own light: ${own.data[0]}`);
  assert.deepEqual([...shared.data.slice(0, 3)], [0, 0, 0], "with a shell the shell does");
  assert.equal(shared.data[3], own.data[3]);
  assert.deepEqual(shared.filter, own.filter);
  // A layer at a height of its own is not in the shell (`hazeOf`), so its light stays here.
  const sheet = withAir(ground, tiles([{ kind: "a living layer", colour: ORANGE, at_bar: 0.03, width_ln_p: 0.5, optical_depth: 0.5 }]), sheetColours([]), null, "", undefined, true).clouds!;
  assert.equal(sheet.data[0], own.data[0]);
});

test("dark open ice is said to be the kernel's dust lag; evenly bright ice says nothing", () => {
  const ice = SURFACE_MATERIALS.indexOf("ice");
  const tile = (albedo: number[]): SurfaceTile => ({ address: "x", key: { face: 0, level: 0, x: 0, y: 0 }, samples: 2, spacing_m: 1, epoch_myr: 0, elevation_dm: [0, 0, 0, 0], material: [ice, ice, ice, ice], cover: [0, 0, 0, 0], albedo, slope_ddeg: [], surface_age_myr: [], pending: [], hash: "h" });
  assert.match(lagWords([tile([240, 240, 240, 930])]).join(" "), /lag of dust/);
  assert.deepEqual(lagWords([tile([935, 935, 935, 935])]), []);
});

test("PQ4 on the Solar System: Titan's rim orange, not blue; Venus's haze cream; Callisto's dark ice explained", async () => {
  const text = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8");
  const k = nodeKernel();
  try {
    const packs = ["base-physics", "base-time", "base-reference"].map((p) => JSON.parse(text(`packs/${p}/pack.json`)));
    const s = await Session.open(k.client, gmSeat(), { id: "pq4", seed: "pq4" }, packs);
    const sys = "u:pq4/sys:sol";
    const addresses = await enterSol(s, sys);
    const titan = await readTrueFace(s as never, sys, addresses.titan!, { detail: false });
    assert.ok(typeof titan !== "string" && titan.air, `Titan has its air: ${typeof titan === "string" ? titan : "no shell"}`);
    const haze = titan.air.haze;
    assert.ok(haze && haze.tau > 1, `Titan's haze in the shell: ${JSON.stringify(haze)}`);
    const rim = rimLight(titan.air, 2 * titan.air.scale_height);
    const bare = rimLight({ beta: titan.air.beta, scale_height: titan.air.scale_height }, 2 * titan.air.scale_height);
    console.log(`Titan: haze ${JSON.stringify(haze)}; rim ${rim.map((x) => x.toExponential(2))}; without haze ${bare.map((x) => x.toExponential(2))}`);
    assert.ok(bare[2]! > bare[0]!, "without the haze Titan's rim was blue");
    assert.ok(rim[0]! > rim[2]!, `with it, red over blue: ${rim}`);
    assert.ok(titan.said.some((x) => x.includes("haze")), titan.said.join(" "));
    const venus = await readTrueFace(s as never, sys, addresses.venus!, { detail: false });
    assert.ok(typeof venus !== "string" && venus.air?.haze, "Venus's haze in the shell");
    const w = venus.air!.haze!.albedo;
    console.log(`Venus: haze ${JSON.stringify(venus.air!.haze)}`);
    assert.ok(w[0] >= w[1] && w[1] > w[2], `cream: ${w}`);
    // OB2: over a quick coarse face the clouds come before the whole ground is asked for, and are read only once.
    const asked: string[] = [];
    const seen = new Proxy(s as object, {
      get: (o, name) => {
        const v = Reflect.get(o, name) as unknown;
        if (typeof v !== "function") return v;
        return (...args: unknown[]) => {
          if (name === "surfaceTiles") asked.push("ground");
          if (name === "weather" && (args[0] as { want: string }).want === "field") asked.push("clouds");
          return (v as (...a: unknown[]) => unknown).apply(o, args);
        };
      },
    });
    const rough = { width: 8, height: 4, data: new Uint8Array(8 * 4 * 4).fill(120), mean: [120, 120, 120] as [number, number, number] };
    let sky: AirLook | null = null;
    const whole = await readTrueFace(seen as never, sys, addresses.venus!, { detail: false, rough, sky: (l) => ((sky = l), void asked.push("shown")) });
    assert.deepEqual(asked, [...Array<string>(6).fill("clouds"), "shown", "ground"], "clouds first, once");
    const first = sky as AirLook | null;
    assert.ok(first?.clouds && first.ground === rough, "the clouds lie over the quick face");
    assert.ok(typeof whole !== "string");
    assert.deepEqual(first!.air, whole.air, "the same air as the whole look");
    const callisto = await readTrueFace(s as never, sys, addresses.callisto!, { detail: false });
    assert.ok(typeof callisto !== "string", String(callisto));
    assert.ok(callisto.said.some((x) => x.includes("lag of dust")), callisto.said.join(" "));
  } finally {
    await k.close();
  }
});
