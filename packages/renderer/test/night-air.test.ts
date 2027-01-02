// Starlight in the air (night-air.ts): the night side of a hazy world had lit ground under a plain black sky.
import { test } from "node:test";
import assert from "node:assert/strict";
import { groundAir, skyOnGround, skyRadiance, sunThrough, adaptedExposureView } from "../src/ground-air.ts";
import { NIGHT_KNOTS, nightAir, nightGlowAt } from "../src/night-air.ts";

const TITAN = 2.575e6;
// A deep haze that takes more blue than red, as Titan's does; and Earth's clear air.
const thick = groundAir({ beta: [0.6, 1.4, 3.4], scale_height: 20e3 / TITAN, haze: { tau: 6, albedo: [0.97, 0.9, 0.7], g: 0.65 } } as never, TITAN);
const clear = groundAir({ beta: [5.8e-6 * 6.371e6, 13.5e-6 * 6.371e6, 33.1e-6 * 6.371e6], scale_height: 8000 / 6.371e6 } as never, 6.371e6);
const none = groundAir(null, 1.74e6);

test("thick haze takes most of the stars' light from the ground and glows with it; clear air hardly does; no air does nothing", () => {
  const h = nightAir(thick);
  assert.ok(h.ground[1] < 0.6 && h.ground[1] > 0.02, `haze: ${h.ground}`);
  assert.ok(h.ground[0] > h.ground[2], "redder on the ground, as by day");
  const c = nightAir(clear);
  assert.ok(c.ground.every((x) => x > 0.8 && x <= 1.02), `clear: ${c.ground}`);
  for (const up of [0, 0.3, 1]) {
    assert.ok(nightGlowAt(h, up, 0) > 0.02, `the haze glows at ${up}: ${nightGlowAt(h, up, 0)}`);
    assert.ok(nightGlowAt(none.key === "airless" ? nightAir(none) : h, up, 1) === 0, "no air, no glow");
  }
  assert.ok(nightGlowAt(c, 1, 1) < 0.1 / Math.PI, "a clear sky stays far darker overhead than the stars behind it");
  nightAir(none).ground.forEach((x) => assert.ok(Math.abs(x - 1) < 0.02, `no air: all of it lands, ${x}`));
});

test("what lands on the ground is what the sky sends: the air's glow and the stars through it, added up over the sky", () => {
  for (const [name, ga] of [["thick", thick], ["clear", clear]] as const) {
    const a = nightAir(ga);
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      const T = [0, 0, 0];
      const N = 400;
      for (let i = 0; i < N; i++) {
        const mu = (i + 0.5) / N;
        sunThrough(ga, 0, mu, T);
        sum += ((nightGlowAt(a, mu, c) + T[c]! / Math.PI) * mu * 2 * Math.PI) / N;
      }
      assert.ok(Math.abs(sum / a.ground[c]! - 1) < 0.15, `${name}, colour ${c}: ${sum} from the sky, ${a.ground[c]} on the ground`);
    }
  }
});

test("the meter counts the glow: a hazy night's sky, read, opens the camera less than one it takes for black", () => {
  const sun = [0.5, 0, -0.866];
  const looks = [{ d: [0.6, 0, 0.8], hit: null }];
  const lux = 1000;
  const glow = nightAir(thick).sky[2].map((x) => x * 1e-3);
  const read = (g?: () => number) => adaptedExposureView(thick, 6, sun, 0, looks, lux, undefined, 0, [], undefined, undefined, undefined, 0, undefined, null, undefined, g);
  assert.ok(read(() => glow[1]!) < read(), `${read(() => glow[1]!)} against ${read()}`);
});

test("the heights it is worked out at start on the horizon and end overhead", () => assert.deepEqual([NIGHT_KNOTS[0], NIGHT_KNOTS[3]], [0, 1]));

test("twilight on the ground is what the twilit sky sends, not a straight line between two steps of the table", () => {
  // Summed straight from the sky, the sun 5 to 13 degrees down. A linear table was up to twice too bright here on Earth,
  // and thousands of times further down under a thick haze, which drew red ground under a dark sky.
  const out = [0, 0, 0];
  const E = [0, 0, 0];
  for (const [name, ga] of [["clear", clear], ["thick", thick]] as const)
    for (const mu of [-0.09, -0.1, -0.13, -0.17, -0.22]) {
      let sum = 0;
      for (let k = 0; k < 64; k++) {
        const z = 1 - (k + 0.5) / 64;
        const s = Math.sqrt(1 - z * z);
        const a = Math.PI * (3 - Math.sqrt(5)) * k;
        skyRadiance(ga, 0, [s * Math.cos(a), s * Math.sin(a), z], [Math.sqrt(1 - mu * mu), 0, mu], out, 12);
        sum += (out[1]! * z * 2 * Math.PI) / 64;
      }
      skyOnGround(ga, mu, 0, E);
      assert.ok(E[1]! / sum > 0.7 && E[1]! / sum < 1.3, `${name}, sun at ${mu}: ${E[1]! / sum} times what the sky sends`);
    }
  skyOnGround(none, 0.5, 0, E);
  assert.deepEqual(E, [0, 0, 0], "no air, no light from the sky");
});
