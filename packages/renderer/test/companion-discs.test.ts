import { test } from "node:test";
import assert from "node:assert/strict";
import { besideHeavy, heavyLight } from "../src/multi-exposure.ts";
import { DISC, discAxes, discLights, keyedSpin, STREWN } from "../src/strewn.ts";

test("a heavy companion is a disc: all its light, half of it inside its half-light radius, flat, with two arms", () => {
  const l = discLights(7);
  assert.equal(l.length, DISC.lights);
  assert.ok(Math.abs(l.reduce((a, x) => a + x.share, 0) - 1) < 1e-9);
  const inside = l.filter((x) => Math.hypot(x.at[0], x.at[1]) < 1).reduce((a, x) => a + x.share, 0);
  assert.ok(inside > 0.45 && inside < 0.63, String(inside));
  const mean = (f: (x: (typeof l)[number]) => number) => l.reduce((a, x) => a + x.share * f(x), 0);
  assert.ok(Math.sqrt(mean((x) => x.at[2] ** 2)) < 0.12 * Math.sqrt(mean((x) => x.at[0] ** 2 + x.at[1] ** 2)));
  // Two arms: the light's second harmonic, taken along the spiral, is strong; round it is not there.
  const far = l.filter((x) => Math.hypot(x.at[0], x.at[1]) > 0.4);
  const all = far.reduce((a, x) => a + x.share, 0);
  const wave = (wind: number) => Math.hypot(...[Math.cos, Math.sin].map((f) => far.reduce((a, x) => a + x.share * f(2 * (Math.atan2(x.at[1], x.at[0]) + wind * Math.log(Math.hypot(x.at[0], x.at[1])))), 0) / all));
  assert.ok(wave(1 / Math.tan((20 * Math.PI) / 180)) > 0.25, String(wave(1 / Math.tan((20 * Math.PI) / 180))));
  assert.ok(wave(0) < 0.15, String(wave(0)));
  // Its axes are square to each other and turn about its spin.
  const spin = keyedSpin(7);
  const [e, f, n] = discAxes(spin);
  const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  for (const [a, b, want] of [[e, f, 0], [e, n, 0], [f, n, 0], [e, e, 1], [f, f, 1], [n, spin, 1]] as const) assert.ok(Math.abs(dot(a, b) - want) < 1e-12);
  assert.ok(dot([e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], n) > 0.999);
});

test("however wide a companion is, its grains are as fine as any and never outshine the disc under them", () => {
  for (const half of [1, 3, 8]) {
    const l = discLights(7, half);
    const [smooth, grains] = [l.slice(0, 2 + Math.round((DISC.lights - 2) * DISC.smooth)), l.slice(2 + Math.round((DISC.lights - 2) * DISC.smooth))];
    assert.ok(grains.every((x) => x.size * half <= STREWN.grain_most + 1e-9), `${half} kpc`);
    assert.ok(grains.reduce((a, x) => a + x.share, 0) < 0.03);
    assert.ok(smooth.every((x) => x.size > grains[0]!.size));
  }
});

test("a companion that would burn out beside its host shortens the exposure half way, and nothing else does", () => {
  const its = discLights(7);
  const [half, out] = [3, 1e36];
  const cd = heavyLight({ at: Float32Array.from(its.flatMap((l) => l.at.map((v) => 40 + half * v))), lum: Float64Array.from(its, (l) => out * l.share) }, 1);
  assert.ok(Math.abs(cd / (out / (8 * Math.PI ** 2 * half ** 2)) - 1) < 0.15, String(cd));
  assert.equal(besideHeavy(cd, 0.4 / cd, 1), 1, "dim enough already");
  assert.ok(Math.abs(besideHeavy(cd, 8 / cd, 1) - 1 / 4) < 1e-9, "four stops over: two given back");
  assert.equal(besideHeavy(cd, 8 / cd, 0), 1, "inside the galaxy, the galaxy is the picture");
  assert.equal(besideHeavy(0, 1, 1), 1);
});
