// A station in the same picture as its world (UR8): how it hangs, what lights it, where it is drawn.
import test from "node:test";
import assert from "node:assert/strict";
import { carriedOn, drawnShare, firstLook, hangs, spaceLight } from "../src/space-built.ts";

type V3 = [number, number, number];
const R = 71492e3;
const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

test("its longest side points at the world and its thinnest to the poles of its orbit", () => {
  const axes = hangs([40, 300, 90], [R * 1.1, 0, 0], [0, 4e4, 0]);
  near(Math.abs(axes[1][0]), 1);
  near(Math.abs(axes[0][2]), 1);
  // Whatever its shape and place, the three are square to each other and right-handed.
  for (const across of [[1, 2, 3], [3, 1, 2], [2, 3, 1], [1, 1, 1], [3, 2, 1]] as V3[])
    for (const [r, v] of [[[1, 2, 3], [-2, 1, 0.5]], [[0, 0, 5], [1, 0, 0]], [[4, 0, 0], [0, 0, 0]]] as [V3, V3][]) {
      const [x, y, z] = hangs(across, r, v);
      near(dot(x, y), 0);
      near(dot(y, z), 0);
      near(x[0] * (y[1] * z[2] - y[2] * z[1]) + x[1] * (y[2] * z[0] - y[0] * z[2]) + x[2] * (y[0] * z[1] - y[1] * z[0]), 1);
    }
});

test("the star is out behind the world, and the world lights it from below", () => {
  const sun: V3 = [1, 0, 0];
  const rad = 0.001;
  const white: V3 = [1, 1, 1];
  const day = spaceLight([R * 1.001, 0, 0], R, sun, rad, white);
  assert.equal(day.star, 1);
  // Low over the middle of the day side a white world is as bright below as the star is above.
  near(day.world[0], 1, 0.01);
  const night = spaceLight([-R * 1.1, 0, 0], R, sun, rad, white);
  assert.equal(night.star, 0);
  near(night.world[0], 0, 1e-3);
  // At the shadow's very edge half the star's disc is over the limb.
  near(spaceLight([-3 * R, R, 0], R, sun, rad, white).star, 0.5, 1e-9);
  // Far off, a full world gives two thirds of what a flat white face its size would.
  near(spaceLight([100 * R, 0, 0], R, sun, rad, white).world[0] * 1e4, 2 / 3, 1e-3);
});

test("it is drawn clear of the near plane at the same angle, and not at all behind its world", () => {
  // Metres from the eye in a drawing whose unit is a world: moved out past the near plane, which would cut it away.
  const k = drawnShare([1e-7, 0, 0], 6e-8, 1e-3)!;
  assert.ok((1e-7 - 6e-8) * k > 1e-3, `${k}`);
  const far = drawnShare([1, 0, 0], 1e-6, 1e-3)!;
  near(far, 8e-3);
  const world = { rel: [2, 0, 0] as V3, radius: 0.5 };
  assert.notEqual(drawnShare([1.4, 0, 0], 1e-6, 1e-3, world), null);
  assert.equal(drawnShare([2.6, 0, 0], 1e-6, 1e-3, world), null);
  assert.notEqual(drawnShare([2.6, 0.9, 0], 1e-6, 1e-3, world), null);
});

test("a craft is carried round its circle between readings", () => {
  const v = 42_000;
  const { r_m, v_m_s } = carriedOn([R, 0, 0], [0, v, 0], 60);
  near(Math.hypot(...r_m) / R, 1);
  near(Math.hypot(...v_m_s) / v, 1);
  // A minute at 42 km/s is 2,520 km along.
  near((Math.atan2(r_m[1], r_m[0]) * R) / 2.52e6, 1);
  // A jump of the clock waits for the next reading.
  assert.deepEqual(carriedOn([R, 0, 0], [0, v, 0], 1e6).r_m, [R, 0, 0]);
});

test("the first look has the world's edge behind it", () => {
  const fov = Math.PI / 4;
  for (const d of [1.02, 1.5, 6, 30]) {
    const r: V3 = [R * d, 0, 0];
    const { yaw, pitch } = firstLook(r, R, fov, [0, 1, 0]);
    // The sight runs from the eye through it: how far that is from straight down, against where the edge lies.
    const sight: V3 = [-Math.cos(pitch) * Math.cos(yaw), -Math.cos(pitch) * Math.sin(yaw), -Math.sin(pitch)];
    const off = Math.acos(-sight[0]);
    assert.ok(Math.abs(off - Math.asin(1 / d)) < fov / 2 || d > 5, `${d}: ${off}`);
    assert.ok(yaw > 0, "the eye stands on the star's side");
  }
});
