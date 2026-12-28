// A craft's shadow picture looks at what is in view: the whole craft from afar, a part of it from beside it, and it holds
// still while the camera moves a little.
import assert from "node:assert/strict";
import test from "node:test";
import { Box3, Matrix4, PerspectiveCamera, Vector3 } from "three";
import { filledBy, shadowFit } from "../src/shadow-fit.ts";

const R = 80;
const PX = 2048;
const long = filledBy([new Box3(new Vector3(-78, -5, -5), new Vector3(78, 5, 5))], R);
const sun = new Vector3(0.3, 0.8, 0.5).normalize();
/** The ship along x, `d` metres in front of a camera looking along -z, slid `x` along itself. */
function fit(d: number, x = 0) {
  const camera = new PerspectiveCamera(35, 16 / 9, 0.1, 1e4);
  const mid = new Vector3(x, 0, -d);
  return shadowFit(long, new Matrix4().makeTranslation(mid.x, mid.y, mid.z), 1, mid, R, sun, camera, PX);
}

test("all of it from afar, as before", () => {
  const { off, half } = fit(600);
  assert.equal(half, R);
  assert.equal(off.length(), 0);
});

test("from beside it, only what is in view, and that is all inside", () => {
  const { off, half } = fit(20);
  assert.ok(half <= R / 4, String(half));
  assert.ok(Math.abs(off.dot(sun)) < 1e-9);
  for (const x of [-6, 0, 6]) {
    const p = new Vector3(x, 5, 5).sub(off);
    assert.ok(p.addScaledVector(sun, -p.dot(sun)).length() < half * Math.SQRT2);
  }
});

test("a camera that drifts moves it by whole texels, and nothing in view is the whole ship", () => {
  const [a, b] = [fit(20), fit(20, 0.37)];
  assert.equal(a.half, b.half);
  const right = new Vector3(0, 1, 0).cross(sun).normalize();
  const steps = b.off.clone().sub(a.off).dot(right) / ((2 * a.half) / PX);
  assert.ok(Math.abs(steps - Math.round(steps)) < 1e-3, String(steps));
  assert.equal(fit(20, 5000).half, R);
});
