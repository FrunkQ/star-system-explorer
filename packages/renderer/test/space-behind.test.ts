// Black space with the sky's stars behind a globe (Alex, 2 Dec): opaque black, the stars lit as True's, and turning
// with the globe.
import { test } from "node:test";
import assert from "node:assert/strict";
import { paintSpaceBehind } from "../src/space-behind.ts";
import { viewRotation } from "../src/surface.ts";
import { readPoints, type KeptSky } from "../../ui-contract/src/index.ts";

const V_SUN = -26.72;
/** A sky of stars at the given galactic directions, all magnitude `m`, laid square on the system's frame. */
function sky(dirs: [number, number, number][], m = 1): KeptSky {
  const n = dirs.length;
  const points = readPoints({ n, address: dirs.map((_, i) => `s${i}`), dir: dirs.flat(), distance_pc: dirs.map(() => 10), light_time_yr: dirs.map(() => 32), teff_k: dirs.map(() => 5800), luminosity_lsun: dirs.map(() => 1), double: dirs.map(() => 0), pinned: dirs.map(() => 0), mag: { V: dirs.map(() => m), B: dirs.map(() => m + 0.65) } });
  return { key: "k", observer: "s", from: "system", xyz_pc: null, frame: null, points, sun_mag: { V: V_SUN, B: V_SUN + 0.65 }, steps: [{ limit_mag: 6.5, n, at_ms: 0 }], limit_mag: 6.5, truncated: false, done: true, bytes: 0, read_ms: [] };
}
const img = (n = 64) => ({ width: n, height: n, data: new Uint8ClampedArray(n * n * 4) });
const lit = (o: ReturnType<typeof img>) => {
  const at: number[] = [];
  for (let p = 0; p < o.width * o.height; p++) if (o.data[p * 4]! > 0) at.push(p);
  return at;
};

test("no sky yet is plain black space, opaque", () => {
  const o = img();
  o.data.fill(200);
  assert.equal(paintSpaceBehind(o, null, 0, 20), 0);
  for (let i = 0; i < o.data.length; i += 4) assert.deepEqual([o.data[i], o.data[i + 1], o.data[i + 2], o.data[i + 3]], [0, 0, 0, 255]);
});

test("the star straight behind the world lands in the middle; one in front of the camera is not drawn", () => {
  // Straight behind the globe turned to (30, 10) is the view's −z, in the world's (here the system's) frame.
  const v = viewRotation(30, 10);
  const behind = v.toWorld(0, 0, -1);
  const front = v.toWorld(0, 0, 1);
  const o = img(65);
  assert.equal(paintSpaceBehind(o, sky([behind, front]), 30, 10), 1);
  assert.deepEqual(lit(o), [32 * 65 + 32]);
});

test("the sky turns with the globe: a turn moves the star off the middle", () => {
  const behind = viewRotation(0, 0).toWorld(0, 0, -1);
  const a = img(65);
  const b = img(65);
  paintSpaceBehind(a, sky([behind]), 0, 0);
  paintSpaceBehind(b, sky([behind]), 10, 0);
  assert.notDeepEqual(lit(a), lit(b));
  assert.equal(lit(b).length, 1, "still in the 40-degree field");
  assert.equal(Math.floor(lit(b)[0]! / 65), 32, "a turn about the pole moves it sideways only");
});

test("as the eye sees (no long exposure) a first-magnitude star is far fainter than at the long exposure", () => {
  const behind = viewRotation(0, 0).toWorld(0, 0, -1);
  const s = sky([behind, [0, 0, 1], [0, 1, 0]], 4);
  const eye = img(65);
  const long = img(65);
  paintSpaceBehind(eye, s, 0, 0, { long: false });
  paintSpaceBehind(long, s, 0, 0);
  const mid = (32 * 65 + 32) * 4;
  assert.ok(long.data[mid]! > eye.data[mid]!, `${long.data[mid]} > ${eye.data[mid]}`);
});
