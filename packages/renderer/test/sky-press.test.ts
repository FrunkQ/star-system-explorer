// A press on the sky (Y5e): one rule for every view that draws the sky's lights, and the system's own worlds in Land's
// sky (11 Dec 2026), placed and lit by the same turn as the stars.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lookProjection, pressSky } from "../src/sky-press.ts";
import { bodiesOverSite, siteTurn } from "../src/night-sky.ts";
import { starColourWord } from "../../ui-contract/src/index.ts";

test("a press takes the brightest light within reach, and opens at the light, not the finger", () => {
  const project = lookProjection({ forward: [0, 1, 0], up: [0, 0, 1], fovY: Math.PI / 3, width: 800, height: 600 });
  // Straight ahead lands in the middle; behind the eye is never on the canvas.
  assert.deepEqual(project([0, 1, 0]), { x: 400, y: 300 });
  assert.equal(project([0, -1, 0]), null);
  const k = 300 / Math.tan(Math.PI / 6);
  // Three lights: a faint one under the finger, a bright one 5 px right, a brighter one 30 px away.
  const at = (px: number) => [px / k, 1, 0];
  const dirs = [...at(0), ...at(5), ...at(30)];
  const light = [0.1, 0.1, 0.1, 1, 1, 1, 9, 9, 9];
  const hit = pressSky(dirs, light, project, 400, 300);
  assert.equal(hit?.i, 1);
  assert.ok(Math.abs(hit!.x - 405) < 1e-6);
  // Nothing within reach: no light.
  assert.equal(pressSky(dirs, light, project, 400, 100), null);
  // A view that hides a light (behind the ground) gives null for it: the next brightest in reach is taken.
  assert.equal(pressSky(dirs, light, (d) => (d[0] > 4 / k ? null : project(d)), 400, 300)?.i, 0);
});

test("the full Moon from the Earth's equator at midnight: overhead, whole face lit, about as bright as the real one", () => {
  const AU = 1.495978707e11;
  const bodies = [
    { id: "sun", parent: null, name: "Sun", star: true, a_m: null, phase_deg: 0, phase_known: true, radius_m: 6.957e8, luminosity_w: 3.828e26 },
    { id: "earth", parent: "sun", name: "Earth", a_m: AU, phase_deg: 0, phase_known: true, radius_m: 6.371e6, bond_albedo: 0.3 },
    { id: "moon", parent: "earth", name: "Moon", a_m: 3.844e8, phase_deg: 0, phase_known: true, radius_m: 1.7374e6, bond_albedo: 0.12 },
    { id: "spread", parent: "sun", name: "Spread", a_m: AU * 5, phase_deg: 90, phase_known: false, radius_m: 7e7 },
  ];
  const seen = bodiesOverSite({ bodies, from: "earth", tilt_deg: 0, orbit_phase_deg: 0, sun_hour_deg: 180, lat_deg: 0, host_lsun: 1, star_tint: [1, 1, 1] });
  // The home star and a body whose place is spread for display are left out.
  assert.deepEqual(seen.map((b) => b.id), ["moon"]);
  const moon = seen[0]!;
  assert.ok(moon.dir[2] > 0.999, `overhead: ${moon.dir}`);
  assert.ok(moon.lit > 0.999);
  // The real full Moon is magnitude −12.7 against the Sun's −26.7: 2.5e−6 of its light. A Lambert sphere with no
  // opposition surge comes in under it; within a factor of three.
  const share = moon.light[0];
  const real = 10 ** (-0.4 * (26.74 - 12.74));
  assert.ok(share > real / 3 && share < real * 3, `${share} vs ${real}`);
  // Half a degree across, as the real one.
  assert.ok(Math.abs((2 * moon.radius_rad * 180) / Math.PI - 0.518) < 0.01);
});

test("a new moon sits by the sun and shows no lit face; the stars and the worlds share the turn", () => {
  const bodies = [
    { id: "sun", parent: null, name: "Sun", star: true, a_m: null, phase_deg: 0, phase_known: true },
    { id: "earth", parent: "sun", name: "Earth", a_m: 1.5e11, phase_deg: 0, phase_known: true, radius_m: 6.4e6 },
    { id: "moon", parent: "earth", name: "Moon", a_m: 3.8e8, phase_deg: 180, phase_known: true, radius_m: 1.7e6 },
  ];
  const o = { tilt_deg: 23.4, orbit_phase_deg: 0, sun_hour_deg: 0, lat_deg: 40 };
  const [moon] = bodiesOverSite({ bodies, from: "earth", ...o, host_lsun: 1, star_tint: [1, 1, 1] });
  assert.ok(moon!.lit < 1e-3);
  // Toward the sun: the same direction the turn gives the sun itself.
  const sun = siteTurn(o)([-1, 0, 0]);
  const cos = moon!.dir[0] * sun[0] + moon!.dir[1] * sun[1] + moon!.dir[2] * sun[2];
  assert.ok(cos > 0.9999, `${cos}`);
});

test("a star's colour word and letter by the Morgan-Keenan edges", () => {
  assert.deepEqual(starColourWord(5772), { word: "yellow", letter: "G" });
  assert.deepEqual(starColourWord(3300), { word: "red", letter: "M" });
  assert.deepEqual(starColourWord(9940), { word: "white", letter: "A" });
  assert.deepEqual(starColourWord(4500), { word: "orange", letter: "K" });
});
