// The other worlds over a landing site and an eclipse's light there (ground-worlds.ts), and how the camera is held for them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { coronaAt, eclipseAsk, eclipseLight, siteTurnFromAxes, skyLeftAlong, turned, turnedBack, worldsOverSite, type EclipseRead } from "../src/ground-worlds.ts";
import { holdCorona, holdWorld } from "../src/ground-air.ts";
import { sunDirection, sunFromAxes } from "../src/surface-sky.ts";
import { siteSkyTurn } from "../src/night-sky.ts";

type V3 = [number, number, number];
const AU = 1.495978707e11;
const near = (a: readonly number[], b: readonly number[], e: number) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]!) < e, `${a} against ${b}`));
const unit = (v: readonly number[]) => v.map((x) => x / Math.hypot(...v)) as V3;
// A world tipped by 23.4 degrees, turned 40.
const t = (23.4 * Math.PI) / 180;
const z: V3 = [Math.sin(t), 0, Math.cos(t)];
const e1: V3 = [Math.cos(t), 0, -Math.sin(t)];
const g = (40 * Math.PI) / 180;
const x = e1.map((v, i) => v * Math.cos(g) + [0, 1, 0][i]! * Math.sin(g)) as V3;

test("the site's turn by the world's own axes lays its star where the picture lights it from", () => {
  const to_star: V3 = [-0.6, -0.8, 0];
  for (const [lat, lon, ahead] of [[25.7, 32.6, 0], [-50, -120, 0], [10, 77, 30]] as const) {
    const s = sunFromAxes({ axes: [x, z], to_star, lon_deg: lon, solar_day_s: 86400 })!;
    const turn = siteTurnFromAxes({ axes: [x, z], lat_deg: lat, lon_deg: lon, ahead_deg: ahead });
    near(turned(turn, to_star), sunDirection(lat, s.hour_deg + ahead, s.declination_deg), 1e-9);
    near(turnedBack(turn, turned(turn, [0.1, -0.2, 0.3])), [0.1, -0.2, 0.3], 1e-12);
  }
});

const SUN = { id: "sun", at_m: [0, 0, 0] as V3, radius_m: 6.957e8 };
const EARTH = { id: "earth", at_m: [AU, 0, 0] as V3, radius_m: 6.371e6 };
const square = { tilt_deg: 0, orbit_phase_deg: 0 };
const over = (moon: V3, lat: number, hour: number) =>
  worldsOverSite({ placed: new Map([SUN, EARTH, { id: "moon", at_m: moon, radius_m: 1.7374e6 }].map((p) => [p.id, p])), world: "earth", star: "sun", turn: siteSkyTurn({ ...square, sun_hour_deg: hour, lat_deg: lat }), sun: sunDirection(lat, hour, 0) })!;

test("the full Moon at midnight on the equator: overhead, wholly lit, half a degree across, about as bright as the real one", () => {
  const m = over([AU + 3.844e8, 0, 0], 0, 180).worlds[0]!;
  assert.ok(m.dir[2] > 0.9999 && m.lit > 0.999 && !m.near_star);
  assert.ok(Math.abs((2 * m.half * 180) / Math.PI - 0.527) < 0.005, "nearer by the ground's own radius than from the middle");
  // Magnitude -12.74 against the Sun's -26.74; a matt ball has no bright full face, so within a factor of three.
  const real = 10 ** (-0.4 * (26.74 - 12.74));
  const light = m.ball * 0.12;
  assert.ok(light > real / 3 && light < real * 3, `${light} against ${real}`);
});

test("where you stand on the world moves a near moon and hardly a far star: an eclipse is seen from one place, not another", () => {
  const moon: V3 = [AU - 3.844e8, 0, 0];
  const mid = over(moon, 0, 0);
  const apart = (s: typeof mid) => Math.acos(Math.min(1, unit(s.star_m).reduce((a, v, i) => a + v * s.worlds[0]!.dir[i]!, 0)));
  assert.ok(apart(mid) < 1e-6 && mid.worlds[0]!.near_star);
  const north = over(moon, 60, 0);
  // Two Earth radii apart is 1.9 degrees at the Moon; at 60 north, sin 60 of the half of that.
  assert.ok(Math.abs(apart(north) - (6.371e6 * Math.sin(Math.PI / 3)) / 3.81e8) < 2e-4, `${apart(north)}`);
});

test("only what stands by the star is asked about, to the metre", () => {
  assert.equal(eclipseAsk("site", over([AU + 3.844e8, 0, 0], 0, 180), { world_radius_m: 6.371e6 }), null);
  const ask = eclipseAsk("site", over([AU - 3.844e8, 0, 0], 0, 0), { world_radius_m: 6.371e6, air: { scale_height_m: 8000, tau: [0.04, 0.1, 0.24] } }) as { bodies: { at_m: V3 }[]; air?: unknown };
  assert.equal(ask.bodies.length, 1);
  assert.ok(ask.bodies[0]!.at_m.every(Number.isInteger) && ask.air);
});

test("the drawing's wave round the sky keeps the kernel's shares to a few in a hundred, and never lights the sky", () => {
  const around = 16;
  const up = [0.03, 0.09, 0.2, 0.42, 0.77, 1];
  // Dark to the north, lighter to the south, as the shadow comes in.
  const share = up.flatMap((_, q) => Array.from({ length: around }, (_, i) => [0, 1, 2].map((c) => Math.exp(-2 - q - 0.5 * Math.sin((2 * Math.PI * i) / around) - 0.1 * c)) as V3));
  const read: EclipseRead = { covered: 0.9, light: [0.1, 0.1, 0.1], sky: { around, up, share, ground: [0.1, 0.1, 0.1] }, corona: [[1.05, 1e-6], [2, 1e-8], [4, 1e-9]], why: [] };
  const e = eclipseLight(read);
  assert.ok(!e.total);
  for (const q of [0, 2, 5]) for (const i of [0, 4, 11]) {
    const a = (2 * Math.PI * i) / around;
    const c = Math.sqrt(1 - up[q]! ** 2) || 1e-9;
    const got = skyLeftAlong(e, [c * Math.cos(a), c * Math.sin(a), up[q]!], 1);
    assert.ok(Math.abs(got / share[q * around + i]![1] - 1) < 0.03, `${q} ${i} ${got}`);
  }
  const whole = eclipseLight({ ...read, sky: { ...read.sky!, share: share.map(() => [1, 1, 1] as V3) } });
  assert.ok(skyLeftAlong(whole, [0.6, 0, 0.8], 0) <= 1);
  assert.ok(Math.abs(coronaAt(e, 2) / 1e-8 - 1) < 1e-9);
  assert.ok(coronaAt(e, 1.5) < 1e-6 && coronaAt(e, 1.5) > 1e-8);
});

test("the camera is held for a world's face and a corona, and never opened by them", () => {
  // Earth over the sunlit Moon: no brighter than the day's own exposure needs.
  assert.ok(holdWorld(57, 0.1, 0.0166, 6, true) <= 7.5 + 1e-9);
  assert.equal(holdWorld(5, 0.1, 0.0166, 6, true), 5);
  assert.equal(holdWorld(57, 0.1, 0.001, 6, true), 57, "a point of light is left to burn");
  assert.ok(holdWorld(1e4, 0.1, 0.0166, 6, false) >= 2500, "at night the land keeps most of its light");
  assert.ok(holdCorona(1e4, 1e-3) >= 1e4 / 32 && holdCorona(1e4, 1e-3) <= 1000);
  assert.equal(holdCorona(10, 1e-9), 10);
});
