// GU1 (ground up close design section 5): the sky at the ground on the shared sky tables, with the dust in the air at
// the site from the weather op. Nothing is typed per world: Mars's tan noon and blue sunset glow, Earth's blue, the
// Moon's black sky come out of the kernel's air optics, its aerosols and their grain size. The shader in
// gpu-surface.ts reads view tables that hold the march of ground-air.ts `scatterAlong` (checked against it below).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DataUtils } from "three";
import { airShapeOf } from "../src/air-luts.ts";
import { adaptedExposureIn, adaptedExposureView, airlessCaveExposure, airFromTables, horizonCosine, skyRow, VT_EL, sunLux, viewLooks, type ViewSample, airyG, cellNear, discRadiance, grainPhase, groundAir, hazeAt, heightAlong, holdDisc, faceDim, meanG, rayLength, scatterAlong, skyFromTables, skyOnGround, skyRadiance, sunThrough, viewTables, fewColours } from "../src/ground-air.ts";
import { glareLadder } from "../src/finish-glare.ts";
import { adaptedExposure } from "../src/night-sky.ts";
import { STRUCTURES } from "../src/ground-materials.ts";
import { albedoOfColour, readAirTiles, readTrueAir } from "../src/true-air.ts";
import type { WeatherCell } from "../src/weather.ts";
import { Session } from "../../ui-contract/src/session.ts";
import { gmSeat } from "../../ui-contract/src/seat.ts";
import { enterSol } from "../../ui-contract/src/sol.ts";
import { nodeKernel } from "../../ui-contract/test/node-kernel.ts";

const DUST: [number, number, number] = [0.75, 0.5, 0.3];
const dustAlbedo = DUST.map(albedoOfColour) as [number, number, number];
const sunAt = (deg: number): [number, number, number] => [Math.cos((deg * Math.PI) / 180), 0, Math.sin((deg * Math.PI) / 180)];
const sky = (ga: ReturnType<typeof groundAir>, sunDeg: number, d: number[]) => {
  const o = [0, 0, 0];
  const l = Math.hypot(d[0]!, d[1]!, d[2]!);
  skyRadiance(ga, 0, d.map((x) => x / l), sunAt(sunDeg), o);
  return o;
};

test("a star's disc keeps its light as it swells, and only one that fills the eye holds the exposure down", () => {
  for (const r of [0.08, 0.2, 0.6]) assert.ok(Math.abs(discRadiance(r) * Math.PI * Math.sin(r) ** 2 - 1) < 1e-9, "its light spread over its sky");
  assert.equal(discRadiance(0.0047), discRadiance(0.001), "a small one is held");
  // A white dwarf two astronomical units off: a tenth of a pixel wide or a fortieth, the light it is drawn with is the same.
  const drawnLight = (px: number) => discRadiance(3.1e-5, px) * Math.PI * Math.sin(px) ** 2;
  assert.ok(Math.abs(drawnLight(3.4e-4) / drawnLight(1.36e-3) - 1) < 1e-9, "a point's light does not hang on the size of the picture");
  assert.ok(drawnLight(1.36e-3) < 1e-3 * discRadiance(0.0047) * Math.PI * 0.0047 ** 2, "and its glare is far less than the Sun's");
  assert.ok(Math.abs(discRadiance(3.1e-5, 1.36e-3, 4e-4) * Math.PI * Math.sin(1.36e-3) ** 2 - 4e-4) < 1e-12, "never fainter than the brightest star of its night");
  assert.equal(holdDisc(8, discRadiance(0.0047), 0.0047), 8, "the Sun from Earth burns as in any picture");
  const L = discRadiance(0.29) * 0.4;
  assert.ok(Math.abs(holdDisc(2, L, 0.29) * L - 1.5) < 1e-9);
  assert.equal(holdDisc(0.1, L, 0.29), 0.1, "never opened up");
  assert.equal(holdDisc(80, L, 0.29), 20, "never more than two stops, or the ground is lost");
  assert.ok(Math.abs(12 * faceDim(12, 0.29) - 0.75) < 1e-9, "a face that fills the eye is drawn as from space");
  assert.equal(faceDim(12, 0.0047), 1, "the Sun from Earth is not");
  assert.equal(faceDim(0.5, 0.29), 1, "nor is one that already shows");
  const mid = holdDisc(2, L, 0.09);
  assert.ok(mid < 2 && mid > 1.5 / L, "in between, part of the way");
});

test("the Sun from Mercury shows its edge: the graphics card's glare stays within reach of the disc, so it sinks as it sets", () => {
  // The Sun over Mercury's horizon at perihelion, 1.7 degrees wide, on an airless world and the full glare (6 rungs), in a
  // picture 900 points high and 60 degrees up and down. Each rung is a Gaussian's blur of the disc.
  const r = 0.0151;
  const deg = (r * 180) / Math.PI;
  const px = 60 / 900;
  const whiteTo = (rungs: number, sun_z: number) => {
    const exposed = discRadiance(r) * adaptedExposure(6, { sun_z, sun_radius: r, tau_green: 0, radius_m: 2.44e6, scale_height_m: 8000 });
    const L = exposed * faceDim(exposed, r);
    assert.ok(L > 1, "the disc itself is still white");
    const at = (t: number) => glareLadder(px, rungs).reduce((s, k) => {
      const v = (k.sigma_px * px) ** 2 + (deg * deg) / 4;
      return s + (k.weight * L * deg * deg * Math.exp((-t * t) / (2 * v))) / (2 * v);
    }, 0);
    let w = deg;
    for (let t = deg; t < 15; t += 0.02) if (at(t) > 0.7) w = t;
    return w;
  };
  // It was white to 9 degrees as the Sun's middle set, ten times the disc, and the land in front of it was lost.
  for (const sun_z of [0.3, 0.01, 0, -0.01]) for (const rungs of [3, 6]) assert.ok(whiteTo(rungs, sun_z) < 1.2, `${rungs} rungs at ${sun_z}: white to ${whiteTo(rungs, sun_z)} degrees`);
  assert.equal(faceDim(1e5, 0.0047), 1, "the Sun from Earth is left to burn");
});

test("GU1 grains: blue's diffraction lobe is narrower than red's, and the mean asymmetry lands in Mars dust's measured range", () => {
  // Airy's lobe narrows with the size parameter: a 1.5 µm grain at 440 nm is more forward than at 680 nm.
  assert.ok(airyG(1.5e-6, 440e-9) > airyG(1.5e-6, 680e-9));
  assert.ok(airyG(10e-6, 550e-9) > 0.98 && airyG(0.3e-6, 550e-9) < 0.7);
  const p = grainPhase(1.5, dustAlbedo)!;
  assert.ok(p, "1.5 µm dust has a diffraction lobe");
  // Mars dust's asymmetry parameter, about 0.6 to 0.75 across the visible (Tomasko et al. 1999; Wolff et al. 2009).
  for (const c of [0, 1, 2]) assert.ok(meanG(p, c) > 0.6 && meanG(p, c) < 0.8, `g ${c}: ${meanG(p, c)}`);
  assert.ok(meanG(p, 2) > meanG(p, 0), "blue is thrown more forward than red");
  // Grains much smaller than the light (a photochemical smog) keep the one grey lobe.
  assert.equal(grainPhase(0.05, dustAlbedo), null);
  assert.equal(grainPhase(undefined, dustAlbedo), null);
});

test("GU1 geometry: heights along a ray keep their precision, and rays end at the ground or the top", () => {
  const R = 3.39e6;
  // Straight up: height is the distance; level: s²/2R.
  assert.ok(Math.abs(heightAlong(R, 0, 1, 1000) - 1000) < 1e-6);
  assert.ok(Math.abs(heightAlong(R, 0, 0, 100e3) - (100e3 * 100e3) / (2 * R)) < 5);
  const ga = groundAir({ beta: [1e-3, 2e-3, 4e-3], scale_height: 11e3 / R }, R);
  assert.ok(Math.abs(rayLength(ga, 0, 1) - (ga.luts.top - 1) * R) < 1);
  assert.ok(rayLength(ga, 100, -0.5) < 300, "looking down from 100 m meets the ground");
});

test("GU1 nearest cell: the site's own weather, not the world's mean", () => {
  const cell = (lat: number, lon: number, tau: number): WeatherCell => ({ lat_deg: lat, lon_deg: lon, layers: [], precip_kind: "none", precip_mm_day: 0, temp_offset_k: 0, lightning_km2_yr: 0, aerosols: tau ? [{ kind: "dust", optical_depth: tau, colour: DUST, particle_radius_um: 1.5 }] : [] });
  const tiles = [{ key: {}, n: 2, cells: [cell(0, 0, 0.5), cell(-20, 60, 3), cell(40, -120, 0)] }];
  assert.equal(cellNear(tiles, -18, 58)!.lon_deg, 60);
  const storm = hazeAt(tiles, -18, 58)!;
  assert.ok(Math.abs(storm.tau - 3) < 1e-9 && storm.phase, JSON.stringify(storm));
  assert.equal(hazeAt(tiles, 41, -119), undefined, "clear air where the cell is clear");
});

test("GU1 on the Solar System: Mars tan at noon with a blue glow round the setting sun, Earth blue, the Moon black", async () => {
  const text = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8");
  const k = nodeKernel();
  try {
    const packs = ["base-physics", "base-time", "base-reference"].map((p) => JSON.parse(text(`packs/${p}/pack.json`)));
    const s = await Session.open(k.client, gmSeat(), { id: "gu1", seed: "gu1" }, packs);
    const sys = "u:gu1/sys:sol";
    const addresses = await enterSol(s, sys);
    const worldAir = async (address: string, lat: number, lon: number) => {
      const shape = await readTrueAir(s as never, sys, address);
      assert.ok(typeof shape !== "string", `${address}: ${shape}`);
      const tiles = await readAirTiles(s as never, sys, address, { day: 0, n: 8 });
      assert.ok(tiles.ok, tiles.ok ? "" : tiles.message);
      const haze = hazeAt(tiles.tiles, lat, lon);
      return { shape, haze };
    };

    // Mars on day 0: no storm at the site, but the everyday dust of a dry thin-air world (the weather's background
    // row), with its grains' size, so the haze has the two-lobe phase.
    const mars = await worldAir(addresses.mars!, 4, 137);
    console.log(`Mars haze at the site: ${JSON.stringify(mars.haze)}`);
    assert.ok(mars.haze && mars.haze.tau >= 0.3 && mars.haze.tau < 2, `Mars has dust in its air between storms: ${JSON.stringify(mars.haze)}`);
    assert.ok(mars.haze.phase, "Mars's dust grains are sized, so they have a diffraction lobe");
    const R = 3.3895e6;
    const ga = groundAir({ ...mars.shape, haze: mars.haze }, R);
    const noon = sky(ga, 60, [0, 0, 1]);
    const away = sky(ga, 60, [-1, 0, 0.15]);
    const glow = sky(ga, 2, [1, 0, 0.1]);
    const wide = sky(ga, 2, [0.85, 0.48, 0.2]);
    console.log(`Mars: noon zenith ${noon.map((x) => x.toExponential(2))}; away ${away.map((x) => x.toExponential(2))}; sunset by the sun ${glow.map((x) => x.toExponential(2))}; 30° off ${wide.map((x) => x.toExponential(2))}`);
    assert.ok(noon[0]! > noon[1]! && noon[1]! > noon[2]!, `Mars's noon sky butterscotch, red over green over blue: ${noon}`);
    assert.ok(away[0]! > away[2]!, `and away from the sun: ${away}`);
    assert.ok(glow[2]! > glow[0]!, `blue round the setting sun: ${glow}`);
    assert.ok(wide[0]! > wide[2]!, `but tan further from it: ${wide}`);
    // Clean CO₂ alone would give a faint blue sky, about a hundred times dimmer: the dust makes Mars's day.
    const bare = groundAir(mars.shape, R);
    const clear = sky(bare, 60, [0, 0, 1]);
    assert.ok(clear[2]! > clear[0]! && noon[1]! > 20 * clear[1]!, `without the dust: ${clear}`);
    // The sun's light at the ground at noon: dimmed by the dust's depth over the air mass.
    const T = [0, 0, 0];
    sunThrough(ga, 0, Math.sin(Math.PI / 3), T);
    assert.ok(T[1]! > 0.4 && T[1]! < 0.8, `Mars noon sun through the dust: ${T}`);
    const E = [0, 0, 0];
    skyOnGround(ga, Math.sin(Math.PI / 3), 0, E);
    assert.ok(E[0]! > E[2]! && E[1]! > 0.1, `the sky lights the ground warm and strongly: ${E}`);

    // Earth: no dust at a temperate site on a calm day, but the thin everyday haze of a wet world (the weather's
    // everyday_haze row), so Rayleigh's blue overhead, whiter toward the horizon, and shade lit by a real sky.
    const earth = await worldAir(addresses.earth!, 45, 0);
    assert.ok(earth.haze && earth.haze.tau >= 0.04 && earth.haze.tau <= 0.5, `Earth's clear air holds its everyday haze (and spray where the wind blows): ${JSON.stringify(earth.haze)}`);
    const ge = groundAir({ ...earth.shape, ...(earth.haze ? { haze: earth.haze } : {}) }, 6.371e6);
    // The plain picture that stands in while True's shaders are built has the same air: tan on Mars, blue on Earth (UR7d).
    const [fm, fe] = [fewColours(ga, 2, [1, 0, 0], sunAt(50)), fewColours(ge, 2, [1, 0, 0], sunAt(50))];
    assert.ok(fm.low[0] > fm.low[2] && fm.ground[0] > fm.ground[2], `Mars's stand-in is not blue: ${fm.low} on ${fm.ground}`);
    assert.ok(fe.high[2] > fe.high[0] && fe.per_m.every((k) => k > 0), `Earth's is: ${fe.high}`);
    const ez = sky(ge, 60, [0, 0, 1]);
    console.log(`Earth: haze ${JSON.stringify(earth.haze)}; noon zenith ${ez.map((x) => x.toExponential(2))}`);
    assert.ok(ez[2]! > ez[1]! && ez[1]! > ez[0]!, `Earth's sky blue: ${ez}`);
    // Under a 16° sun the sky lights level ground at about 0.07 of the sunlight in green, not the bare gas's 0.044
    // that drew shade near black (measured clear skies send a third to a half of the light on the ground then).
    const low = Math.sin((16 * Math.PI) / 180);
    skyOnGround(ge, low, 0, E);
    assert.ok(E[1]! > 0.055, `the sky lights Earth's shade under a low sun: ${E}`);

    // The Moon: no air, so a black sky by day and sunlight unchanged.
    const moonShape = await readTrueAir(s as never, sys, addresses.moon!);
    const gm = groundAir(typeof moonShape === "string" ? null : moonShape, 1.737e6);
    assert.deepEqual(sky(gm, 60, [0, 0, 1]), [0, 0, 0]);
    sunThrough(gm, 0, 0.5, T);
    assert.deepEqual(T.map((x) => Math.round(x * 1000) / 1000), [1, 1, 1]);
  } finally {
    await k.close();
  }
});

test("GU1 tables are cheap enough to work out once per world and day", () => {
  const R = 3.39e6;
  const t0 = performance.now();
  const ga = groundAir({ ...airShapeOf({ rayleigh_m: [1.6e-7, 3.6e-7, 8.8e-7], scale_height_m: 11.1e3 }, R), haze: { tau: 0.5, albedo: dustAlbedo, g: 0.7, phase: grainPhase(1.5, dustAlbedo)! } }, R);
  const ms = performance.now() - t0;
  console.log(`groundAir: ${Math.round(ms)} ms`);
  // A soft target (speed plan): reported, never failed on, but a table that took seconds would be a bug.
  assert.ok(ms < 5000);
  // The eye opens up as the sun sinks, never the other way: a zenith sample of a dusty sky would swing with the
  // dust's forward lobe when the sun is overhead (seen in the browser: Mars at noon drawn darker than at dusk).
  const exp = [0.97, 0.85, 0.7, 0.4, 0.1, 0, -0.1].map((z) => adaptedExposureIn(ga, 6, z));
  for (let i = 1; i < exp.length; i++) assert.ok(exp[i]! >= exp[i - 1]!, `exposure by sun height: ${exp.map((x) => Math.round(x * 100) / 100)}`);
  assert.ok(exp[0]! > 4 && exp[0]! < 6, `noon near the day's exposure: ${exp[0]}`);
});

test("GU1 view tables: the sky and the air before far ground, looked up, match the march to a few per cent", () => {
  const R = 3.39e6;
  const ga = groundAir({ ...airShapeOf({ rayleigh_m: [1.6e-7, 3.6e-7, 8.8e-7], scale_height_m: 11.1e3 }, R), haze: { tau: 0.5, albedo: dustAlbedo, g: 0.7, phase: grainPhase(1.5, dustAlbedo)! } }, R);
  const t0 = performance.now();
  for (const [sunDeg, z0] of [[50, 2], [8, 2], [2, 300], [-3, 2], [-10, 2]] as const) {
    const sun = sunAt(sunDeg);
    const vt = viewTables(ga, z0, sun[2]);
    // Read through half floats, as the shader's textures hold them.
    for (const t of [vt.gas, vt.grain, vt.multi, vt.depth]) for (let i = 0; i < t.length; i++) t[i] = DataUtils.fromHalfFloat(DataUtils.toHalfFloat(t[i]!));
    const lk = [0, 0, 0];
    const mr = [0, 0, 0];
    const tl = [0, 0, 0];
    const tm = [0, 0, 0];
    for (const [az, el] of [[0, 30], [0, 3], [5, 6], [40, 1], [90, 10], [180, 0.5], [130, 60], [10, Math.max(0.5, sunDeg + 2)]]) {
      const a = (az * Math.PI) / 180;
      const e = (el * Math.PI) / 180;
      const d = [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)];
      skyFromTables(ga, vt, d, sun, lk);
      skyRadiance(ga, z0, d, sun, mr, 64);
      for (const c of [0, 1, 2]) assert.ok(Math.abs(lk[c]! - mr[c]!) <= 0.06 * mr[c]! + 1e-7, `sky sun ${sunDeg}°, az ${az} el ${el}, colour ${c}: ${lk[c]} vs ${mr[c]}`);
      // Ground a little below the line of sight, from 30 m to 40 km away.
      const dg = [Math.cos(a), Math.sin(a), -0.01];
      const l = Math.hypot(dg[0]!, dg[1]!, dg[2]!);
      const dn = dg.map((x) => x / l);
      for (const dist of [30, 400, 3000, 12e3, 40e3]) {
        airFromTables(ga, vt, dn, sun, dist, lk, tl);
        scatterAlong(ga, z0, dn, sun, dist, mr, 64, tm);
        for (const c of [0, 1, 2]) {
          assert.ok(Math.abs(lk[c]! - mr[c]!) <= 0.06 * mr[c]! + 1e-7, `air sun ${sunDeg}°, az ${az}, ${dist} m, colour ${c}: ${lk[c]} vs ${mr[c]}`);
          assert.ok(Math.abs(tl[c]! - tm[c]!) <= 0.01, `through sun ${sunDeg}°, ${dist} m, colour ${c}: ${tl[c]} vs ${tm[c]}`);
        }
      }
    }
  }
  console.log(`viewTables: ${Math.round((performance.now() - t0) / 5)} ms each`);
  // Half floats hold the tables on any world: their largest entries sit near 1, from Mars's dust to an exosphere-thin
  // gas 10⁴ times thinner than Mars's.
  const thin = groundAir(airShapeOf({ rayleigh_m: [1.6e-11, 3.6e-11, 8.8e-11], scale_height_m: 20e3 }, 1.2e6), 1.2e6);
  for (const g of [ga, thin]) {
    const vt = viewTables(g, 2, 0.5);
    for (const t of [vt.gas, vt.multi, vt.depth]) {
      let top = 0;
      for (let i = 0; i < t.length; i += 4) top = Math.max(top, t[i]!, t[i + 1]!, t[i + 2]!);
      assert.ok(top > 0.01 && top < 10, `largest entry ${top}`);
    }
  }
});

test("the sky is read down to the ground's own horizon from any height, and never from a row that ends on the ground", () => {
  const R = 6.4e6;
  for (const z0 of [0, 0.5, 2, 300, 3e3, 3e4, 1e5]) {
    const [mu, row] = [horizonCosine(R, z0), skyRow(R, z0)];
    const x = (m: number) => Math.sign(m) * Math.sqrt(Math.abs(m));
    assert.ok(row > mu && x(row) - x(mu) <= 2 / (VT_EL - 1) + 1e-9, `${z0} m: ${row} over ${mu}`);
  }
  assert.ok(skyRow(R, 3e4) < -0.05, "from 30 km the sky goes on five degrees past the level line");
});

test("the sky below a level horizon, where the ground drops away, is the horizon's air and never a black band", () => {
  const R = 3.39e6;
  const ga = groundAir({ ...airShapeOf({ rayleigh_m: [1.6e-7, 3.6e-7, 8.8e-7], scale_height_m: 11.1e3 }, R), haze: { tau: 0.5, albedo: dustAlbedo, g: 0.7, phase: grainPhase(1.5, dustAlbedo)! } }, R);
  const sun = sunAt(8);
  const at = (el: number, z0: number): number => {
    const e = (el * Math.PI) / 180;
    const out = [0, 0, 0];
    skyFromTables(ga, viewTables(ga, z0, sun[2]), [0, Math.cos(e), Math.sin(e)], sun, out);
    return out[1]!;
  };
  // On the smooth world's own level (a canyon floor is below it, and reads the same row), and from three kilometres up.
  for (const z0 of [0, 3000])
    for (const el of [-0.2, -2, -6]) {
      const share = at(el, z0) / at(0.3, z0);
      assert.ok(share > 0.7 && share < 1.5, `${el}° from ${z0} m: ${share.toFixed(3)} of the light just above the horizon`);
    }
});

test("GU1 eye: what is in view, as the sun sinks, never draws brighter than at noon", () => {
  const R = 3.39e6;
  const ga = groundAir({ ...airShapeOf({ rayleigh_m: [1.6e-7, 3.6e-7, 8.8e-7], scale_height_m: 11.1e3 }, R), haze: { tau: 0.5, albedo: dustAlbedo, g: 0.7, phase: grainPhase(1.5, dustAlbedo)! } }, R);
  const lux = sunLux(1, 2.279e11, 5772);
  assert.ok(lux > 5e4 && lux < 6.5e4, `sunlight at Mars ${lux} lx`);
  // Views facing the sun's bearing (+x): level ground at the feet, the horizon with sky above, and a slope tilted 30°
  // toward the sun (the shots that drew dusk brighter than noon on the RTX 4070).
  const tilt = (30 * Math.PI) / 180;
  const views: Record<string, ViewSample[]> = {
    feet: [],
    horizon: [],
    slope: [],
  };
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 4; j++) {
      const az = ((i - 2.5) * 10 * Math.PI) / 180;
      const elFeet = ((-60 + j * 8) * Math.PI) / 180;
      const elHor = ((-12 + j * 8) * Math.PI) / 180;
      const dir = (el: number) => [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)];
      const dF = dir(elFeet);
      views.feet!.push({ d: dF, hit: { dist_m: 1.7 / -dF[2]!, z_m: 0, n: [0, 0, 1], albedo: 0.25 } });
      views.slope!.push({ d: dF, hit: { dist_m: 1.7 / -dF[2]!, z_m: 0, n: [Math.sin(tilt), 0, Math.cos(tilt)], albedo: 0.25 } });
      const dH = dir(elHor);
      views.horizon!.push({ d: dH, hit: dH[2]! < 0 ? { dist_m: 1.7 / -dH[2]!, z_m: 0, n: [0, 0, 1], albedo: 0.25 } : null });
    }
  }
  // What the ground in view shows: each look's radiance times the exposure, averaged over the looks that meet the
  // ground (looking at the low sun, its glow is brighter than a noon sky, as it is: the ground is what was wrong).
  const shown = (v: ViewSample[], sunDeg: number) => {
    const sun = sunAt(sunDeg);
    const k = adaptedExposureView(ga, 6, sun, 1.7, v, lux);
    let sum = 0;
    const S = [0, 0, 0];
    const T = [0, 0, 0];
    const tr = [0, 0, 0];
    const E = [0, 0, 0];
    for (const l of v) {
      if (!l.hit) continue;
      {
        sunThrough(ga, 0, sun[2], T);
        skyOnGround(ga, sun[2], 0, E);
        const n = l.hit.n;
        const cosI = Math.max(0, n[0]! * sun[0] + n[1]! * sun[1] + n[2]! * sun[2]);
        scatterAlong(ga, 1.7, l.d, sun, l.hit.dist_m, S, 8, tr);
        sum += ((0.25 * (cosI * T[1]! + E[1]! * (1 + n[2]!) * 0.5)) / Math.PI) * tr[1]! + S[1]!;
      }
    }
    return (k * sum) / v.filter((l) => l.hit).length;
  };
  for (const [name, v] of Object.entries(views)) {
    const by = [60, 30, 15, 8, 4, 1, -3, -8].map((deg) => shown(v, deg));
    for (let i = 1; i < by.length; i++) assert.ok(by[i]! <= by[0]! * 1.02, `${name}: brightness by sun height ${by.map((x) => x.toPrecision(3))}`);
    assert.ok(by[4]! < 0.9 * by[0]!, `${name}: a 4° sun reads dimmer than noon (${by[4]} vs ${by[0]})`);
    console.log(name, by.map((x) => x.toPrecision(3)).join(" "));
    assert.ok(by[7]! < 0.5 * by[0]!, `${name}: twilight reads dim (${by[7]} vs ${by[0]})`);
  }
});

test("from high over a small world the meter still finds the ground it looks at", () => {
  // 17 km over the Moon, level: the horizon is 243 km off and 8 degrees down, and the ground fills the picture under it.
  const view = { eye: [0, 0, 17000], forward: [1, 0, 0], up: [0, 0, 1], fovY: Math.PI / 3, aspect: 1.6 };
  const hits = (radius_m?: number) => viewLooks({ ...view, ...(radius_m ? { radius_m } : {}) }, () => 0, () => ({ albedo: 0.12 })).filter((l) => l.hit);
  const dip = Math.acos(1737.4 / 1754.4);
  assert.ok(hits(1.7374e6).every((l) => -l.d[2]! > Math.sin(dip) - 1e-3), "nothing over the horizon");
  const far = Math.max(...hits(1.7374e6).map((l) => l.hit!.dist_m));
  assert.ok(far > 30000 && far < 260000, `${far} m`);
  assert.ok(hits(1.7374e6).length > hits().length, "more than within 30 km");
});

test("GU1 eye looks: rays meet level ground where they should, and the sky above the horizon", () => {
  const looks = viewLooks({ eye: [0, 0, 2], forward: [1, 0, -0.3], up: [0, 0, 1], fovY: Math.PI / 3, aspect: 1.5 }, () => 0, () => ({ albedo: 0.25 }));
  assert.equal(looks.length, 30, "a box in each column is parted at the horizon");
  for (const l of looks) {
    if (l.d[2]! >= 0) assert.equal(l.hit, null);
    else if (l.hit) {
      assert.ok(Math.abs(l.hit.dist_m - 2 / -l.d[2]!) / (2 / -l.d[2]!) < 0.05, `distance ${l.hit.dist_m} vs ${2 / -l.d[2]!}`);
      assert.ok(Math.abs(l.hit.n[2]! - 1) < 1e-9 && l.hit.albedo === 0.25);
    }
  }
  assert.ok(looks.some((l) => l.hit) && looks.some((l) => !l.hit));
});

test("the meter follows a camera tilting over the horizon in small steps: no row of the grid flips at once", () => {
  // Dark land under a bright sky: it jumped by 15 to 27% as a row crossed (a glide, 29 Dec 2026).
  const ga = groundAir({ beta: [37, 86, 211], scale_height: 1.32e-3, haze: { tau: 0.08, albedo: [0.95, 0.95, 0.95], g: 0.7 } }, 6.371e6);
  let last = 0;
  for (let k = 0; k <= 300; k++) {
    const looks = viewLooks({ eye: [0, 0, 60], forward: [1, 0, -0.35 + k * 0.0025], up: [0, 0, 1], fovY: Math.PI / 3, aspect: 1.78 }, () => 0, () => ({ albedo: 0.06 }));
    const e = adaptedExposureView(ga, 6, sunAt(60), 60, looks, 1e5);
    if (last) assert.ok(Math.abs(e / last - 1) < 0.02, `step ${k}: ${last} to ${e}`);
    last = e;
  }
});

test("camera meter (9 Dec 2026): an airless world at noon, half black sky, half sunlit ground, is not blown out", () => {
  const R = 1.737e6;
  const ga = groundAir(null, R);
  const lux = sunLux(1, 1.496e11, 5772);
  const sun = [0, 0, 1];
  const looks: ViewSample[] = [];
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 6; i++) {
      const el = ((j < 2 ? -20 : 10) * Math.PI) / 180;
      const az = ((i - 2.5) * 10 * Math.PI) / 180;
      const d = [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)];
      looks.push({ d, hit: d[2]! < 0 ? { dist_m: 1.7 / -d[2]!, z_m: 0, n: [0, 0, 1], albedo: 0.12 } : null });
    }
  const k = adaptedExposureView(ga, 6, sun, 1.7, looks, lux);
  // The ground's value on screen: albedo × sun / π × exposure; grey ground under a 45° sun shows at 0.18 × 0.707 / π × 6.
  const ground = ((0.12 * 1) / Math.PI) * k;
  const grey = ((0.18 * Math.SQRT1_2) / Math.PI) * 6;
  // A camera's meter puts the scene about a stop over grey with half the frame black; the log-average opened it about
  // a thousandfold (Alex's white Moon).
  assert.ok(ground > 0.5 * grey && ground < 4 * grey, `ground at ${(ground / grey).toFixed(2)} × grey (exposure ${k})`);
  assert.ok(k < 30, `exposure ${k}`);
  // Night, no lamp: the night sky's light (camera.ts AUTO_RANGE) opens far, but the adapted key keeps it under grey.
  const night = adaptedExposureView(ga, 6, [0, 0, -1], 1.7, looks, lux, undefined, 3e-4 / lux);
  const starlit = ((0.12 * 3e-4) / lux / Math.PI) * night;
  assert.ok(starlit > 0.02 * grey && starlit < grey, `starlit ground at ${(starlit / grey).toFixed(3)} × grey`);
});

test("camera meter: looking up on a moonless night, the sky itself sets the exposure (the PC's white screen, 22 Dec 2026)", () => {
  const ga = groundAir(null, 3.39e6);
  const up: ViewSample[] = [0.5, 0.7, 0.9, 1].map((z) => ({ d: [Math.sqrt(1 - z * z), 0, z], hit: null }));
  const lux = 1.3e5;
  // A sky of 1e-4 cd/m² (the band's), per unit sunlight.
  const L = 1e-4 / lux;
  const grey = ((0.18 * Math.SQRT1_2) / Math.PI) * 6;
  const uncounted = adaptedExposureView(ga, 6, [0, 0, -1], 1.7, up, lux) * L;
  const counted = adaptedExposureView(ga, 6, [0, 0, -1], 1.7, up, lux, undefined, 0, [], undefined, () => L) * L;
  assert.ok(uncounted > 5 * grey, `the fault: ${uncounted / grey} × grey`);
  assert.ok(counted > 0.02 * grey && counted < grey, `the night sky at ${counted / grey} × grey`);
});

test("camera meter: a lamp's pool counts by its share of the frame", async () => {
  const { meterLuminance } = await import("../src/camera.ts");
  assert.equal(meterLuminance([{ L: 1, w: 1 }, { L: 0, w: 1 }]), 0.5, "linear light, not logs");
  assert.equal(meterLuminance([]), 0);
  const ga = groundAir(null, 3.39e6);
  const looks: ViewSample[] = [{ d: [1, 0, -0.5], hit: { dist_m: 3, z_m: 0, n: [0, 0, 1], albedo: 0.2 } }];
  const dark = adaptedExposureView(ga, 6, [0, 0, -1], 1.7, looks, 6e4, undefined, 1e-8);
  const lit = adaptedExposureView(ga, 6, [0, 0, -1], 1.7, looks, 6e4, undefined, 1e-8, [{ L: 1e-3, share: 0.2 }]);
  assert.ok(lit < dark / 100, `a bright pool closes the camera down (${lit} vs ${dark})`);
});

test("a lamp's or a flame's pool by day never opens the camera up: a light adds to the sunlight, it does not hide it", () => {
  const ga = groundAir(null, 6.4e6);
  const looks: ViewSample[] = [{ d: [0.9, 0, -0.436], hit: { dist_m: 60, z_m: 0, n: [0, 0, 1], albedo: 0.3 } }];
  const meter = (pools: { L: number; share: number }[]) => adaptedExposureView(ga, 6, sunAt(60), 25, looks, 1e5, undefined, 0, pools);
  const none = meter([]);
  assert.ok(Math.abs(meter([{ L: 1e-4, share: 1 }]) / none - 1) < 1e-9, "a pool far fainter than the sunlit ground changes nothing");
  assert.ok(meter([{ L: 10, share: 0.2 }]) < 0.5 * none, "one far brighter still closes it");
});

test("the meter reflects the sun as the drawn ground does: dusty ground at dusk, the sun behind, reads brighter than matt", () => {
  // The Moon at dusk on the RTX 4070 (11 Dec): the meter took the ground as matt, the picture drew it by
  // Lommel-Seeliger with the opposition surge, several times brighter, so Auto blew it out.
  const ga = groundAir(null, 1.737e6);
  const el = (5 * Math.PI) / 180;
  const sun = [-Math.cos(el), 0, Math.sin(el)];
  // Looking east, away from the sun, 15 degrees down at level ground.
  const dn = (15 * Math.PI) / 180;
  const d = [Math.cos(dn), 0, -Math.sin(dn)];
  const look = (kind?: number): ViewSample => ({ d, hit: { dist_m: 6, z_m: 0, n: [0, 0, 1], albedo: 0.12, ...(kind === undefined ? {} : { kind }) }, w: 1 });
  const regolith = STRUCTURES.findIndex((s) => s.name === "pitted regolith");
  const matt = adaptedExposureView(ga, 6, sun, 1.7, [look()]);
  const dusty = adaptedExposureView(ga, 6, sun, 1.7, [look(regolith)]);
  assert.ok(matt / dusty > 2, `dusty regolith opposite a low sun meters over twice a matt ground's light: ${matt} vs ${dusty}`);
  const facing = adaptedExposureView(ga, 6, sun, 1.7, [{ ...look(regolith), d: [-d[0]!, 0, d[2]!] }]);
  assert.ok(facing > dusty, `and less looking toward the sun: ${facing} vs ${dusty}`);
});

test("light off the ground: a pale ground under the air brightens its sky by about what the air throws back down, a black one by nothing", () => {
  const R = 6.371e6;
  const beta = [5.8e-6, 13.5e-6, 33.1e-6].map((b) => b * R) as [number, number, number];
  const over = (ground?: [number, number, number], tau = 0) => groundAir({ beta, scale_height: 8000 / R, ...(tau ? { haze: { tau, albedo: [1, 1, 1], g: 0 } } : {}), ...(ground ? { ground } : {}) }, R);
  const light = (ga: ReturnType<typeof groundAir>) => {
    const [T, E] = [[0, 0, 0], [0, 0, 0]];
    sunThrough(ga, 0, 0.87, T);
    skyOnGround(ga, 0.87, 0, E);
    return { sun: T.map((x) => x * 0.87), sky: E };
  };
  assert.deepEqual(light(over([0, 0, 0])), light(over()));
  const [dark, pale] = [light(over()), light(over([0.8, 0.8, 0.8]))];
  // Light goes round between ground and air: all of it is the black ground's over 1 - r s, s the share of evenly
  // spread light the clear air throws back down. Rayleigh's s at these depths is 0.04, 0.09 and 0.18, near enough.
  [0.04, 0.09, 0.18].forEach((s, c) => {
    const want = (dark.sun[c]! + dark.sky[c]!) * (1 / (1 - 0.8 * s) - 1);
    const got = pale.sky[c]! - dark.sky[c]!;
    assert.ok(got > 0.7 * want && got < 1.4 * want, `colour ${c}: ${got.toFixed(4)} for ${want.toFixed(4)}`);
  });
  // Under a thick white haze too, whose light comes from the two-stream sum: all the light the ground is given can only
  // be what fell on the top, over what the ground takes in.
  const [d2, p2] = [light(over(undefined, 6)), light(over([0.8, 0.8, 0.8], 6))];
  assert.ok(p2.sky[1]! > 1.8 * d2.sky[1]! && (1 - 0.8) * p2.sky[1]! < 0.87, `${d2.sky[1]} then ${p2.sky[1]}`);
});

test("sunlit sand and snow are drawn pale, not mid-grey: the meter closes only as far as keeps the brightest look under white", () => {
  const ga = groundAir(null, 6.4e6);
  const s = Math.SQRT1_2;
  const over = (albedo: number) => {
    const looks: ViewSample[] = [{ d: [0.9, 0, -0.436], hit: { dist_m: 60, z_m: 0, n: [0, 0, 1], albedo } }];
    return (adaptedExposureView(ga, 6, [s, 0, s], 3, looks, 1.27e5) * albedo * s) / Math.PI;
  };
  const [grey, sand, snow] = [over(0.18), over(0.4), over(0.9)];
  assert.ok(Math.abs(sand / grey - 0.4 / 0.18) < 0.1, `sand is as much brighter than a grey card as it reflects: ${sand} and ${grey}`);
  assert.ok(snow > 0.7 && snow < 0.85, `snow sits just under white (this sum leaves out the air and the ground's own shape of reflection): ${snow}`);
});

test("seen from high up the air over the ground has no rings in it: the tables follow the march down every look", () => {
  const R = 6.371e6;
  const ga = groundAir(airShapeOf({ rayleigh_m: [5.8e-6, 13.5e-6, 33.1e-6], scale_height_m: 8000 }, R), R);
  const sun = [0.6, 0, 0.8];
  for (const z0 of [2, 8000, 20e3, 38e3, 60e3, 92e3, 200e3]) {
    const vt = viewTables(ga, z0, sun[2]!);
    const horizon = horizonCosine(R, z0);
    for (let i = 0; i < 120; i++) {
      const mu = horizon - 1e-5 - (i / 119) ** 2 * (0.98 + horizon);
      const h = Math.sqrt(1 - mu * mu);
      const d = [-0.8 * h, 0.6 * h, mu];
      const [lk, tl, mr, tm] = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
      const L = rayLength(ga, z0, mu);
      airFromTables(ga, vt, d, sun, L, lk, tl);
      scatterAlong(ga, z0, d, sun, L, mr, 1000, tm);
      // 113% out from 200 km and 43% from 92 km while the steps crowded to the eye (30 Dec 2026).
      assert.ok(Math.abs(lk[1]! / mr[1]! - 1) < 0.09, `from ${z0} m, looking ${mu.toFixed(3)} down: ${lk[1]} vs ${mr[1]}`);
      assert.ok(Math.abs(tl[1]! - tm[1]!) < 0.04, `through, from ${z0} m, ${mu.toFixed(3)}: ${tl[1]} vs ${tm[1]}`);
    }
  }
});

test("inside a cave the meter reads the rock and the lamp, not the sky over the roof", () => {
  const rock = (share: number): ViewSample[] => [{ d: [1, 0, 0], hit: { dist_m: 5, z_m: 0, n: [-1, 0, 0], albedo: 0.2, share } }];
  const sun = [0.5, 0, 0.866];
  // No air: a dark passage opens the camera, a lamp closes it again, and the lamp-lit rock lands near middle grey.
  const dark = airlessCaveExposure(6, sun, rock(1e-6), 1.3e5);
  const lamp = airlessCaveExposure(6, sun, rock(1e-6), 1.3e5, () => 1e-3);
  assert.ok(dark > 30 * lamp && lamp > 100 * airlessCaveExposure(6, sun, [{ d: [0, 0, -1], hit: { dist_m: 2, z_m: 0, n: [0, 0, 1], albedo: 0.2 } }], 1.3e5), `${dark} ${lamp}`);
  // With air, bright cloud along the look is behind the roof.
  const clouds = () => ({ L: 0.2, hides: 1 });
  const ga = groundAir({ beta: [6e-6, 1.3e-5, 3.3e-5], scale_height: 8e3 }, 6.371e6);
  const read = (looks: ViewSample[]) => adaptedExposureView(ga, 6, sun, 1.7, looks, 1.3e5, () => 1e-3, 0, [], undefined, undefined, clouds as never);
  assert.ok(read(rock(1e-6)) > 100 * read([{ ...rock(1)[0]!, hit: { ...rock(1)[0]!.hit!, share: undefined } } as ViewSample]), "the cloud is not read through the roof");
});
