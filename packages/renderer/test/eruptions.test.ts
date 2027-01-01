// Volcanoes at work in True (VE1): where a plume's dust hangs, and how bright a patch of lava smaller than a pixel looks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eruptionDraw, eruptionNote, eruptionsHold, plumeDepth, plumeDust, PLUME_DUST_ALL, spotHeat, spotLight, type EruptionFacts } from "../src/eruptions.ts";

const R = 1.8216e6;
const io: EruptionFacts = {
  at_s: 1000,
  erupted_w: 8e13,
  lava_k: 1852,
  crust_k: 270,
  plumes: [{ id: "a", kind: "prometheus", dir: [1, 0, 0], height_m: 8e4, ring_m: 1.6e5, flight_s: 600, veil: [0.01, 0.015, 0.03], until_s: 1e6 }],
  floors: [{ dir: [1, 0, 0], radius_m: 2e4, glow_m2: 1e5 }],
  resting: 3,
  holds_s: [500, 2000],
};
const sun = { t_k: 5772, r_m: 6.957e8, d_m: 7.785e11 };

test("the dust stays under the canopy, lands within twice the height, and is thickest at the vent and the canopy", () => {
  assert.equal(plumeDust(0, 1.3), 0);
  assert.equal(plumeDust(2.4, 0), 0);
  assert.ok(plumeDust(0.05, 0.05) > 50 * plumeDust(0.5, 0.4));
  assert.ok(plumeDust(1, 0.6) > 3 * plumeDust(1, 0.3), "an umbrella: hollow under its canopy");
  // Every grain is in the air 2v sin(e)/g: over the cone 2π(v/g) sin²(55°) in all. The soft canopy and mouth lose a little.
  const whole = 2 * Math.PI * Math.SQRT2 * Math.sin((55 * Math.PI) / 180) ** 2;
  assert.ok(Math.abs(PLUME_DUST_ALL / whole - 1) < 0.25, `${PLUME_DUST_ALL} against ${whole}`);
});

test("summed straight down over its ring, a plume has the depth the chain gave it", () => {
  const k = plumeDepth([0.01, 0.02, 0.03]);
  // Mean depth over the ring of radius 2 (in heights): the sum over the plume divided by the ring's area.
  assert.ok(Math.abs((k[1] * PLUME_DUST_ALL) / (Math.PI * 4) - 0.02) < 1e-12);
});

test("lava's light is the same in all however wide its spot is drawn, and far over daylight where bare", () => {
  const d = eruptionDraw(io, { radius_m: R, at_s: 1000, star: sun, ground_k: 110 });
  assert.ok(d.lava[0] > 100 && d.lava[0] > d.lava[2], "white-hot lava is red beside daylight, and hundreds of times brighter");
  const [a, b] = [spotLight(d, d.spots[0]!.glow, 0.01), spotLight(d, d.spots[0]!.glow, 0.02)];
  assert.ok(Math.abs(a[0] / b[0] - 4) < 1e-9);
});

test("a heat camera sees a floor warmer than the ground, less so the wider the spot, and nothing where it is drowned", () => {
  const d = eruptionDraw(io, { radius_m: R, at_s: 1000, star: sun, ground_k: 110 });
  const s = d.spots[0]!;
  const [near, far] = [spotHeat(d, s, s.radius, true)!, spotHeat(d, s, s.radius * 8, true)!];
  assert.ok(near[0] > far[0]);
  const hot = eruptionDraw(io, { radius_m: R, at_s: 1000, star: sun, ground_k: 737 });
  assert.equal(spotHeat(hot, s, s.radius * 200, true), null);
});

test("an answer stands while the same plumes do, and the note says what is up", () => {
  assert.ok(eruptionsHold(io, 2999) && !eruptionsHold(io, 3001) && !eruptionsHold(io, 499));
  assert.match(eruptionNote("Io", io), /^Io: 1 volcano/);
  assert.match(eruptionNote("Io", io), /80 trillion watts.*1852 K.*80 km high/);
  assert.equal(eruptionNote("Europa", { ...io, floors: [] }), "");
});
