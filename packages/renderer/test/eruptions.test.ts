// Volcanoes at work in True (VE1): where a plume's dust hangs, and how bright a patch of lava smaller than a pixel looks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dustWidth, eruptionDraw, eruptionNote, eruptionsHold, JET_FADE, plumeDepth, plumeDust, PLUME_DUST_ALL, spotHeat, spotLight, type EruptionFacts, plumesSeen, plumesSeenNote } from "../src/eruptions.ts";

const R = 1.8216e6;
const lava = { cone_deg: 55, onward: 0.2, whiteness: 1, slow: false, since_s: 1e5 };
const io: EruptionFacts = {
  at_s: 1000,
  erupted_w: 8e13,
  lava_k: 1852,
  crust_k: 270,
  plumes: [{ id: "a", kind: "prometheus", dir: [1, 0, 0], height_m: 8e4, ring_m: 1.6e5, flight_s: 600, veil: [0.01, 0.015, 0.03], until_s: 1e6, ...lava }],
  floors: [{ dir: [1, 0, 0], radius_m: 2e4, glow_m2: 1e5 }],
  resting: 3,
  holds_s: [500, 2000],
};
const jet: EruptionFacts["plumes"][number] = { id: "j", kind: "ocean", dir: [0, 0, -1], height_m: 8.6e4, ring_m: 4e4, flight_s: 2000, gas_kg_s: 17.5, veil: [1e-3, 1e-3, 1e-3], cone_deg: 12, onward: 0.6, whiteness: 1, slow: true, since_s: 0, until_s: 0 };
const geyser: EruptionFacts["plumes"][number] = { id: "g", kind: "sunlit", dir: [1, 0, 0], height_m: 8e3, ring_m: 800, flight_s: 300, gas_kg_s: 200, veil: [0.1, 0.1, 0.1], cone_deg: 10, onward: 0.6, whiteness: 0.6, slow: false, drift_m_s: [-10, 0], since_s: 1e7, until_s: 1e7 };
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
  assert.equal(eruptionNote("Europa", { ...io, floors: [], plumes: [] }), "");
  assert.match(eruptionNote("Enceladus", { ...io, floors: [], plumes: [jet, jet] }), /^Enceladus: 2 jets of ice and vapour from the sea under its ice, 86 km high, 35 kg of gas a second/);
  assert.match(eruptionNote("Triton", { ...io, floors: [], plumes: [geyser] }), /^Triton: 1 geyser driven by sunlight in its ice now, 8 km high/);
});

test("from the ground: a plume's top stands over the horizon as far off as its height reaches, and where it is said", () => {
  const R = 1.8216e6;
  const at = (lat: number, lon: number, h: number) => {
    const [a, o] = [(lat * Math.PI) / 180, (lon * Math.PI) / 180];
    return { id: "v", kind: "pele", dir: [Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)] as const, height_m: h, ring_m: 2 * h, flight_s: 1000, veil: [0, 0, 0] as const, until_s: 1, ...lava };
  };
  const site = { lat_deg: 0, lon_deg: 0 };
  const see = (...plumes: ReturnType<typeof at>[]) => plumesSeen({ at_s: 0, erupted_w: 0, lava_k: 0, crust_k: 0, plumes, floors: [], resting: 0 }, R, site);
  // Absolute, by hand: a 300 km canopy reaching 600 km out clears the horizon 30 degrees of Io (955 km) off, not 50.
  assert.equal(see(at(0, 30, 3e5)).length, 1);
  assert.equal(see(at(0, 50, 3e5)).length, 0);
  assert.match(plumesSeenNote(see(at(10, 0, 1e5))), /^A volcano's plume 100 km high stands up to 15° high in the north, its vent 318 km off\.$/);
  // Inside its ring of falling dust, 200 km out, it is overhead.
  assert.match(plumesSeenNote(see(at(0, 5, 1e5), at(0, 25, 3e5))), /straight overhead, its vent 159 km off, and 1 more stands above the horizon\.$/);
  assert.match(plumesSeenNote(see(at(0, -20, 3e5))), /high in the west/);
  assert.equal(plumesSeenNote([]), "");
});

test("far over the canopy there is no dust, and no number that is none", () => {
  for (const h of [1.3, 2, 2.1, 2.5, 4]) for (const r of [0, 0.5, 2.3]) assert.ok(plumeDust(r, h) >= 0 && plumeDust(r, h) < 1e-6, `${r} ${h}: ${plumeDust(r, h)}`);
});

test("a jet and a column hold all the dust the chain gave them, and a column's cloud trails downwind", () => {
  const d = eruptionDraw({ ...io, plumes: [jet, geyser] }, { radius_m: R, at_s: 0, star: sun, ground_k: 70 });
  const [j, c] = d.plumes as [(typeof d.plumes)[number], (typeof d.plumes)[number]];
  assert.deepEqual([j.shape, c.shape], ["jet", "column"]);
  // All of it, summed over the shape in cubes of its height, over the ring's area: the depth the chain gave.
  const mean = (p: typeof j, top: number, fade: (h: number) => number) => {
    let all = 0;
    for (let i = 0; i < 400; i++) {
      const h = ((i + 0.5) / 400) * top;
      const s = dustWidth(p.shape as "jet", h, p.wide);
      for (let k = 0; k < 100; k++) {
        const r = ((k + 0.5) / 100) * 4 * s;
        all += ((Math.exp(-((r / s) ** 2)) * fade(h)) / (Math.PI * s * s)) * 2 * Math.PI * r * ((4 * s) / 100) * (top / 400);
      }
    }
    return (all * p.depth[1]) / (Math.PI * (p.ring / p.height) ** 2);
  };
  assert.ok(Math.abs(mean(j, 8, (h) => Math.exp(-h / JET_FADE)) / 1e-3 - 1) < 0.01);
  assert.ok(Math.abs(mean(c, 1, () => 1) / 0.1 - 1) < 0.01);
  // Blown west from longitude 0: toward -y. As much dust goes into each kilometre as comes up while the wind crosses it.
  assert.ok(c.trail!.way[1] < -0.999);
  assert.ok(Math.abs(c.trail!.dust - 8000 / (10 * 300)) < 1e-9);
  assert.equal(c.trail!.length, 20);
  assert.equal(j.trail, undefined);
});
