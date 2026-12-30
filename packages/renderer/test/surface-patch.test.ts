// SL1: the ground round a landing site and the light over it. The local frame is orthonormal and centred on the
// site; the level arithmetic matches the kernel's `level_for`; the curve and the horizon are the true ones; the
// flown track ends on the site; the sky's single scattering behaves as Rayleigh's does (blue overhead, a reddened
// sun low down, nothing with no air).
import { test } from "node:test";
import assert from "node:assert/strict";
import { airMass, curveDrop, descentTrack, floorFromRefusal, flownEyeZ, groundColours, groundMesh, horizonDistance, levelFor, localToDir, siteFrame, skyIrradiance, skyRadiance, sunDirection, sunSeenFrom, sunTransmittance } from "../src/index.ts";

const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const EARTH_R = 6.371e6;

test("the site's frame is orthonormal and a point at the origin is the site's own direction", () => {
  for (const [lat, lon] of [[0, 0], [45, 30], [-70, -150], [89, 10]] as const) {
    const f = siteFrame(lat, lon);
    const dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    near(dot(f.up, f.up), 1, 1e-12, "up");
    near(dot(f.east, f.north), 0, 1e-12, "east·north");
    near(dot(f.up, f.east), 0, 1e-12, "up·east");
    assert.ok(f.north[2] >= 0, "north leans to the pole");
    const d = localToDir(f, 0, 0, EARTH_R);
    near(dot(d, f.up), 1, 1e-12, "origin");
    // 1 km east is 1/R radians away.
    const e = localToDir(f, 1000, 0, EARTH_R);
    near(Math.acos(Math.min(1, dot(e, f.up))) * EARTH_R, 1000, 0.01, "1 km east");
  }
});

test("levels as the kernel counts them; a refusal's floor is read back", () => {
  // Earth's level-0 tiles: 256 samples at 39.1 km; the 100 m floor is level 9 (76 m), as the kernel says.
  assert.equal(levelFor((EARTH_R * Math.PI) / 2 / 256, 100), 9);
  assert.equal(levelFor((1.7374e6 * Math.PI) / 2 / 256, 100), 7);
  assert.equal(floorFromRefusal("BelowFactFloor { level: 12, floor_level: 9 }"), 9);
  assert.equal(floorFromRefusal("Withheld { state: Scanned, max_level: Some(0) }"), 0);
  assert.equal(floorFromRefusal("bad tile key"), null);
});

test("the curve and the horizon are the world's own", () => {
  near(horizonDistance(1.7, EARTH_R), 4654, 2, "an eye at 1.7 m sees 4.65 km on Earth");
  near(horizonDistance(1.7, 1.7374e6), 2430, 2, "and 2.43 km on the Moon");
  near(curveDrop(5000, EARTH_R), (5000 * 5000) / (2 * EARTH_R), 1e-3, "the drop at 5 km");
  const m = groundMesh("t", 5, 10000, 0, EARTH_R, () => ({ z: 0, cover: 0, material: 0, albedo: 0.3, depth: 0 }));
  // The corner of a flat patch sits below the centre by the curve.
  near(m.positions[2]!, -curveDrop(Math.hypot(10000, 10000), EARTH_R), 1e-3, "corner drop");
  near(m.positions[(2 * 5 + 2) * 3 + 2]!, 0, 1e-9, "centre on the datum");
  assert.equal(m.indices.length, 4 * 4 * 6);
  const holed = groundMesh("h", 5, 10000, 5000, EARTH_R, () => ({ z: 0, cover: 0, material: 0, albedo: 0.3, depth: 0 }));
  assert.equal(holed.indices.length, (16 - 4) * 6, "the four inner cells are left to the finer ring");
});

// Pure water's optics at 650, 550 and 450 nm as the kernel works them out from the sheet (sea.rs `optics`: Pope and Fry
// 1997 absorption, Morel and Prieur 1977 backscatter, R = 0.33 b_b / (a + b_b)).
const WATER = { liquid: "water", absorb_per_m: [0.36, 0.0547, 0.0081], deep_rgb: [0.000335, 0.00447, 0.0588], refractive_index: 1.335 };

test("a point's reflectance is the kernel's albedo; a sea reads as its own liquid", () => {
  const rock = groundColours({ z: 100, cover: 0, material: 0, albedo: 0.2, depth: 0 });
  const lum = 0.2126 * rock.albedo[0] + 0.7152 * rock.albedo[1] + 0.0722 * rock.albedo[2];
  near(lum, 0.2, 0.01, "luminance is the albedo");
  const sea = groundColours({ z: 0, cover: 1, material: 0, albedo: 0.06, depth: 500, liquid: WATER });
  assert.ok(sea.chart[2] > sea.chart[0] && sea.albedo[2] > 3 * sea.albedo[0], "deep water is blue, from water's own optics");
  near(sea.albedo[2], 0.02 + 0.98 * 0.0588, 0.002, "its reflectance: the surface's (Fresnel, n 1.335) and the deep water's");
  // Shallow water shows its floor through it.
  const shallow = groundColours({ z: 0, cover: 1, material: 0, albedo: 0.06, depth: 0.5, liquid: WATER });
  assert.ok(shallow.albedo[0] > 3 * sea.albedo[0], "the floor's red shows through half a metre");
});

test("a liquid the sheet has no optics for is drawn clear, never blue (Alex 6 Dec, 'Liquid may not be blue!')", () => {
  for (const cover of [1, 3]) {
    const sea = groundColours({ z: 0, cover, material: 0, albedo: 0.06, depth: 500 });
    const floor = groundColours({ z: 0, cover: 0, material: 0, albedo: 0.06, depth: 0 });
    assert.deepEqual(sea.chart.map((v) => Math.round(v * 50)), floor.chart.map((v) => Math.round(v * 50)), `cover ${cover}: the floor's own hue`);
    assert.ok(!(sea.chart[2] > sea.chart[0] + 0.05), `cover ${cover}: not blue`);
  }
});

test("the flown eye comes down onto the drawn ground, never inside it (Kala Patthar, 15 Dec)", () => {
  // The kernel's ground at the site 5552 m, the drawn ground 5569 m: the track's last point (the kernel's ground + 4 m)
  // ends 4 m over the drawn ground, and no point of the way down is under it.
  assert.equal(flownEyeZ(5556, 5552, 5569, 5569), 5573);
  for (let z = 5556; z < 7000; z += 37) assert.ok(flownEyeZ(z, 5552, 5569, 5569) >= 5569 + 3, `at ${z}`);
  assert.equal(flownEyeZ(9000, 5552, 5569, 6200), 9017, "high up the lift alone");
  assert.equal(flownEyeZ(6000, 5552, 5569, 6100), 6103, "over a drawn ridge, kept clear of it");
  assert.equal(flownEyeZ(6000, 5552, Number.NaN, Number.NaN), 6000, "nothing drawn: the kernel's track");
});

test("the star seen past the ground: whole over a plain, gone behind a ridge, rising into sight on its line", () => {
  const r = 0.0047;
  const deg = Math.PI / 180;
  const sunAt = (elev: number): [number, number, number] => [Math.cos(elev), 0, Math.sin(elev)];
  const plain = () => 0;
  // A ridge 1 km above the eye's ground, 5 km east: 11.3 degrees up from an eye on the ground.
  const ridge = (x: number) => (x > 4800 && x < 5200 ? 1000 : 0);
  const eye: [number, number, number] = [0, 0, 0];
  assert.equal(sunSeenFrom([0, 0, 2], sunAt(5 * deg), r, EARTH_R, 120e3, plain), 1, "over a plain");
  assert.equal(sunSeenFrom(eye, sunAt(5 * deg), r, EARTH_R, 120e3, ridge), 0, "behind the ridge");
  assert.equal(sunSeenFrom(eye, sunAt(20 * deg), r, EARTH_R, 120e3, ridge), 1, "above it");
  // Raised through the ridge's line, the disc comes into sight steadily, over its own width, at the ridge's angle.
  let last = 0;
  let first = Number.NaN;
  for (let e = 10 * deg; e < 13 * deg; e += 0.0002) {
    const v = sunSeenFrom(eye, sunAt(e), r, EARTH_R, 120e3, ridge);
    assert.ok(v >= last, `seen share never falls as the star rises (${v} after ${last} at ${e / deg} degrees)`);
    if (v > 0 && v < 1 && Number.isNaN(first)) first = e;
    last = v;
  }
  assert.ok(first > Math.atan2(1000, 5200) - 2 * r && first < Math.atan2(1000, 4800) + r, `comes into sight at the ridge's line (${first / deg} degrees)`);
  const behind: [number, number, number] = [-Math.cos(5 * deg), 0, Math.sin(5 * deg)];
  assert.equal(sunSeenFrom(eye, behind, r, EARTH_R, 120e3, ridge), 1, "a ridge behind the eye hides nothing");
  assert.equal(sunSeenFrom(eye, sunAt(-5 * deg), r, EARTH_R, 120e3, plain), 0, "below the horizon");
});

test("the flown track ends on the site and starts back along the way in", () => {
  const tel = [0, 1, 2, 3].map((i) => ({ t_s: i * 10, altitude_m: 30000 - i * 10000, speed_m_s: 100, vertical_m_s: -10, downrange_km: i * 50, decel_g: 0, heat_w_cm2: 0, phase: "entry", thrust: 0 }));
  const tr = descentTrack(tel, -200, EARTH_R, 90);
  const end = tr[tr.length - 1]!;
  near(end.x, 0, 1e-6, "x");
  near(end.y, 0, 1e-6, "y");
  near(end.z, -200, 1e-6, "on the ground");
  assert.ok(tr[0]!.x < -149000 && Math.abs(tr[0]!.y) < 1e-6, "from the west");
  near(tr[0]!.to_go_km, 150, 1e-9, "150 km to go");
  // 30 km up and 150 km back: below the level plane by about the curve's drop.
  near(tr[0]!.z, -200 + 30000 - curveDrop(150000, EARTH_R), 40, "height on the curve");
});

test("the sky: blue overhead, a reddened sun low down, black with no air", () => {
  // Earth's Rayleigh optical depths at 680, 550 and 440 nm, and its 8 km scale height.
  const tau = [0.045, 0.097, 0.236];
  const H = 8000;
  near(airMass(1, EARTH_R, H), 1, 1e-3, "air mass overhead");
  near(airMass(0, EARTH_R, H), Math.sqrt((2 * EARTH_R) / H + 1), 1e-9, "air mass at the horizon, the shell's sqrt(2R/H + 1)");
  near(airMass(0, EARTH_R, H), 38.1, 2, "within 5% of Kasten and Young's 38.1 for the real air");
  const zen = tau.map((t) => skyRadiance(t, 1, Math.cos((30 * Math.PI) / 180), Math.cos((30 * Math.PI) / 180), EARTH_R, H));
  assert.ok(zen[2]! > zen[1]! && zen[1]! > zen[0]!, `blue overhead: ${zen}`);
  const high = tau.map((t) => sunTransmittance(t, 0.9, EARTH_R, H));
  const low = tau.map((t) => sunTransmittance(t, 0.02, EARTH_R, H));
  assert.ok(low[0]! / low[2]! > 2 * (high[0]! / high[2]!), "the low sun is reddened");
  assert.equal(skyRadiance(0, 1, 0.5, 0.5, EARTH_R, H), 0);
  assert.equal(skyIrradiance(0, 0.5, EARTH_R, H), 0);
  assert.ok(skyIrradiance(0.236, 0.8, EARTH_R, H) > skyIrradiance(0.045, 0.8, EARTH_R, H), "more blue sky light than red");
});

test("the sun: overhead at noon on the equator at the equinox, low in the south at 60° N, west after noon", () => {
  const s = sunDirection(0, 0, 0);
  near(s[2], 1, 1e-12, "overhead");
  const n = sunDirection(60, 0, 0);
  near(Math.asin(n[2]) * (180 / Math.PI), 30, 1e-9, "30° up");
  assert.ok(n[1] < 0, "in the south");
  assert.ok(sunDirection(20, 45, 0)[0] < 0, "west in the afternoon");
});

test("the flown descent plays at a steady apparent motion of the ground", async () => {
  const { playbackKeys } = await import("../src/index.ts");
  // A fast pass high up then a slow fall low down: the low part gets most of the playback, though it is short.
  const tr = [
    { x: -100000, y: 0, z: 20000 },
    { x: -50000, y: 0, z: 15000 },
    { x: 0, y: 0, z: 1000 },
    { x: 0, y: 0, z: 100 },
    { x: 0, y: 0, z: 0 },
  ];
  const k = playbackKeys(tr, 0);
  assert.equal(k[0], 0);
  assert.equal(k[k.length - 1], 1);
  for (let i = 1; i < k.length; i++) assert.ok(k[i]! > k[i - 1]!, "steadily on");
  assert.ok(k[4]! - k[2]! > 0.1, `the last kilometre gets a fair share: ${k}`);
  assert.ok(k[1]! < 0.1, `50 km high up passes quickly: ${k}`);
});

test("RW16a: on a lump the ground lies on the lump, the same one the globe draws; without one it is the tiles alone", async () => {
  const { patchKeys, readPatch, smallBodyShape } = await import("../src/index.ts");
  const { heightAt } = await import("../src/surface-patch.ts");
  const R = 11_100;
  const S = 16;
  const flat = (key: { face: number; level: number; x: number; y: number }) => ({ address: "phobos", key, samples: S, spacing_m: (R * Math.PI) / 2 / S, epoch_myr: 0, elevation_dm: new Array(S * S).fill(0), material: new Array(S * S).fill(1), cover: new Array(S * S).fill(0), albedo: new Array(S * S).fill(70), slope_ddeg: new Array(S * S).fill(0), surface_age_myr: new Array(S * S).fill(0), pending: [], hash: `${key.face}` });
  const half = 3000;
  const tiles = patchKeys(10, 20, half, 0, R, S).map(flat);
  const round = readPatch(tiles, 10, 20, R, half, 33);
  assert.ok(round.height_m.every((h) => h === 0), "flat tiles, no lump: flat ground");
  // A 27 × 22 × 18 km figure, Phobos-like.
  const figure = { kind: "irregular", axes_m: [13_500, 11_000, 9_000] as [number, number, number], lobes: [], relief: 0.08 };
  const shape = smallBodyShape(figure, "u:sol/sys:0/body:3/moon:0");
  const lumpy = readPatch(tiles, 10, 20, R, half, 33, 0, shape.mean);
  const f = siteFrame(10, 20);
  for (const [x, y] of [[0, 0], [2500, -1500], [-3000, 3000]] as const) {
    const want = (shape.mean(localToDir(f, x, y, R)) - 1) * R;
    near(heightAt(lumpy, x, y), want, 1, `ground at ${x}, ${y} is the lump's radius less the mean`);
  }
  const span = Math.max(...lumpy.height_m) - Math.min(...lumpy.height_m);
  assert.ok(span > 50, `the lump shapes the ground across 6 km: ${span.toFixed(0)} m`);
});

test("only liquids and sea ice are drawn wet", async () => {
  const { wetCover } = await import("../src/surface-patch.ts");
  assert.equal(wetCover(0, 0), false);
  assert.equal(wetCover(1, 0), true, "water, even at its shore");
  assert.equal(wetCover(3, 2), true, "hydrocarbon");
  assert.equal(wetCover(4, 0), false, "ice on land is ground");
  assert.equal(wetCover(4, 3), true, "sea ice floats on the sea");
});

test("L7j: a lake high on land lies flat at its own level over its bed, and is no sea", async () => {
  const { patchKeys, readPatch, patchHasSea } = await import("../src/index.ts");
  const { patchPoint, groundMesh, wetOnly } = await import("../src/surface-patch.ts");
  const R = 6e6;
  const S = 64;
  // A bowl's floor from 1,000 m up, its water standing at 1,040 m, on the level whose samples are about 2 km apart.
  const level = 6;
  const spacing = (R * Math.PI) / 2 / 2 ** level / S;
  const half = 60 * spacing;
  const bowl = (key: { face: number; level: number; x: number; y: number }) => {
    const elevation_dm = Array.from({ length: S * S }, (_, q) => 10_000 + 20 * (((q % S) * 7 + Math.floor(q / S) * 3) % 40));
    const lake_dm = elevation_dm.map((e) => Math.max(0, 10_400 - e));
    return { address: "w", key, samples: S, spacing_m: spacing, epoch_myr: 0, elevation_dm, lake_dm, material: new Array(S * S).fill(1), cover: lake_dm.map((d) => (d > 0 ? 1 : 0)), albedo: new Array(S * S).fill(70), slope_ddeg: new Array(S * S).fill(0), surface_age_myr: new Array(S * S).fill(0), pending: [], hash: `${key.face}/${key.x}/${key.y}` };
  };
  const p = readPatch(patchKeys(10, 20, half, level, R, S).map(bowl) as never, 10, 20, R, half, 121);
  assert.equal(p.missing, 0);
  let [wet, deepest] = [0, 0];
  for (let k = 0; k < p.cover.length; k++) {
    if (!p.cover[k]) continue;
    wet++;
    deepest = Math.max(deepest, p.height_m[k]! - p.floor_m[k]!);
    assert.ok(p.height_m[k]! >= 1040 - 1e-3, `its water at ${p.height_m[k]}`);
    if (p.floor_m[k]! < 1040) assert.ok(Math.abs(p.height_m[k]! - 1040) < 0.01, `level: ${p.height_m[k]}`);
  }
  assert.ok(wet > 1000 && deepest > 20, `${wet} wet points, ${deepest} m deep`);
  assert.ok(!patchHasSea(p), "no tide on a lake");
  const sheet = wetOnly(groundMesh("sea", p.n, p.half_m, 0, 1e12, (x, y) => patchPoint(p, x, y)));
  assert.ok(sheet.indices.length > 0);
  // Without its lakes the same water is taken for the sea's and lies on its own bed.
  const old = readPatch(patchKeys(10, 20, half, level, R, S).map(bowl).map(({ lake_dm: _, ...t }) => t) as never, 10, 20, R, half, 121);
  assert.ok(old.cover.every((c, k) => !c || old.height_m[k] === old.floor_m[k]), "the fault this mends");
});
