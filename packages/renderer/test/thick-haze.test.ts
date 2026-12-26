// HZ1: light under thick haze. The sky tables' many-times-scattered light came only from places the star still reaches
// directly, so under a haze several optical depths thick the ground was black at midday (Titan, 26 Dec 2026). Now thick
// air's light diffuses down (air-luts.ts `deepLight`). The truth here is a photon count: the same air, light followed
// one photon at a time with the haze's own phase, no table and no approximation shared with the code under test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { airLuts, deepShare, readBeam, readMultiple, readStream, readTransmittance, type AirShape } from "../src/air-luts.ts";
import { adaptedExposureView, grainPhase, grainPhaseAt, groundAir, scatterAlong, skyOnGround, skyRadiance, sunLux, sunThrough, type ViewSample } from "../src/ground-air.ts";
import { HAZE_G } from "../src/weather.ts";

const R = 6.371e6;
const H = 8500;

/** An air by its vertical depths: the gas's scattering, the haze's depth and the share it scatters. */
const airOf = (gas: number, haze: number, albedo = 1): AirShape => {
  const b = (gas * R) / H;
  return { beta: [b, b, b], scale_height: H / R, ...(haze ? { haze: { tau: haze, albedo: [albedo, albedo, albedo] as [number, number, number], g: HAZE_G } } : {}) };
};

/** Follows photons through a flat air over a black ground: scattered light reaching the ground, and light sent back up, per unit sunlight. */
function photons(gas: number, haze: number, albedo: number, muS: number, n = 40000): { down: number; up: number } {
  let seed = 7;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) + 0.5) / 4294967296;
  const all = gas + haze;
  const g = HAZE_G;
  let down = 0;
  let up = 0;
  for (let i = 0; i < n; i++) {
    let depth = 0;
    let weight = 1;
    let met = 0;
    let [x, y, z] = [Math.sqrt(1 - muS * muS), 0, muS]; // z down
    while (weight > 1e-3) {
      depth -= z * Math.log(rnd());
      if (depth >= all) {
        if (met) down += weight;
        break;
      }
      if (depth < 0) {
        up += weight;
        break;
      }
      met++;
      weight *= (gas + haze * albedo) / all;
      let c: number;
      if (rnd() * (gas + haze * albedo) < gas) {
        do c = 2 * rnd() - 1;
        while (rnd() * 2 > 1 + c * c);
      } else {
        const q = (1 - g * g) / (1 - g + 2 * g * rnd());
        c = (1 + g * g - q * q) / (2 * g);
      }
      const s = Math.sqrt(Math.max(0, 1 - c * c));
      const a = 2 * Math.PI * rnd();
      const h = Math.sqrt(Math.max(1e-12, 1 - z * z));
      [x, y, z] = [x * c + (s * (x * z * Math.cos(a) - y * Math.sin(a))) / h, y * c + (s * (y * z * Math.cos(a) + x * Math.sin(a))) / h, z * c - h * s * Math.cos(a)];
    }
  }
  return { down: (muS * down) / n, up: (muS * up) / n };
}

const ground = (a: AirShape, muS: number): number => {
  const E = [0, 0, 0];
  skyOnGround(groundAir(a, R), muS, 0, E);
  return E[1]!;
};

test("HZ1: the sky's light on the ground agrees with a photon count, from Earth's air to Titan's haze and Venus's", () => {
  for (const [name, gas, haze, albedo, slack] of [
    ["Earth in green", 0.115, 0.08, 0.95, 0.08],
    ["Mars between storms", 0.004, 0.5, 0.95, 0.2],
    ["a Mars dust storm", 0.004, 3, 0.95, 0.25],
    ["a great Mars dust storm", 0.004, 8, 0.95, 0.2],
    ["Titan", 0.1, 9.6, 0.97, 0.2],
    ["Venus", 0.5, 30, 0.999, 0.2],
    ["a deep clear air", 3, 0, 1, 0.2],
  ] as const) {
    const ga = groundAir(airOf(gas, haze, albedo), R);
    const E = [0, 0, 0];
    for (const muS of [1, 0.5]) {
      const truth = photons(gas, haze, albedo, muS).down;
      skyOnGround(ga, muS, 0, E);
      const got = E[1]!;
      assert.ok(Math.abs(got / truth - 1) < slack, `${name}, sun at ${muS}: ${got.toFixed(4)} of the sunlight, photons say ${truth.toFixed(4)}`);
    }
  }
  // An absolute floor, so no shared slip in both can pass: Titan's midday ground gets a tenth of the sunlight or more.
  assert.ok(ground(airOf(0.1, 9.6, 0.97), 1) > 0.1);
});

test("HZ1: the light a thick air sends back to space agrees with the photon count too (the air's shell reads the same tables)", () => {
  for (const [name, gas, haze, albedo] of [["Titan", 0.05, 9.6, 0.97], ["Venus", 0.5, 30, 0.999], ["a deep clear air", 50, 0, 1]] as const) {
    const a = airOf(gas, haze, albedo);
    const l = airLuts(a);
    const all = gas + haze;
    const muS = 1;
    const T = [0, 0, 0];
    const M = [0, 0, 0];
    const S = [0, 0, 0];
    const phase = { fd: [0, 0, 0] as [number, number, number], gd: [HAZE_G, HAZE_G, HAZE_G] as [number, number, number], gb: HAZE_G };
    let up = 0;
    for (let q = 0; q < 12; q++) {
      const z = (q + 0.5) / 12;
      const nu = -z; // the look is down along -z, the sun overhead
      let tau = 0;
      let I = 0;
      for (let i = 0; i < 160 && tau < 30; i++) {
        const [h1, h0] = [10 * (1 - i / 160), 10 * (1 - (i + 1) / 160)];
        const dt = (all * (Math.exp(-h0) - Math.exp(-h1))) / z;
        const h = ((h0 + h1) / 2) * a.scale_height;
        readBeam(l, h, muS, T);
        readMultiple(l, h, muS, M);
        readStream(l, h, muS, S);
        const single = T[1]! * (gas * (3 / (16 * Math.PI)) * (1 + nu * nu) + haze * albedo * grainPhaseAt(phase, 1, nu));
        I += ((Math.exp(-tau) * (1 - Math.exp(-dt))) / all) * (single + (gas + haze * albedo) * (M[1]! - z * S[1]!));
        tau += dt;
      }
      up += (I * z * 2 * Math.PI) / 12;
    }
    const truth = photons(gas, haze, albedo, muS).up;
    assert.ok(Math.abs(up / truth - 1) < 0.15, `${name}: ${up.toFixed(3)} sent back, photons say ${truth.toFixed(3)}`);
  }
});

test("HZ1: Earth's clear air is as it was: the sky on its ground to half a per cent of the figures before", () => {
  const e: AirShape = { beta: [5.8e-6 * R, 13.5e-6 * R, 33.1e-6 * R], scale_height: H / R, haze: { tau: 0.08, albedo: [0.95, 0.95, 0.95], g: 0.7 } };
  for (const c of [0, 1, 2]) assert.ok(deepShare(e, c) < 0.06, `colour ${c}: ${deepShare(e, c)}`);
  const ga = groundAir(e, R);
  const E = [0, 0, 0];
  // Measured on main at 2bda4fb, before thick air's light was put in: sun 60°, 16° and 3° up; red, green, blue.
  const before: [number, number[]][] = [[60, [0.0852633, 0.110432, 0.164136]], [16, [0.0573895, 0.0719655, 0.0936331]], [3, [0.0251942, 0.0269798, 0.0258871]]];
  for (const [deg, was] of before) {
    skyOnGround(ga, Math.sin((deg * Math.PI) / 180), 0, E);
    for (const c of [0, 1, 2]) assert.ok(Math.abs(E[c]! / was[c]! - 1) < 0.005, `sun ${deg}°, colour ${c}: ${E[c]} against ${was[c]}`);
  }
});

test("HZ1: a haze that absorbs blue lights the ground orange, less light comes through a thicker one, and dusk still falls", () => {
  const titan = (tau: number): AirShape => ({ ...airOf(0.1, tau), haze: { tau, albedo: [0.99, 0.96, 0.85], g: HAZE_G } });
  const ga = groundAir(titan(9.6), R);
  const E = [0, 0, 0];
  const sky = [0, 0, 0];
  skyOnGround(ga, 0.8, 0, E);
  assert.ok(E[0]! > E[1]! && E[1]! > 2 * E[2]!, `orange light: ${E}`);
  skyRadiance(ga, 2, [0, 0, 1], [0.6, 0, 0.8], sky);
  assert.ok(sky[0]! > sky[1]! && sky[1]! > sky[2]! && sky[1]! > 0.01, `and an orange sky: ${sky}`);
  assert.ok(ground(titan(4), 0.8) > ground(titan(9.6), 0.8) && ground(titan(9.6), 0.8) > ground(titan(30), 0.8));
  let last = Infinity;
  for (const muS of [1, 0.6, 0.2, 0, -0.2, -0.4]) {
    skyOnGround(ga, muS, 0, E);
    assert.ok(E[1]! < last && E[1]! >= 0, `sun at ${muS}: ${E[1]} after ${last}`);
    last = E[1]!;
  }
  assert.ok(last < 1e-3, `night: ${last}`);
});

test("HZ1: any depth gives finite tables, none below nothing, and air with no haze keeps its beam", () => {
  for (const tau of [0, 0.01, 1, 40, 600]) {
    const l = airLuts({ ...airOf(0.1, tau, 0.9), scale_height: 0.00098 }, 16, 8);
    assert.ok([...l.multiple, ...l.beam, ...l.stream].every(Number.isFinite), `depth ${tau}`);
    assert.ok(l.multiple.every((x) => x >= 0) && l.beam.every((x, i) => x >= l.transmittance[i]! - 1e-6), `depth ${tau}`);
  }
  const clear = airLuts(airOf(3, 0), 16, 8);
  assert.ok(clear.beam.every((x, i) => Math.abs(x - clear.transmittance[i]!) < 1e-7));
  const T = [0, 0, 0];
  const ga = groundAir(airOf(0.1, 9.6, 0.97), R);
  sunThrough(ga, 0, 1, T);
  readTransmittance(ga.luts, 0, 1, sky0);
  assert.deepEqual(T, sky0, "the star's own disc is still dimmed by the whole depth");
});
const sky0 = [0, 0, 0];

test("HZ1: the eye opens for the light a thick haze took: Titan's noon draws dimmer than Earth's but plainly lit, and Earth's exposure stands", () => {
  // A grey card on the ground under a 45° sun: its own light, and that times the exposure (about 0.2 is a daylit middle grey).
  const card = (a: AirShape, orbit_m: number): { light: number; drawn: number } => {
    const ga = groundAir(a, R);
    const looks: ViewSample[] = [{ d: [0.6, 0, -0.8], hit: { dist_m: 2, z_m: 0, n: [0, 0, 1], albedo: 0.18 } }];
    const T = [0, 0, 0];
    const E = [0, 0, 0];
    sunThrough(ga, 0, Math.SQRT1_2, T);
    skyOnGround(ga, Math.SQRT1_2, 0, E);
    const light = (0.18 * (Math.SQRT1_2 * T[1]! + E[1]!)) / Math.PI;
    return { light, drawn: light * adaptedExposureView(ga, 6, [Math.SQRT1_2, 0, Math.SQRT1_2], 1.7, looks, sunLux(1, orbit_m, 5772)) };
  };
  const earth = card(airOf(0.115, 0.08, 0.95), 1.496e11);
  const titan = card(airOf(0.1, 9.6, 0.97), 1.427e12);
  assert.ok(Math.abs(earth.drawn / (6 * earth.light) - 1) < 0.02, `Earth's card at the day exposure of 6: ${earth.drawn}`);
  assert.ok(titan.drawn > 0.05 && titan.drawn < 0.8 * earth.drawn, `Titan's card drawn at ${titan.drawn.toFixed(3)}, Earth's at ${earth.drawn.toFixed(3)}`);
});

test("HZ1: a look along the ground through dust gathers the same light in few steps as in many", () => {
  const albedo: [number, number, number] = [0.97, 0.93, 0.86];
  const ga = groundAir({ beta: [5e-4, 1.2e-3, 3e-3].map((x) => x * 300) as [number, number, number], scale_height: 11.1e3 / 3.39e6, haze: { tau: 3, albedo, g: 0.7, phase: grainPhase(1.5, albedo)! } }, 3.39e6);
  const d = [Math.cos(0.035), 0, Math.sin(0.035)];
  const sun = [Math.cos(0.3), 0, Math.sin(0.3)];
  const few = [0, 0, 0];
  const many = [0, 0, 0];
  scatterAlong(ga, 2, d, sun, 400e3, few, 24);
  scatterAlong(ga, 2, d, sun, 400e3, many, 2000);
  for (const c of [0, 1, 2]) assert.ok(Math.abs(few[c]! / many[c]! - 1) < 0.1, `colour ${c}: ${few[c]} against ${many[c]}`);
});
