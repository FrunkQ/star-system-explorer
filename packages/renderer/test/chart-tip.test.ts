// CF1: Chart 2D is Chart 3D from straight above; the camera goes from one to the other with no jump.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ABOVE, between, movedOff, PAGE_YAW, tipCamera } from "../src/stage/chart-tip.ts";
import { camAxes, type OrbitCam } from "../src/stage/control.ts";

const from: OrbitCam = { yaw: PAGE_YAW, pitch: ABOVE, dist: 10, pan: [3, -2] };
const to: OrbitCam = { yaw: -0.5, pitch: 0.45, dist: 40, pan: [3, -2] };

test("the camera leaves where it was and ends where it is to go, never stepping far at once", () => {
  assert.ok(!movedOff(between(from, to, 0), from));
  assert.deepEqual(between(from, to, 1), to);
  let was = between(from, to, 0);
  for (let i = 1; i <= 60; i++) {
    const c = between(from, to, i / 60);
    assert.ok(c.pitch <= was.pitch + 1e-12 && Math.abs(c.pitch - was.pitch) < 0.05 && c.dist / was.dist < 1.05, `step ${i}`);
    was = c;
  }
});

test("it goes the short way round", () => {
  const half = between({ ...from, yaw: 3 }, { ...to, yaw: -3 }, 0.5);
  assert.ok(Math.abs(Math.abs(half.yaw) - Math.PI) < 1e-9);
});

test("straight above, north is up the page and east to the right, as on the flat chart", () => {
  const { f, u, r } = camAxes(from);
  assert.ok(f[2] < -0.999 && u[1] > 0.999 && r[0] > 0.999);
});

test("a hand that takes the camera on the way keeps it", () => {
  const frames: ((t: number) => void)[] = [];
  const g = globalThis as { requestAnimationFrame?: unknown };
  const real = g.requestAnimationFrame;
  g.requestAnimationFrame = (f: (t: number) => void) => frames.push(f);
  try {
    let c = from;
    let there: boolean | null = null;
    tipCamera({ get: () => c, set: (x) => (c = x), to, ms: 100, done: (x) => (there = x) });
    frames.shift()!(0);
    frames.shift()!(50);
    assert.ok(c.pitch < ABOVE && there === null);
    c = { ...c, yaw: 2 };
    const mine = c;
    frames.shift()!(70);
    assert.equal(c, mine);
    assert.equal(there, false);
    assert.equal(frames.length, 0);
    c = from;
    tipCamera({ get: () => c, set: (x) => (c = x), to, ms: 100, done: (x) => (there = x) });
    for (const t of [0, 60, 120]) frames.shift()!(t);
    assert.equal(c, to);
    assert.equal(there, true);
  } finally {
    g.requestAnimationFrame = real;
  }
});
