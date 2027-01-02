// VP-AU5 part 1: aurorae planned from read_field and the air, under rule 5 of the visual polish design (16.1): switched
// on by the kernel's numbers, never by a name; scaled by them; off where the physics says so; proven on a Solar System
// body, a world outside it and a world where it stays off (tests/fixtures/aurora/proving-worlds.json).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { auroraOnGround, cieXyz, exposeAurora, kiloRayleighRadiance, lineRgb, planAurora, type AuroraJson, type AuroraWorld } from "../src/aurora.ts";
import type { FieldReadJson } from "../src/field.ts";
import { luminousEfficacy, starLuxAtTop } from "../src/lights.ts";

// The Sun's light at Earth as the eye weighs it (LT3: the aurora's lines and the star are weighed alike).
const SUN_LUX = starLuxAtTop(1361, 5772);

type Read = FieldReadJson & { aurora?: AuroraJson | null };
const fx = JSON.parse(readFileSync(new URL("../../../tests/fixtures/aurora/proving-worlds.json", import.meta.url), "utf8")) as { worlds: Record<string, { read: Read; world: AuroraWorld }> };
const W = (k: string) => fx.worlds[k]!;
const plan = (k: string) => planAurora(W(k).read, W(k).world);

test("Earth's own numbers: oxygen green below red, round the magnetic pole at the kernel's oval", () => {
  const p = plan("earth-handed");
  assert.equal(p.layers.length, 2);
  const [g, r] = p.layers;
  assert.match(g!.line, /557\.7/);
  assert.match(r!.line, /630\.0/);
  assert.ok(g!.height_m < r!.height_m, "green below red");
  assert.ok(Math.abs(g!.height_m - 110e3) < 1, "at Earth's own scale height, Earth's measured heights");
  assert.ok(Math.abs(90 - (g!.colatitude_rad * 180) / Math.PI - 70.2) < 0.1, "at the kernel's oval");
  assert.ok(g!.rgb[1] === 1 && g!.rgb[0] < 0.9, "green is green");
  assert.ok(r!.rgb[0] === 1 && r!.rgb[1] < 0.3, "red is red");
  assert.ok(p.stand_in && /Stand-in/.test(p.note), "the stand-in says so");
  assert.ok(Math.abs(Math.acos(p.axis[2]) * (180 / Math.PI) - 9.4) < 1e-9, "the axis carries the tilt");
});

test("a world outside the Solar System: taller curtains from a taller air, ovals far from the spin poles", () => {
  const e = plan("earth-handed");
  const t = plan("tall-tilted");
  assert.equal(t.layers.length, 2);
  const k = W("tall-tilted").world.scale_height_m! / W("earth-handed").world.scale_height_m!;
  assert.ok(Math.abs(t.layers[0]!.height_m / e.layers[0]!.height_m - k) < 1e-9, "heights scale with the scale height");
  assert.ok(Math.abs(t.layers[1]!.thickness_m / e.layers[1]!.thickness_m - k) < 1e-9, "and so does the thickness");
  assert.ok(Math.abs(Math.acos(t.axis[2]) * (180 / Math.PI) - 40) < 1e-9, "tilted 40°");
  // In globe radii the small world's aurora stands far higher: 250 km × 2.5 over 3,600 km against 250 km over 6,371 km.
  const de = exposeAurora(e, W("earth-handed").world.radius_m, "long", 6, SUN_LUX)!;
  const dt = exposeAurora(t, W("tall-tilted").world.radius_m, "long", 6, SUN_LUX)!;
  assert.ok(dt.top - 1 > 3 * (de.top - 1), `top ${dt.top} against ${de.top}`);
});

test("where it must stay off: an airless world has no aurora and says why", () => {
  const p = plan("airless-lava");
  assert.equal(p.layers.length, 0);
  assert.match(p.note, /no air to glow/);
  assert.equal(exposeAurora(p, 5.2e6, "long", 6, SUN_LUX), null);
});

test("no oxygen, no green: a hydrogen giant's ovals are placed but wait on the air's own lines", () => {
  const p = plan("tipped-giant");
  assert.equal(p.layers.length, 0, "nothing borrowed from oxygen");
  assert.match(p.note, /2 ovals here, but its colours wait on the air's own lines/);
  assert.match(p.note, /no oxygen/);
  // The moon's spot is placed by the kernel and said, not drawn yet.
  assert.ok(p.caveats.some((c) => /moon's spot/.test(c)));
});

test("the kernel's own lines win over the stand-in the moment they arrive (MF9 part 2's shape)", () => {
  const r = structuredClone(W("tipped-giant").read);
  r.aurora!.ovals[0]!.width_deg = 2;
  r.aurora!.ovals[0]!.emissions = [{ line: "H I 656.3 nm", matter: "H", wavelength_m: 656.3e-9, power_w: 1e11, peak_height_m: 600e3, thickness_m: 300e3, colour: { linear_srgb: [1, 0.05, 0.08] } }];
  const p = planAurora(r, W("tipped-giant").world);
  assert.equal(p.layers.length, 1);
  assert.equal(p.layers[0]!.grade, "kernel");
  assert.equal(p.stand_in, false);
  assert.equal(p.layers[0]!.height_m, 600e3);
  assert.deepEqual(p.layers[0]!.rgb, [1, 0.05, 0.08]);
  // Power over the two bands' area, into 4π.
  const R = 4e7;
  const c = ((90 - r.aurora!.ovals[0]!.magnetic_latitude_deg) * Math.PI) / 180;
  const w = (2 * Math.PI) / 180;
  const area = 2 * 2 * Math.PI * R * R * (Math.cos(c - w / 2) - Math.cos(c + w / 2));
  assert.ok(Math.abs(p.layers[0]!.radiance_w_m2_sr / (1e11 / (4 * Math.PI * area)) - 1) < 1e-9);
  assert.match(p.note, /waits on the air's own lines/, "the other oval still waits");
});

test("long exposure lifts all faint light by one ratio, so ratios between lines stay true", () => {
  const p = plan("earth-handed");
  const d = exposeAurora(p, 6.371e6, "long", 6, SUN_LUX)!;
  const lum = (x: [number, number, number]) => 0.2126 * x[0] + 0.7152 * x[1] + 0.0722 * x[2];
  const ratio = lum(d.layers[1]!.rgb) / lum(d.layers[0]!.rgb);
  // Ratios as the eye weighs them: watts times the photopic curve at each line.
  const seen = (i: number) => p.layers[i]!.radiance_w_m2_sr * cieXyz(p.layers[i]!.wavelength_m * 1e9)[1];
  assert.ok(Math.abs(ratio - seen(1) / seen(0)) < 1e-9);
  // Earth's aurora beside daylight: about 10⁵ times too faint for one exposure (LT3: lines and sun weighed alike, and
  // the lift set by the limb, where the path is √(2r/t), about 23, times the face-on column).
  assert.ok(d.lift > 1e5, `lift ${d.lift}`);
  // The brightest the camera sees, the limb at midnight, sits at the target (0.6) of the sunlit ground (0.3 × sun / π).
  const seenAt = Math.max(...d.layers.map((l) => lum(l.rgb) * (1 + (l.midnight_bias ?? 0)) * Math.sqrt((2 * l.radius) / l.thickness)));
  assert.ok(Math.abs(seenAt / ((0.6 * 0.3 * 6) / Math.PI) - 1) < 1e-9, `limb at ${seenAt}`);
  assert.match(d.says, /Long exposure: faint light is lifted/);
});

test("eye: true brightness beside the sunlit world, and a faint aurora goes grey", () => {
  const p = plan("earth-handed");
  const d = exposeAurora(p, 6.371e6, "eye", 6, SUN_LUX)!;
  assert.equal(d.lift, 1);
  const g = d.layers[0]!.rgb;
  assert.ok(g[1] < 1e-6, "far too faint to see beside daylight");
  // 10 kR of green is about 0.002 cd/m²: inside the mesopic range, so partly grey.
  const s = (x: [number, number, number]) => (Math.max(...x) - Math.min(...x)) / Math.max(...x);
  const full = exposeAurora(p, 6.371e6, "long", 6, SUN_LUX)!.layers[0]!.rgb;
  assert.ok(s(g) < s(full), "less colour to the eye");
  assert.match(d.says, /grey where it is too faint/);
});

test("LT3: Eye sets the lines against the star as the eye weighs both (683 lm/W against the star's own efficacy)", () => {
  const p = plan("earth-handed");
  const d = exposeAurora(p, 6.371e6, "eye", 6, SUN_LUX)!;
  const l = p.layers[0]!;
  // The green line's luminance in cd/m² over the Sun's lux at the top of the air, times the renderer's sun (6).
  const nits = 683 * cieXyz(l.wavelength_m * 1e9)[1] * l.radiance_w_m2_sr;
  const lumOf = (x: [number, number, number]) => 0.2126 * x[0] + 0.7152 * x[1] + 0.0722 * x[2];
  assert.ok(Math.abs(lumOf(d.layers[0]!.rgb) / ((nits * 6) / SUN_LUX) - 1) < 1e-9);
  // A redder star of the same watts gives fewer lux, so the same aurora stands brighter beside its daylight.
  const red = exposeAurora(p, 6.371e6, "eye", 6, starLuxAtTop(1361, 3000))!;
  assert.ok(lumOf(red.layers[0]!.rgb) / lumOf(d.layers[0]!.rgb) > 1.5, "M-dwarf daylight is dimmer to the eye");
  assert.ok(luminousEfficacy(5772) > 80 && luminousEfficacy(5772) < 100, `the Sun's efficacy ${luminousEfficacy(5772)}`);
});

test("LT3: the star's light at a world, up the chain of hosts (a moon takes its planet's orbit)", async () => {
  const { starFluxAt } = await import("../src/aurora.ts");
  const AU = 1.495978707e11;
  const facts = {
    sun: { "star.effective_temperature": 5772, "star.luminosity": 3.828e26 },
    planet: { "orbit.host": "sun", "orbit.semi_major_axis": 19.2 * AU },
    moon: { parent: "planet", "orbit.semi_major_axis": 4e8 },
  };
  const s = starFluxAt(facts, "moon")!;
  assert.ok(Math.abs(s.flux_w_m2 - 3.828e26 / (4 * Math.PI * (19.2 * AU) ** 2)) < 1e-9, `flux ${s.flux_w_m2}`);
  assert.equal(s.t_k, 5772);
  assert.equal(starFluxAt(facts, "sun"), null, "the star itself has no star above it");
});

test("units: a kilorayleigh of oxygen green", () => {
  // 10⁷ photons s⁻¹ m⁻² sr⁻¹ ÷ 4π × hc/λ at 557.7 nm.
  assert.ok(Math.abs(kiloRayleighRadiance(1, 557.7e-9) - 2.837e-7) < 1e-9);
  const b = lineRgb(427.8e-9);
  assert.ok(b[2] === 1 && b[1] < 0.2, "nitrogen's 427.8 nm is blue");
});

// VP-AU7: the same shells seen from the ground.
import { auroraSky, skyGlowAlong, toSite } from "../src/aurora.ts";

const dirAt = (az_deg: number, el_deg: number): [number, number, number] => {
  const a = (az_deg * Math.PI) / 180;
  const e = (el_deg * Math.PI) / 180;
  return [Math.cos(e) * Math.sin(a), Math.cos(e) * Math.cos(a), Math.sin(e)];
};

test("from the ground: overhead under the oval, low over the poleward horizon from south of it, nothing from the tropics", () => {
  // Earth's own numbers, but an untilted field so magnetic and spin latitude agree.
  const w = { ...W("earth-handed").world, tilt_deg: 0 };
  const p = planAurora(W("earth-handed").read, w);
  const R = w.radius_m;
  const ovalLat = 90 - (p.layers[0]!.colatitude_rad * 180) / Math.PI;
  const at = (lat: number) => auroraSky(p, R, { lat_deg: lat, lon_deg: 0 }, "long", SUN_LUX, 1)!;
  const green = (lat: number, az: number, el: number) => {
    const a = at(lat);
    return skyGlowAlong(a.layers[0]!, a.axis, dirAt(az, el), 2, R);
  };
  // Under the oval the zenith glows at the ring's peak (path 1).
  assert.ok(Math.abs(green(ovalLat, 0, 90) - 1) < 1e-3, `zenith ${green(ovalLat, 0, 90)}`);
  // Eight degrees south of it: overhead is dark, but low in the north it glows, brighter than the zenith of the
  // site under it (the long path through the layer near the horizon).
  const south = ovalLat - 8;
  assert.ok(green(south, 0, 90) < 0.01, "dark overhead");
  const best = Math.max(...[2, 5, 10, 15, 20, 30].map((el) => green(south, 0, el)));
  assert.ok(best > 1, `an arc low in the north: ${best}`);
  assert.ok(green(south, 180, 10) < 1e-3, "nothing to the south");
  // From the tropics the oval is far below the horizon.
  assert.ok(Math.max(...[2, 10, 45, 90].map((el) => green(10, 0, el))) < 1e-6, "nothing from the tropics");
});

test("from the ground: red stands higher in the sky than green over the same oval", () => {
  const w = { ...W("earth-handed").world, tilt_deg: 0 };
  const p = planAurora(W("earth-handed").read, w);
  const R = w.radius_m;
  const lat = 90 - (p.layers[0]!.colatitude_rad * 180) / Math.PI - 6;
  const a = auroraSky(p, R, { lat_deg: lat, lon_deg: 0 }, "long", SUN_LUX, 1)!;
  const peakEl = (k: number) => {
    let bestEl = 0;
    let best = -1;
    for (let el = 1; el < 90; el += 0.5) {
      const v = skyGlowAlong(a.layers[k]!, a.axis, dirAt(0, el), 2, R);
      if (v > best) (best = v), (bestEl = el);
    }
    return bestEl;
  };
  assert.ok(peakEl(1) > peakEl(0), `red at ${peakEl(1)}°, green at ${peakEl(0)}°`);
});

test("toSite turns the globe's frame onto a site's east, north and up", () => {
  const up = toSite([1, 0, 0], 0, 0);
  assert.deepEqual(up.map((x) => Math.round(x * 1e9) / 1e9), [0, 0, 1]);
  const pole = toSite([0, 0, 1], 0, 0);
  assert.deepEqual(pole.map((x) => Math.round(x * 1e9) / 1e9), [0, 1, 0], "the spin pole is due north on the horizon at the equator");
});

test("part 2b's shape: the oval sits between its edges, and an airy world with no field glows from diffuse_glow", () => {
  const r = structuredClone(W("earth-handed").read);
  const o = r.aurora!.ovals[0]!;
  o.edges_deg = [62, 70.8];
  o.width_deg = 8.8;
  o.emissions = [
    { line: "O I 557.7 nm", matter: "O", wavelength_m: 557.7e-9, power_w: 3e10, share: 0.6, peak_height_m: 110e3, thickness_m: 25e3, colour: { hex: "#85FF00", linear_srgb: [0.23, 1, 0] } },
    { line: "N2+ 427.8 nm", matter: "N2", wavelength_m: 427.8e-9, power_w: 1e10, share: 0.2, peak_height_m: 110e3, thickness_m: 25e3, colour: { linear_srgb: [0.1, 0, 1] } },
  ];
  const p = planAurora(r, W("earth-handed").world);
  const mine = p.layers.filter((l) => l.grade === "kernel");
  assert.equal(mine.length, 2);
  assert.ok(Math.abs(90 - (mine[0]!.colatitude_rad * 180) / Math.PI - 66.4) < 1e-9, "centre half way between the edges");
  assert.ok(Math.abs((mine[0]!.width_rad * 180) / Math.PI - 8.8) < 1e-9);

  const g = structuredClone(W("tipped-giant").read);
  g.aurora = { ovals: [], footprints: [], diffuse: true, diffuse_glow: { power_w: 1e9, emissions: [{ line: "CO2+ UV doublet", matter: "CO2", wavelength_m: 289e-9, power_w: 1e9, peak_height_m: 130e3, thickness_m: 40e3 }] } };
  const d = planAurora(g, W("tipped-giant").world);
  assert.equal(d.layers.length, 1);
  assert.equal(d.layers[0]!.kind, "diffuse");
  assert.match(d.note, /diffuse glow/);
});

test("a near-UV line shows faint beside the green one with the same watts (eye-weighted brightness)", () => {
  const r = structuredClone(W("earth-handed").read);
  r.aurora!.ovals[0]!.width_deg = 8;
  r.aurora!.ovals[0]!.emissions = [
    { line: "oi-5577", matter: "o", wavelength_m: 557.7e-9, power_w: 1e10, peak_height_m: 110e3, thickness_m: 25e3, colour: { linear_srgb: [0.23, 1, 0] } },
    { line: "n2p", matter: "n2", wavelength_m: 391.4e-9, power_w: 1e10, peak_height_m: 110e3, thickness_m: 25e3, colour: { linear_srgb: [0.3, 0, 1] } },
  ];
  const d = exposeAurora(planAurora(r, W("earth-handed").world), 6.371e6, "long", 6, SUN_LUX)!;
  const lum = (x: [number, number, number]) => 0.2126 * x[0] + 0.7152 * x[1] + 0.0722 * x[2];
  assert.ok(lum(d.layers[1]!.rgb) < 0.01 * lum(d.layers[0]!.rgb), "391.4 nm is near the edge of sight");
});

test("kernel lines in words: the kernel's name when given, else matter and wavelength", async () => {
  const { lineName } = await import("../src/aurora.ts");
  assert.equal(lineName({ line: "oi-5577", matter: "o", wavelength_m: 557.734e-9 }), "O 557.7 nm");
  assert.equal(lineName({ line: "oi-6300", matter: "o", wavelength_m: 630.03e-9 }), "O 630.0 nm");
  assert.equal(lineName({ line: "n2p", matter: "n2", wavelength_m: 391.44e-9 }), "N2 391.4 nm");
  assert.equal(lineName({ line: "x", name: "[O I] 557.7 nm (green aurora, airglow)" }), "[O I] 557.7 nm");
  assert.equal(lineName({ line: "unknown-line" }), "unknown-line");
});

// PQ2b: the wind's oval is an offset circle, brighter at midnight (kernel block sse.glow.oval_night_side).
test("the wind's oval sits toward midnight and is three times brighter there than at noon, its power kept", async () => {
  const { ringShare } = await import("../src/aurora.ts");
  const read = structuredClone(W("earth-handed").read);
  for (const o of read.aurora!.ovals) Object.assign(o, { night_shift_deg: 4.8, midnight_bias: 0.5 });
  const p = planAurora(read, W("earth-handed").world);
  assert.ok(p.layers.every((l) => Math.abs((l.night_shift_rad! * 180) / Math.PI - 4.8) < 1e-9 && l.midnight_bias === 0.5), "every line carries the kernel's night side");
  assert.match(p.note, /toward midnight/);
  assert.match(p.note, /3 times brighter at midnight/);
  // The star on +x, the magnetic axis on z: midnight is −x. A layer at 20° from its centre, 6° wide.
  const layer = { colatitude_rad: (20 * Math.PI) / 180, width_rad: (6 * Math.PI) / 180, diffuse: false, night_shift_rad: (4.8 * Math.PI) / 180, midnight_bias: 0.5 };
  const at = (colatDeg: number, lonDeg: number) => {
    const c = (colatDeg * Math.PI) / 180;
    const l = (lonDeg * Math.PI) / 180;
    return [Math.sin(c) * Math.cos(l), Math.sin(c) * Math.sin(l), Math.cos(c)];
  };
  const share = (c: number, l: number) => ringShare(layer, [0, 0, 1], [1, 0, 0], at(c, l));
  // Brightest ring on the night side at 20 + 4.8° from the pole, on the day side at 20 − 4.8°.
  assert.ok(Math.abs(share(24.8, 180) - 1.5) < 1e-9, `midnight peak ${share(24.8, 180)}`);
  assert.ok(Math.abs(share(15.2, 0) - 0.5) < 1e-9, `noon peak ${share(15.2, 0)}`);
  assert.ok(share(20, 180) < share(24.8, 180), "the night ring is moved equatorward");
  // The south oval is the same shape round the other pole.
  assert.ok(Math.abs(ringShare(layer, [0, 0, 1], [1, 0, 0], at(180 - 24.8, 180)) - 1.5) < 1e-9);
  // No night side given: the old even ring round the pole.
  assert.ok(Math.abs(ringShare({ ...layer, night_shift_rad: 0, midnight_bias: 0 }, [0, 0, 1], [1, 0, 0], at(20, 180)) - 1) < 1e-12);
  // Power kept: 1 + b cos φ averages to one round the ring.
  let sum = 0;
  for (let k = 0; k < 360; k++) sum += 1 + 0.5 * Math.cos((k * Math.PI) / 180);
  assert.ok(Math.abs(sum / 360 - 1) < 1e-12);
});

// AU3: the light laid out in curtains (aurora-curtains.ts, the processor twin of gpu-aurora-march.ts).
test("curtains gather the oval's light and keep its amount, stand out near, and blur to an even band from far", async () => {
  const { auroraAlong, ovalLight, ovalsOf, midnightOf } = await import("../src/aurora-curtains.ts");
  const deg = Math.PI / 180;
  const layer = { colatitude_rad: 23 * deg, width_rad: 8.8 * deg, diffuse: false, curtains: { share: 0.4, width_rad: 0.02 * 8.8 * deg, count: 3 }, radius: 1 + 110 / 6371, thickness: 30 / 6371, rgb: [0, 1, 0] as [number, number, number] };
  const even = { ...layer, curtains: undefined as never };
  const axis = [0, 0, 1];
  const sun = [1, 0, 0];
  const mid = midnightOf(axis, sun);
  const [o] = ovalsOf([layer]).ovals;
  const [e] = ovalsOf([even]).ovals;
  const at = (c: number, l: number) => [Math.sin(c) * Math.cos(l), Math.sin(c) * Math.sin(l), Math.cos(c)];
  const over = (of: typeof o, seen: number) => {
    const all: number[] = [];
    let sum = 0;
    for (let l = 0; l < 360; l += 3) for (let c = 8; c < 38; c += 0.05) {
      const v = ovalLight(of!, axis, mid, at(c * deg, l * deg), seen);
      all.push(v);
      sum += v * Math.sin(c * deg);
    }
    return { sum, most: Math.max(...all) };
  };
  const near = over(o, 0);
  const far = over(o, 0.03);
  const flat = over(e, 0);
  assert.ok(Math.abs(near.sum / flat.sum - 1) < 0.1, `light kept: ${near.sum / flat.sum}`);
  assert.ok(Math.abs(far.sum / flat.sum - 1) < 0.1, `and kept from far: ${far.sum / flat.sum}`);
  assert.ok(near.most > 6 * flat.most, `curtains stand out: ${near.most} over ${flat.most}`);
  assert.ok(far.most < 0.4 * near.most, `and blur from far: ${far.most} against ${near.most}`);
  // Straight down through the layer a look gathers its face-on light, whatever its depth.
  const p = at(23 * deg, 180 * deg);
  const down = auroraAlong([even], axis, sun, p.map((x) => x * 1.2), p.map((x) => -x));
  assert.ok(Math.abs(down[1] - 1) < 0.06, `face-on light ${down}`);
  // Nothing through the world, and nothing by day.
  assert.ok(auroraAlong([even], axis, sun, [0, 0, -3], [0, 0, 1])[1] < 1e-6);
  const noon = at(23 * deg, 0);
  assert.equal(auroraAlong([even], axis, sun, noon.map((x) => x * 1.2), noon.map((x) => -x))[1], 0);
});

test("a camera keeps the colour of faint light, an eye loses it, and both keep its brightness", () => {
  const p = plan("earth-handed");
  const lum = (x: [number, number, number]) => 0.2126 * x[0] + 0.7152 * x[1] + 0.0722 * x[2];
  const sat = (x: [number, number, number]) => (Math.max(...x) - Math.min(...x)) / Math.max(...x);
  const camera = exposeAurora(p, 6.371e6, "camera", 6, SUN_LUX)!;
  const eye = exposeAurora(p, 6.371e6, "eye", 6, SUN_LUX)!;
  assert.equal(camera.lift, 1);
  assert.ok(Math.abs(lum(camera.layers[0]!.rgb) / lum(eye.layers[0]!.rgb) - 1) < 1e-9);
  assert.ok(sat(camera.layers[0]!.rgb) > sat(eye.layers[0]!.rgb));
  assert.deepEqual(camera.layers[0]!.rgb.map((x) => x / camera.layers[0]!.rgb[1]), p.layers[0]!.rgb.map((x) => x / p.layers[0]!.rgb[1]));
});

test("the shells add light and never cover: a clear canvas stays clear round the globe", async () => {
  const { makeAurora } = await import("../src/gpu-aurora.ts");
  const { OneFactor, ZeroFactor } = await import("three");
  const a = makeAurora();
  assert.ok(a.group.children.length > 0);
  for (const m of a.group.children) {
    const mat = (m as unknown as { material: { blendSrc: number; blendDst: number; blendSrcAlpha: number; blendDstAlpha: number } }).material;
    assert.deepEqual([mat.blendSrc, mat.blendDst, mat.blendSrcAlpha, mat.blendDstAlpha], [OneFactor, OneFactor, ZeroFactor, OneFactor]);
  }
  a.dispose();
});

test("a look from the ground takes enough steps that where they fall does not show", async () => {
  const { auroraAlong, SKY_STEPS } = await import("../src/aurora-curtains.ts");
  // Earth in the storm of 4 August 2026 from 57° N, 98° W: the real card drew a hatch here at 48 steps.
  const oval = { colatitude_rad: 0.5028, width_rad: 0.18816, diffuse: false, night_shift_rad: 0.10056, midnight_bias: 0.5, curtains: { share: 0.3426, width_rad: 0.003763, count: 3, contrast: 1 } };
  const layers = [
    { ...oval, radius: 1.0173442, thickness: 0.0038612, rgb: [5.29e-9, 2.365e-8, 0] },
    { ...oval, radius: 1.031663, thickness: 0.0339468, rgb: [2.33e-10, 0, 0] },
  ] as Parameters<typeof auroraAlong>[0];
  const axis = [0.16088, 0.5563661, 0.8152136];
  const sun = [0, Math.cos(1.2217), -Math.sin(1.2217)];
  const D = Math.PI / 180;
  let worst = 0;
  for (const el of [35, 42, 50, 62])
    for (const az of [-30, -10, 0, 10, 20, 30]) {
      const d = [Math.sin(az * D) * Math.cos(el * D), Math.cos(az * D) * Math.cos(el * D), Math.sin(el * D)];
      const g = [0.06, 0.19, 0.31, 0.44, 0.56, 0.69, 0.81, 0.94].map((at) => auroraAlong(layers, axis, sun, [0, 0, 1], d, SKY_STEPS, at)[1]);
      const mean = g.reduce((a, b) => a + b) / g.length;
      assert.ok(mean > 0, `light at ${el}°, ${az}°`);
      worst = Math.max(worst, (Math.max(...g) - Math.min(...g)) / mean);
    }
  assert.ok(worst < 0.01, `the sum moves by ${(100 * worst).toFixed(1)} % with where its steps fall`);
});

test("no curtain hangs farther from its oval than the picture looks for one", async () => {
  const { FOLDS, REACH, ovalLight } = await import("../src/aurora-curtains.ts");
  assert.ok(FOLDS.length > 0);
  const o = { colatitude: 0.5, width: 0.19, diffuse: false, shift: 0, bias: 0, share: 1, curtain: 0.004, count: 4, contrast: 12, lines: [] };
  let inside = 0;
  for (let i = 0; i < 40000; i++) {
    const c = 0.2 + 0.6 * ((i * 0.6180339887) % 1);
    const a = i * 0.0137;
    const light = ovalLight(o, [0, 0, 1], [0, 0, 0], [Math.sin(c) * Math.cos(a), Math.sin(c) * Math.sin(a), Math.cos(c)]);
    if (Math.abs(c - o.colatitude) > REACH * o.width + 3 * o.curtain) assert.ok(light < 1e-6, `${light} at ${c}`);
    else inside = Math.max(inside, light);
  }
  assert.ok(inside > 1);
});

test("AU4: the tilted axis leans toward the longitude the world's record gives, and only says so when it gives none", () => {
  const e = W("earth-handed");
  const read = { ...e.read, field: null } as unknown as Read;
  const at = planAurora(read, { ...e.world, tilt_deg: 47, tilt_longitude_deg: -122 });
  const D = Math.PI / 180;
  const want = [Math.sin(47 * D) * Math.cos(-122 * D), Math.sin(47 * D) * Math.sin(-122 * D), Math.cos(47 * D)];
  at.axis.forEach((x, i) => assert.ok(Math.abs(x - want[i]!) < 1e-12, `${at.axis} against ${want}`));
  assert.ok(!at.caveats.some((c) => /longitude is not published/.test(c)));
  assert.ok(planAurora(read, { ...e.world, tilt_deg: 47 }).caveats.some((c) => /longitude is not published/.test(c)));
});

test("AU4: an aurora lights the ground under it by the light its sky holds, and not by day nor far from the oval", async () => {
  const { auroraAlong } = await import("../src/aurora-curtains.ts");
  const w = { ...W("earth-handed").world, tilt_deg: 0 };
  const p = planAurora(W("earth-handed").read, w);
  const lat = 90 - (p.layers[0]!.colatitude_rad * 180) / Math.PI;
  const a = auroraSky(p, w.radius_m, { lat_deg: lat, lon_deg: 0 }, "camera", SUN_LUX, 1)!;
  const night = [0, 0, -1];
  // The whole sky's light on level ground, each look's own glow by the cosine.
  let whole = 0;
  const n = 24;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < 2 * n; j++) {
      const z = Math.sqrt((i + 0.5) / n);
      const az = ((j + 0.5) / (2 * n)) * 2 * Math.PI;
      const s = Math.sqrt(1 - z * z);
      whole += (auroraAlong(a.layers, a.axis, night, [0, 0, 1], [s * Math.cos(az), s * Math.sin(az), z], 24)[1] * Math.PI) / (2 * n * n);
    }
  const sheet = auroraOnGround(a, night)[1];
  assert.ok(whole > 0 && Math.abs(sheet / whole - 1) < 0.2, `${sheet} against the sky's own ${whole}`);
  assert.deepEqual(auroraOnGround(a, [0, 0, 1]), [0, 0, 0], "none by day");
  const far = 30 * (Math.PI / 180);
  assert.ok(auroraOnGround(a, night, [0, -Math.sin(far), Math.cos(far)])[1] < 1e-3 * sheet, "none far toward the equator");
});

test("from space the ovals go round with the world: a field's lean keeps its longitude as the ground turns (AU4)", async () => {
  const { auroraTurn } = await import("../src/gpu-aurora.ts");
  const { Vector3 } = await import("three");
  const day = (a: number) => [[Math.cos(a), Math.sin(a), 0], [-Math.sin(a), Math.cos(a), 0], [0, 0, 1]];
  for (const a of [0, 1, 3]) {
    // A lean toward longitude 0, which the turn has carried to the angle a.
    const at = new Vector3(0.6, 0, 0.8).applyMatrix4(auroraTurn({ rel: [0, 0, -5], radius: 2, frame: day(a) }, [0, 0, 1]));
    const want = [1.2 * Math.cos(a), 1.2 * Math.sin(a), 1.6 - 5];
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(at.getComponent(i) - want[i]!) < 1e-9, `${a}: ${at.toArray()}`);
  }
  const pole = new Vector3(0, 0, 1).applyMatrix4(auroraTurn({ rel: [0, 0, 0], radius: 1 }, [0, 1, 0]));
  assert.ok(Math.abs(pole.y - 1) < 1e-9, "without axes of its own, by its pole");
});

test("no two curtains share the gaps in their rays, and rays never die out along one (AU4)", async () => {
  const { uneven, GROUPED, RAYS, SALT } = await import("../src/aurora-curtains.ts");
  const run = (salt: number) => Array.from({ length: 400 }, (_, i) => uneven(i / 400, 300, salt));
  const same = (a: number[], b: number[]) => a.reduce((n, x, i) => n + (Math.abs(x - b[i]!) < 0.05 ? 1 : 0), 0) / a.length;
  assert.ok(same(run(SALT.curtain), run(2 * SALT.curtain)) < 0.15);
  assert.ok(same(run(SALT.curtain + SALT.size), run(SALT.curtain + 2 * SALT.size)) < 0.15);
  assert.equal(uneven(0, 300, 5), uneven(1 - 1e-15, 300, 5), "the last meets the first");
  assert.ok(GROUPED.least * Math.max(...RAYS.map((w) => w.a)) > 0.3);
});
