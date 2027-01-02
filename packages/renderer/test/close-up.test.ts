// Close-up (Alex, 25 Nov): how near the camera comes, how a zoom step moves near the ground, where it looks, and the
// ground under it for the detail ladder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { starHour, CLOSE_FLOOR_M, CLOSE_REACH, STAR_CLOSE_SHARE, closeMin, nearOut, globeAxes, grazeLook, intoAxes, fromAxes, outlineRadius, groundUnder, orbitEye, orbitOf, standOver, zoomNear, type Axes } from "../src/close-up.ts";

test("the camera comes down to a few km over a big world, a small share of the radius over a small one", () => {
  const earth = 6.371e6;
  assert.ok(Math.abs(closeMin(1, earth) - (1 + CLOSE_FLOOR_M / earth)) < 1e-12);
  assert.ok(Math.abs(closeMin(1, 2e5) - (1 + CLOSE_FLOOR_M / 2e5)) < 1e-12, "a 200 km moon: 3 km is 1.5% of it");
  assert.equal(closeMin(1, 7e7), 1 + 2e-4, "a giant: never under 0.02% of the radius (14 km over Jupiter)");
  assert.equal(closeMin(2), 2.02, "size unknown: 1% of the radius");
});

test("near the world a zoom step scales the height; far out, the distance", () => {
  assert.equal(zoomNear(10, 1, 0.5), 5);
  assert.equal(zoomNear(3, 1, 0.5), 2, "height 2 halves to 1");
  // Ten steps in from two radii still leave the camera over the ground, never through it.
  let d = 2;
  for (let i = 0; i < 40; i++) d = zoomNear(d, 1, 0.8);
  assert.ok(d > 1 && d - 1 < 1e-3);
});

test("the view looks at the centre from afar and tips toward the horizon low down", () => {
  const fov = Math.PI / 4;
  assert.deepEqual(grazeLook([0, -5, 0], [0, 0, 0], 1, fov), [0, 0, 0]);
  const eye: [number, number, number] = [0, -1.002, 0];
  const look = grazeLook(eye, [0, 0, 0], 1, fov);
  const dir = [look[0] - eye[0], look[1] - eye[1], look[2] - eye[2]];
  const n = Math.hypot(dir[0]!, dir[1]!, dir[2]!);
  // Straight down would be +y; low over the ground it points mostly along the frame's up, just under the horizon.
  const down = dir[1]! / n;
  const horizon = Math.cos(Math.asin(1 / 1.002));
  assert.ok(down > horizon, `still below the horizon: ${down} > ${horizon}`);
  assert.ok(down < 0.5, `tipped well toward the horizon: ${down}`);
  assert.ok(dir[2]! > 0, "toward the up side");
});

test("the ground under the camera: its direction, height and metres per pixel; none when far", () => {
  const g = groundUnder("moon", [0, 0, 1.01], [0, 0, 0], 1, 1.7374e6, Math.PI / 4, 1000)!;
  assert.deepEqual(g.toward, [0, 0, 1]);
  assert.ok(Math.abs(g.height_m - 17374) < 1e-6);
  assert.ok(Math.abs(g.m_per_px - (17374 * 2 * Math.tan(Math.PI / 8)) / 1000) < 1e-9);
  assert.equal(groundUnder("moon", [0, 0, CLOSE_REACH + 0.1], [0, 0, 0], 1, 1.7e6, 1, 100), null);
  assert.equal(groundUnder("x", [0, 0, 1.5], [0, 0, 0], 1, undefined, 1, 100), null);
});

test("the orbit camera goes to a postcard's camera and back", () => {
  const o = { yaw: -0.6, pitch: 0.55, dist: 2.2 };
  const e = orbitEye(o, 0.55)!;
  assert.ok(Math.abs(Math.hypot(...e.dir) - 1) < 1e-12);
  assert.ok(Math.abs(e.radii - 4) < 1e-12);
  const back = orbitOf(e.dir, e.radii, 0.55);
  for (const k of ["yaw", "pitch", "dist"] as const) assert.ok(Math.abs(back[k] - o[k]) < 1e-12, k);
  assert.equal(orbitEye(o, 0), null);
});

test("DN5: the ground under the camera and where it stands are on the globe's own axes, as its tiles are", () => {
  // A world turned 90 degrees about z: its longitude 0 lies along the drawing's y.
  const turned: Axes = [[0, 1, 0], [-1, 0, 0], [0, 0, 1]];
  const g = groundUnder("w", [0, 2, 0], [0, 0, 0], 1, 1e6, 0.8, 800, turned)!;
  assert.ok(Math.abs(g.toward[0] - 1) < 1e-12 && Math.abs(g.toward[1]) < 1e-12, `${g.toward}`);
  const back = fromAxes(intoAxes([0.3, -0.4, 0.866], turned), turned);
  assert.ok(Math.abs(back[0] - 0.3) + Math.abs(back[1] + 0.4) + Math.abs(back[2] - 0.866) < 1e-12);
  // Over 0 N 0 E of that world, 1000 km up (radius 1e6 m, drawn 1), looking due north and level.
  const at = standOver([0, 2, 0], [0, 2, 1], [0, 0, 0], 1, 1e6, turned)!;
  assert.ok(Math.abs(at.lat_deg) < 1e-9 && Math.abs(at.lon_deg) < 1e-9, `${at.lat_deg},${at.lon_deg}`);
  assert.ok(Math.abs(at.height_m - 1e6) < 1e-6);
  assert.ok(Math.abs(at.heading_deg) < 1e-9 || Math.abs(at.heading_deg - 360) < 1e-9, `${at.heading_deg}`);
  assert.ok(Math.abs(at.pitch_deg) < 1e-9);
  // Looking east (the globe's own y, which is the drawing's -x) and 45 degrees down.
  const east = standOver([0, 2, 0], [-1, 1, 0], [0, 0, 0], 1, 1e6, turned)!;
  assert.ok(Math.abs(east.heading_deg - 90) < 1e-9 && Math.abs(east.pitch_deg + 45) < 1e-9, `${east.heading_deg} ${east.pitch_deg}`);
  // The star over the globe's own y (90 E): noon there, six hours before it at 0 E, and midnight at 90 W.
  assert.ok(Math.abs(starHour(90, [-3, 0, 0], turned)) < 1e-9 && Math.abs(starHour(0, [-3, 0, 0], turned) + 90) < 1e-9);
  assert.ok(Math.abs(Math.abs(starHour(-90, [-3, 0, 0], turned)) - 180) < 1e-9);
  // A pole drawn along x by the shortest turn from z: the globe's own z is the pole, and 30 N lies 30 degrees up from
  // the equator toward it.
  const a = globeAxes(null, [1, 0, 0]);
  assert.deepEqual(a[2], [1, 0, 0]);
  const p = standOver([Math.sin(Math.PI / 6) * 2, 0, -Math.cos(Math.PI / 6) * 2], [0, 0, 0], [0, 0, 0], 1, 1e6, a)!;
  assert.ok(Math.abs(p.lat_deg - 30) < 1e-9, `${p.lat_deg}`);
  // No frame and no pole: unturned.
  assert.deepEqual(globeAxes(), [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
});

test("over a star the camera stops where the whole disc fills the view, its face drawn to the sphere's outline", () => {
  assert.equal(closeMin(2, 6.96e8, true), 2 * (1 + STAR_CLOSE_SHARE));
  // At the floor the disc fills about three fifths of a 45-degree view's height, and a prominence a third of a
  // radius over the limb is still inside it.
  const d = 1 + STAR_CLOSE_SHARE;
  const deg = (Math.asin(1 / d) * 180) / Math.PI;
  assert.ok(deg > 12 && deg < 15, `${deg}`);
  assert.ok((Math.asin(1.33 / d) * 180) / Math.PI < 20, "prominences in sight");
  // Far off the outline is the radius; up close a picture at the centre must be wider to cover asin(r/d).
  assert.ok(Math.abs(outlineRadius(1, 1e6) - 1) < 1e-9);
  const r = outlineRadius(1, 1.5);
  assert.ok(Math.abs(Math.atan(r / 1.5) - Math.asin(1 / 1.5)) < 1e-12, `${r}`);
  assert.ok(r > 1.3 && r < 1.4, `${r}`);
});

test("the near plane goes out with the eye, so far clouds stay above their ground", () => {
  // Depth steps (one part in 2^24 of the buffer) between a world's ground and its clouds, 0.2% of a radius up.
  const steps = (near: number, d: number, r: number) => ((near / (d - 1.002 * r) - near / (d - r)) / 2 ** -24);
  const world = { at: [0, 0, 0] as const, r: 0.55 };
  for (const d of [2, 5, 10, 16, 30, 60]) {
    const near = Math.max(1e-3, nearOut([d, 0, 0], d, [world]));
    assert.ok(steps(near, d, 0.55) > 3, `from ${d}: ${steps(near, d, 0.55)} steps`);
  }
  // Held at 1e-3, as it was, the ground and the clouds shared a step at the intro film's distance.
  assert.ok(steps(1e-3, 16, 0.55) < 0.1);
  // A moon beside the eye is not cut through.
  assert.ok(nearOut([16, 0, 0], 16, [world, { at: [15.8, 0, 0], r: 0.1 }]) < 0.0011);
  assert.equal(nearOut([0.1, 0, 0], 0.1, [world]), 0);
});
