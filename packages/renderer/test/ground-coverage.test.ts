// The hole the coarser ground leaves must lie under the baked ground wherever the eye goes (a sky-coloured triangle in
// Mars's ground, RTX 4070, 2 Jan 2027: the hole was worked out as if the baked square were not turned).
import { test } from "node:test";
import assert from "node:assert/strict";
import { GroundClipmap } from "../src/ground-clipmap.ts";

const ROAM = 1900;
const at = (lat: number, lon: number, n = 255) => {
  const radius_m = 3389500;
  const samples = 64;
  const level = 10;
  const spacing_m = (Math.PI / 2) * (radius_m / (2 ** level * samples));
  return new GroundClipmap({ seed: 1, tiles: [], level, samples, spacing_m, radius_m, site: { lat, lon }, n, levels: 1, beyond: () => ({ z: 0, cover: 0, material: 0, albedo: 0.2 }), detail: {}, reach_m: ROAM });
};

test("what the coarser ground leaves open is always under the baked ground, however its square is turned", () => {
  let turned = false;
  for (const [lat, lon] of [[0, 0], [18.4, 77.5], [46, 40], [44, -45], [80, 30], [-5, 44]] as const) {
    const c = at(lat, lon);
    const { square_m: s, circle_m: r, out_m } = c.coverage(ROAM);
    assert.ok(s > 2500 && r >= s && out_m > r, `${lat}, ${lon}: ${s} ${r} ${out_m}`);
    for (const [ex, ey] of [[0, 0], [ROAM, ROAM], [ROAM, -ROAM], [-ROAM, ROAM], [-ROAM, -ROAM], [777, -1900]] as const) {
      c.update(ex, ey);
      for (const [x, y] of [[s, s], [s, -s], [-s, s], [-s, -s], [s, 0], [0, -s]] as const) assert.equal(c.levelAt(x, y), 0, `${lat}, ${lon}: the square at ${x}, ${y} with the eye at ${ex}, ${ey}`);
      for (let a = 0; a < 6.28; a += 0.1) assert.equal(c.levelAt(r * 0.995 * Math.cos(a), r * 0.995 * Math.sin(a)), 0, `${lat}, ${lon}: the circle`);
    }
    // As it was worked out before: some of these places are where that hole showed.
    c.update(0, 0);
    const was = 127 * c.s.spacing_m - ROAM;
    turned ||= c.levelAt(was, was) < 0;
  }
  assert.ok(turned, "one of these sites shows the fault");
});

test("a small tier whose square cannot cover the roaming leaves no hole", () => {
  const { square_m } = at(44, -45, 41).coverage(ROAM);
  assert.ok(square_m >= 0 && square_m < 1, String(square_m));
});
