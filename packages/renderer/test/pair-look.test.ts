import { test } from "node:test";
import assert from "node:assert/strict";
import { CHANNEL_M, darkeningExponent, discRings, planckOver, frameAxes, pairFrame, rocheMesh, streamLine, visibleOver, DISC_RINGS, type RocheShapeRead } from "../src/pair-look.ts";

// A round star of radius 0.1 (of the separation), its pull 1 everywhere but 0 at the point toward its partner.
const round = (lat = 8, lon = 16): RocheShapeRead => {
  const n = (lat + 1) * lon;
  const gravity = Array.from({ length: n }, () => 1);
  gravity[(lat / 2) * lon] = 0;
  return { lat, lon, radii: Array.from({ length: n }, () => 0.1), equivalent: 0.1, fill: 1, gravity };
};

test("a star's mesh faces out, sits at its radii and is dark where its pull is gone", () => {
  const s = round();
  const m = rocheMesh(s, 9000);
  const n = (s.lat + 1) * s.lon;
  assert.equal(m.positions.length, 3 * n);
  for (let v = 0; v < n; v++) {
    const p = [m.positions[3 * v]!, m.positions[3 * v + 1]!, m.positions[3 * v + 2]!];
    assert.ok(Math.abs(Math.hypot(...p) - 0.1) < 1e-6);
  }
  // Every triangle turns outward: its normal points away from the centre (a flipped winding draws the star inside out).
  for (let t = 0; t < m.index.length; t += 3) {
    const [a, b, c] = [m.index[t]!, m.index[t + 1]!, m.index[t + 2]!];
    const P = (i: number) => [m.positions[3 * i]!, m.positions[3 * i + 1]!, m.positions[3 * i + 2]!];
    const [pa, pb, pc] = [P(a), P(b), P(c)];
    const u = [pb[0]! - pa[0]!, pb[1]! - pa[1]!, pb[2]! - pa[2]!];
    const w = [pc[0]! - pa[0]!, pc[1]! - pa[1]!, pc[2]! - pa[2]!];
    const nrm = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
    const mid = [0, 1, 2].map((k) => pa[k]! + pb[k]! + pc[k]!);
    assert.ok(nrm[0]! * mid[0]! + nrm[1]! * mid[1]! + nrm[2]! * mid[2]! > 0, `triangle ${t / 3} faces in`);
  }
  // Red, green and blue each: none where the pull is gone, the star's own light elsewhere.
  for (let c = 0; c < 3; c++) {
    assert.ok(m.bright[3 * (s.lat / 2) * s.lon + c]! < 1e-12);
    assert.ok(Math.abs(m.bright[c]! - 1) < 1e-6);
  }
  // Toward the partner is +x at the equator.
  const k = (s.lat / 2) * s.lon;
  assert.ok(m.positions[3 * k]! > 0.099 && m.normals[3 * k]! > 0.99);
});

test("gravity darkening follows the envelope: von Zeipel for hot stars, Lucy for cool ones", () => {
  assert.equal(darkeningExponent(15000), 0.25);
  assert.equal(darkeningExponent(5800), 0.08);
  const s = round();
  s.gravity = s.gravity!.map(() => 0.5);
  // Flux as the pull to the 4β (temperature as the pull to the β), seen in green as Planck says at that temperature.
  const green = (t: number, g4: number) => planckOver(t * g4 ** 0.25, t, CHANNEL_M[1]);
  assert.ok(Math.abs(rocheMesh(s, 15000).bright[3 * 3 + 1]! / green(15000, 0.5) - 1) < 1e-6);
  assert.ok(Math.abs(rocheMesh(s, 5800).bright[3 * 3 + 1]! / green(5800, 0.5 ** 0.32) - 1) < 1e-6);
});

test("the pair's frame points at the partner, square to the pole, and the stream lands in it", () => {
  const f = pairFrame([1, 1, 1], [1, 4, 1], [0.2, 0, 1]);
  assert.equal(f.scale, 3);
  const [x, y, z] = frameAxes(f);
  assert.deepEqual(x, [0, 1, 0]);
  assert.ok(Math.abs(x[0] * z[0] + x[1] * z[1] + x[2] * z[2]) < 1e-12);
  assert.ok(Math.abs(Math.hypot(...y) - 1) < 1e-12);
  // The stream's donor end (1 separation along x) lands at the partner; the fed star's end at the origin.
  const s = streamLine({ donor: "d", fed: "f", rate_msun_yr: 1e-9, points_au: [[0.02, 0], [0, 0.01], [0, 0]] }, f, 0.02, 5800);
  assert.deepEqual(s.points[0], [1, 4, 1]);
  assert.deepEqual(s.points[2], [1, 1, 1]);
});

test("a disc is hotter and brighter inside, at its own size against the separation", () => {
  const f = pairFrame([0, 0, 0], [2, 0, 0], [0, 0, 1]);
  const d = discRings({ inner_au: 1e-5, outer_au: 0.005, hottest_k: 2e6, rim_k: 8000 }, f, 0.01, 5800);
  assert.equal(d.colours.length, 3 * DISC_RINGS);
  assert.ok(Math.abs(d.outer - 1) < 1e-12);
  const lum = (i: number) => d.colours[3 * i]! + d.colours[3 * i + 1]! + d.colours[3 * i + 2]!;
  assert.ok(lum(0) > lum(DISC_RINGS - 1));
  assert.ok(visibleOver(5800, 5800) === 1 && visibleOver(2e6, 5800) > 50);
});
