// Black space with the sky's stars behind a globe (Alex, 2 Dec): opaque black, the stars lit as True's, and turning
// with the globe.
import { test } from "node:test";
import assert from "node:assert/strict";
import { paintSpaceBehind } from "../src/space-behind.ts";
import { viewRotation } from "../src/surface.ts";
import { readNebulae, readPoints, type KeptSky } from "../../ui-contract/src/index.ts";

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
  paintSpaceBehind(eye, s, 0, 0, { light: "eye" });
  paintSpaceBehind(long, s, 0, 0);
  const mid = (32 * 65 + 32) * 4;
  assert.ok(long.data[mid]! > eye.data[mid]!, `${long.data[mid]} > ${eye.data[mid]}`);
});

test("a tilted world's sky is turned by its own axes: its behind is found in its own frame", () => {
  // A world tipped 90 degrees: its pole along the system's x, its longitude 0 along the system's z.
  const axes = [[0, 0, 1], [1, 0, 0]] as const;
  const ey = [0, 1, 0]; // z × x
  const v = viewRotation(0, 0);
  const [bx, by, bz] = v.toWorld(0, 0, -1); // behind, in the world's own frame
  const sys: [number, number, number] = [bx * axes[0][0] + by * ey[0]! + bz * axes[1][0], bx * axes[0][1] + by * ey[1]! + bz * axes[1][1], bx * axes[0][2] + by * ey[2]! + bz * axes[1][2]];
  const o = img(65);
  assert.equal(paintSpaceBehind(o, sky([sys]), 0, 0, { axes }), 1);
  assert.deepEqual(lit(o), [32 * 65 + 32]);
  // Without the axes the same star is somewhere else (or out of the picture).
  const flat = img(65);
  paintSpaceBehind(flat, sky([sys]), 0, 0);
  assert.notDeepEqual(lit(flat), [32 * 65 + 32]);
});

test("with the kept sky's glow, the band lies behind the stars at the long exposure; the eye sees it black", () => {
  const nside = 4;
  const npix = 12 * nside * nside;
  const glow = { nside, mag_arcsec2: { V: new Float32Array(npix).fill(21), B: new Float32Array(npix).fill(21.6) }, at_ms: 0 };
  // A bright half of the sky (pixels 0..npix/2 in ring order are the north) over a fainter rest, so the long dome's
  // level taken off leaves the bright half showing.
  for (let p = 0; p < npix / 2; p++) ((glow.mag_arcsec2.V[p] = 19), (glow.mag_arcsec2.B[p] = 19.6));
  const s = { ...sky([[0, 0, 1]], 3), glow };
  const long = img(64);
  const eye = img(64);
  // Seen from below the south pole, the camera looks past the world into the bright north.
  paintSpaceBehind(long, s, 0, -60);
  paintSpaceBehind(eye, s, 0, -60, { light: "eye" });
  const sum = (o: ReturnType<typeof img>) => o.data.reduce((a, x, i) => (i % 4 === 3 ? a : a + x), 0);
  assert.ok(sum(long) > 1000, `the band shows at the long exposure (${sum(long)})`);
  assert.ok(sum(eye) < sum(long) / 10, "as the eye sees beside a sunlit world, it hardly shows");
});

test("a wide picture samples the sky as finely as a square one: a small nebula stays round", () => {
  const nside = 4;
  const glow = { nside, mag_arcsec2: { V: new Float32Array(12 * nside * nside).fill(24), B: new Float32Array(12 * nside * nside).fill(24.6) }, at_ms: 0 };
  // One spot too small to shape, straight behind the world as seen from (0, 0).
  const back = viewRotation(0, 0).toWorld(0, 0, -1);
  const light = { mag: 4, rgb: [1, 1, 1] };
  const nebulae = readNebulae([{ address: "n:1", dir: back, distance_pc: 100, glow_radius_deg: 0.3, shell_radius_deg: 0, shell_a_v: 0, glow: light, glow_camera: light, haze: null, seed: "1" }] as never, 0);
  const s = { ...sky([[0, 0, 1]], 6), glow, nebulae };
  // The same height, so the same scale: the middle of the wide picture is the square one, to a level or two of rounding.
  const H = 600;
  const W = 2400;
  const square = { width: H, height: H, data: new Uint8ClampedArray(H * H * 4) };
  const wide = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) };
  paintSpaceBehind(square, s, 0, 0);
  paintSpaceBehind(wide, s, 0, 0);
  let most = 0;
  let worst = 0;
  for (let y = H / 2 - 30; y < H / 2 + 30; y++)
    for (let x = -30; x < 30; x++) {
      const a = square.data[(y * H + H / 2 + x) * 4 + 1]!;
      const b = wide.data[(y * W + W / 2 + x) * 4 + 1]!;
      most = Math.max(most, a);
      worst = Math.max(worst, Math.abs(a - b));
    }
  assert.ok(most > 40, `the nebula shows (${most})`);
  assert.ok(worst <= 3, `off by ${worst} levels of 255`);
});
