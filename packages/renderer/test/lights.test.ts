// One light system (track LT): a lamp's numbers become real light. Absolute checks, not only ratios (engine map
// PHY-34): the Sun's luminous efficacy, a torch's candela and lux, a white lamp keeping the ground's own colour, the
// beam's glow in air (the few-step march against a fine one), nothing glowing in vacuum, thick air dimming the light.
import { test } from "node:test";
import assert from "node:assert/strict";
import { airHere, beamShare, carriedLamp, glowPeak, lampCandela, lampGlow, lampLux, lampOf, lampRgb, lampsToDraw, luminousEfficacy, NO_AIR, starLuxAtTop, MAX_LAMPS, type LampLight, type AirHere } from "../src/lights.ts";

const near = (a: number, b: number, rel: number, what: string) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${what}: ${a} vs ${b}`);

test("a thermal source's luminous efficacy comes out of Planck's law and the eye curve", () => {
  // The Sun's whole output, about 93 lm/W (a 5,800 K blackbody's, standard tables give 93 ± 2).
  const sun = luminousEfficacy(5772);
  assert.ok(sun > 88 && sun < 98, `Sun ${sun}`);
  // A red dwarf's light is mostly infrared: far less of it is seen.
  assert.ok(luminousEfficacy(3000) < 0.4 * sun, `3000 K ${luminousEfficacy(3000)}`);
  // Earth's top of the air: 1361 W/m² is about 127,000 lux (a commonly quoted 128 klx).
  near(starLuxAtTop(1361, 5772), 1.27e5, 0.06, "Earth's sunlight at the top of the air");
});

test("a lamp's lumens spread over its beam: candela and lux at a distance", () => {
  const torch: LampLight = lampOf("t", { flux_lm: 1000, beam_deg: 180 }, [0, 0, 2]);
  near(lampCandela(torch), 1000 / (4 * Math.PI), 1e-12, "all round");
  // Two metres straight down onto a level floor: I / d².
  const lux = lampLux(torch, [0, 0, 0], [0, 0, 1]);
  near(lux[1], 1000 / (4 * Math.PI) / 4, 1e-9, "lux at 2 m");
  // A 20° beam is that much brighter inside and dark outside.
  const spot = lampOf("s", { flux_lm: 1000, beam_deg: 20 }, [0, 0, 2], [0, 0, -1]);
  near(lampCandela(spot), 1000 / (2 * Math.PI * (1 - Math.cos((20 * Math.PI) / 180))), 1e-12, "beam candela");
  assert.equal(beamShare(spot, [0, 0, -1]), 1);
  assert.equal(beamShare(spot, [1, 0, 0]), 0);
  assert.equal(lampLux(spot, [5, 0, 0], [0, 0, 1])[1], 0, "outside the beam is dark");
  // A city's lamps spread over a radius soften the fall-off near it: no infinite spot under its middle.
  const city = lampOf("c", { flux_lm: 1e9, beam_deg: 180 }, [0, 0, 10], undefined, true, 5000);
  near(lampLux(city, [0, 0, 0], [0, 0, 1])[1], 1e9 / (4 * Math.PI) / (100 + 25e6), 1e-9, "spread city");
});

test("under a white lamp the ground shows its own colour: the colour chart", () => {
  assert.deepEqual(lampRgb(), [1, 1, 1]);
  const lamp = lampOf("w", { flux_lm: 1000, beam_deg: 180 }, [0, 0, 1]);
  const e = lampLux(lamp, [0, 0, 0], [0, 0, 1]);
  const red = [0.6, 0.2, 0.1];
  const seen = red.map((a, c) => a * e[c]!);
  near(seen[0]! / seen[1]!, 3, 1e-12, "red over green as the reflectance says");
  // A warm lamp tints it, at the same luminance.
  const warm = lampRgb(2700);
  near(0.2126 * warm[0] + 0.7152 * warm[1] + 0.0722 * warm[2], 1, 1e-9, "unit luminance");
  assert.ok(warm[0] > warm[2]);
});

const thick = (ext: number, gasShare = 1): AirHere => ({ ext: [ext, ext, ext], gas: [ext * gasShare, ext * gasShare, ext * gasShare], haze: [0, 0, 0], g: 0 });

test("the beam glows in air and not in vacuum, and the few-step march holds against a fine one", () => {
  const lamp = lampOf("f", { flux_lm: 20000, beam_deg: 30 }, [3, 0, 2], [0.8, 0, -0.6]);
  const dir: [number, number, number] = [1, 0, 0];
  assert.deepEqual(lampGlow(lamp, [0, 0, 1.6], dir, 200, NO_AIR), [0, 0, 0]);
  const air = thick(2e-3);
  const fast = lampGlow(lamp, [0, 0, 1.6], dir, 200, air, 6)[1];
  const fine = lampGlow(lamp, [0, 0, 1.6], dir, 200, air, 4000)[1];
  assert.ok(fine > 0);
  near(fast, fine, 0.15, "six equiangular steps");
  // All-round lamp, a closed form to check against: in a thin, isotropic, non-absorbing medium seen along a line
  // passing at distance h, the whole line gives σ I / (4π) · π / h (Rayleigh's phase averages to 1/4π along it only
  // approximately, so use a haze with g = 0).
  const iso: AirHere = { ext: [0, 0, 0], gas: [0, 0, 0], haze: [1e-4, 1e-4, 1e-4], g: 0 };
  const ball = lampOf("b", { flux_lm: 4 * Math.PI, beam_deg: 180 }, [0, 5, 0]);
  const line = lampGlow(ball, [-1e6, 0, 0], [1, 0, 0], 2e6, iso, 64)[1];
  near(line, (1e-4 / (4 * Math.PI)) * (Math.PI / 5), 1e-3, "closed form, line past a point lamp");
});

test("thick air dims a lamp's light on the ground by the extinction over the way", () => {
  const lamp = lampOf("t", { flux_lm: 1000, beam_deg: 180 }, [0, 0, 10]);
  const clear = lampLux(lamp, [0, 0, 0], [0, 0, 1], NO_AIR)[1];
  const murk = lampLux(lamp, [0, 0, 0], [0, 0, 1], thick(0.1))[1];
  near(murk / clear, Math.exp(-1), 1e-9, "e^(-β d)");
});

test("the air near the ground comes from the sky's own numbers, per metre", () => {
  // Earth-like: Rayleigh at the ground per radius (green 13.6e-6 /m × R), scale height 8 km.
  const R = 6.371e6;
  const a = airHere({ beta: [5.8e-6 * R, 13.6e-6 * R, 33.1e-6 * R], scale_height: 8000 / R }, R, 0);
  near(a.gas[1], 13.6e-6, 1e-9, "green scattering at the ground");
  near(a.ext[2], 33.1e-6, 1e-9, "no haze: extinction is scattering");
  const up = airHere({ beta: [5.8e-6 * R, 13.6e-6 * R, 33.1e-6 * R], scale_height: 8000 / R }, R, 8000);
  near(up.gas[1], 13.6e-6 / Math.E, 1e-9, "one scale height up");
  assert.deepEqual(airHere(null, R, 0), NO_AIR);
});

test("a frame draws the brightest lamps at the eye first, at most MAX_LAMPS, stable in order", () => {
  const many = Array.from({ length: 12 }, (_, i) => lampOf(`l${i}`, { flux_lm: 100, beam_deg: 180 }, [i * 10, 0, 0]));
  const off = { ...lampOf("off", { flux_lm: 1e6, beam_deg: 180 }, [1, 0, 0]), on: false };
  const picked = lampsToDraw([{ kind: "star", from: [0, 0, 1] }, off, ...many], [0, 0, 0]);
  assert.equal(picked.length, MAX_LAMPS);
  assert.deepEqual(picked.map((l) => l.id), many.slice(0, MAX_LAMPS).map((l) => l.id));
});

test("the walker's own lamp is held beside the eye and points where the eye looks", () => {
  const l = carriedLamp({ flux_lm: 1000, beam_deg: 20 }, [0, 0, 1.6], [1, 0, 0], true);
  assert.deepEqual(l.aim, [1, 0, 0]);
  assert.ok(l.at[1] < 0 && l.at[2] < 1.6, "to the right of and below the eye");
});

test("a lamp's brightest glow in view: none without air, at least the glow along any one ray, more in thicker air", () => {
  const eye: [number, number, number] = [0, 0, 1.7];
  const l = carriedLamp({ flux_lm: 1000, beam_deg: 20 }, eye, [1, 0, 0], true);
  const thin: AirHere = { ext: [1.2e-5, 2.6e-5, 5.8e-5], gas: [5.8e-6, 13.6e-6, 33.1e-6], haze: [0, 0, 0], g: 0 };
  const thick: AirHere = { ext: [2e-3, 4e-3, 8e-3], gas: [1.5e-3, 3e-3, 6e-3], haze: [5e-4, 5e-4, 5e-4], g: 0.7 };
  assert.equal(glowPeak(l, eye, NO_AIR), 0);
  const ahead = lampGlow(l, eye, [1, 0, 0], 1e4, thin);
  assert.ok(glowPeak(l, eye, thin) >= 0.2126 * ahead[0] + 0.7152 * ahead[1] + 0.0722 * ahead[2], "the peak is at least the glow straight down the beam");
  assert.ok(glowPeak(l, eye, thick) > 50 * glowPeak(l, eye, thin), "Venus-thick air glows far more than Earth's");
  assert.equal(glowPeak({ ...l, on: false }, eye, thick), 0, "a lamp switched off has no glow");
});
