// The stars over a landing site (Land, night) turn round the same pole as the sun, and the eye opens up in the dark.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ADAPT_RANGE, adaptedExposure, discHeight, nightSkyAlong, starsOverSite } from "../src/night-sky.ts";
import { sunAt, sunDirection } from "../src/surface-sky.ts";
import { constant } from "../../ui-contract/src/index.ts";

const near = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} against ${b}`);
const same: { to_galactic: [[number, number, number], [number, number, number], [number, number, number]] } = { to_galactic: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] };
const base = { frame: same, tilt_deg: 23.4, orbit_phase_deg: 70, sun_hour_deg: 35, lat_deg: 40, host_lsun: 1, orbit_m: constant("au") };

test("a star where the sun is stands where the sun stands", () => {
  const phi = (base.orbit_phase_deg * Math.PI) / 180;
  const [s] = starsOverSite({ ...base, stars: [{ dir: [-Math.cos(phi), -Math.sin(phi), 0], share: [1e-10, 1e-10, 1e-10] as [number, number, number] }] });
  const at = sunAt({ tilt_deg: base.tilt_deg, orbit_phase_deg: base.orbit_phase_deg, spin_s: 86164, t_s: 0, lon_deg: 0 })!;
  const want = sunDirection(base.lat_deg, base.sun_hour_deg, at.declination_deg);
  for (let i = 0; i < 3; i++) near(s!.dir[i]!, want[i]!, 1e-9);
});

test("the star over the world's pole stands as high as the site's latitude, whatever the hour", () => {
  const e = (base.tilt_deg * Math.PI) / 180;
  for (const h of [-150, 0, 90]) {
    const [s] = starsOverSite({ ...base, sun_hour_deg: h, stars: [{ dir: [Math.sin(e), 0, Math.cos(e)], share: [1e-10, 1e-10, 1e-10] as [number, number, number] }] });
    near((Math.asin(s!.dir[2]) * 180) / Math.PI, base.lat_deg, 1e-9);
  }
});

test("a star's light is its share of the Sun's from 1 au over the home star's at the world", () => {
  // A home star of 4 suns at 2 au lights the world as the Sun does at 1 au: the star's share passes through unchanged.
  const [s] = starsOverSite({ ...base, host_lsun: 4, orbit_m: 2 * constant("au"), stars: [{ dir: [0, 0, 1], share: [2e-11, 1e-11, 5e-12] }] });
  near(s!.light[0], 2e-11, 1e-24);
  near(s!.light[2], 5e-12, 1e-24);
  const [t] = starsOverSite({ ...base, stars: [{ dir: [0, 0, 1], share: [3e-11, 3e-11, 3e-11] }] });
  near(t!.light[1], 3e-11, 1e-24);
});

test("the eye keeps the day's exposure by day and opens up at night, no further than its range", () => {
  const air = { tau_green: 0.1, radius_m: 6.371e6, scale_height_m: 8000 };
  near(adaptedExposure(6, { ...air, sun_z: Math.SQRT1_2 }), 6);
  const dusk = adaptedExposure(6, { ...air, sun_z: 0.05 });
  const night = adaptedExposure(6, { ...air, sun_z: -0.5 });
  assert.ok(dusk > 6 && night > dusk, `${dusk} ${night}`);
  assert.ok(night <= 6 * ADAPT_RANGE);
});

test("a star half set still lights the land, so an airless world's picture doesn't open for the night with it in view", () => {
  const r = 0.0151;
  near(discHeight(0.5, r), 0.5);
  near(discHeight(-0.02, r), 0);
  // Its middle on the horizon: the mean height of a half disc over the whole one, 2/(3π) of its radius.
  near(discHeight(0, r), (2 * Math.sin(r)) / (3 * Math.PI), 1e-12);
  // Against a plain sum over the disc.
  for (const z of [-0.012, -0.004, 0.006, 0.014]) {
    let sum = 0;
    let n = 0;
    for (let i = -400; i <= 400; i++) for (let j = -400; j <= 400; j++) if (i * i + j * j <= 160000) ((sum += Math.max(0, z + (Math.sin(r) * i) / 400)), n++);
    near(discHeight(z, r), sum / n, 2e-5);
  }
  const mercury = { tau_green: 0, radius_m: 2.44e6, scale_height_m: 8000 };
  const half = adaptedExposure(6, { ...mercury, sun_z: 0, sun_radius: r });
  assert.ok(half < 2000, `half the Sun up: ${half}`);
  near(adaptedExposure(6, { ...mercury, sun_z: -0.02, sun_radius: r }), 6 * ADAPT_RANGE, 1e-3);
});

test("the meter counts the night sky it is pointed at: the dome where it is drawn, and the stars' mean", () => {
  // A dome dark but for one half: the site's zenith is turned onto it.
  const data = new Float32Array(16 * 8 * 4);
  for (let j = 4; j < 8; j++) for (let i = 0; i < 16; i++) data.set([2, 3, 4, 1], (j * 16 + i) * 4);
  const dome = { width: 16, height: 8, data };
  // The dome's own up is its y axis; here the site's up (z) is laid on it.
  const turn = [[1, 0, 0], [0, 0, -1], [0, 1, 0]] as [number, number, number][];
  const L = nightSkyAlong(Math.PI * 0.5, { dome, turn, gain: 10 });
  near(L([0, 0, 1]), 0.5 + 30, 1e-9);
  near(L([0, 0, -1]), 0.5, 1e-9);
  near(nightSkyAlong(Math.PI * 0.5, null)([0, 0, 1]), 0.5, 1e-12);
});
