import { test } from "node:test";
import assert from "node:assert/strict";
import { webLightCloud } from "../src/web-light.ts";
import { constant } from "../../ui-contract/src/index.ts";
import { lifeSafety, r200Mpc, unitColour, webLensLight, WEB_LENS } from "../src/web-lenses.ts";

// A 2-a-side cube 8 Mpc across, as web-light.test: one squeezed knot parcel, one spread void.
const v = {
  centre: [0, 0, 0] as [number, number, number],
  extent: 8,
  scale_factor: 1,
  position: [-2, -2, -2, 2, -2, -2, -2, 2, -2, 2, 2, -2, -2, -2, 2, 2, -2, 2, -2, 2, 2, 2, 2, 2],
  environment: ["void", "void", "sheet", "filament", "knot", "void", "sheet", "knot"],
  room: [4, 1, 1, 1, 0.1, 1, 1, 1],
};
// A quiet giant in a cluster near the knot at (-2,-2,2), and a busy small galaxy near the void at (-2,-2,-2).
const giant = { position: [-1.8, -1.8, 1.8] as [number, number, number], halo_msun: 3e14, stars_msun: 1e10, sfr_msun_yr: 0.01, quenched: true };
const busy = { position: [-1.8, -1.8, -1.8] as [number, number, number], halo_msun: 5e11, stars_msun: 1e8, sfr_msun_yr: 0.1, quenched: false };
const MPC = 1e6 * constant("pc");
const Y = (a: ArrayLike<number>, i: number) => 0.2126 * a[3 * i]! + 0.7152 * a[3 * i + 1]! + 0.0722 * a[3 * i + 2]!;
const near = (a: number, b: number, tol = 1e-4) => Math.abs(a - b) <= tol * Math.max(Math.abs(a), Math.abs(b));

test("structure keeps every glow's brightness and colours it by where its matter is", () => {
  const w = webLightCloud(v, [giant, busy]);
  const s = webLensLight(w, v, [giant, busy], "structure");
  for (let j = 0; j < w.index.length; j++) assert.ok(near(Y(s.rgb, j), Y(w.rgb, j)), `parcel ${j} keeps its luminance`);
  const knot = w.index.indexOf(4);
  const voids = w.index.indexOf(0);
  const kc = unitColour(WEB_LENS.kinds.knot);
  const vc = unitColour(WEB_LENS.kinds.void);
  assert.ok(near(s.rgb[3 * knot]! / Y(s.rgb, knot), kc[0]), "a knot is drawn in the knot's colour");
  assert.ok(near(s.rgb[3 * voids + 2]! / Y(s.rgb, voids), vc[2]), "a void in the void's");
  // Galaxies take their nearest parcel's colour: the giant the knot's, the busy one the void's.
  const gi = [...w.points_of].indexOf(0);
  const bi = [...w.points_of].indexOf(1);
  assert.ok(near(s.points_rgb[3 * gi]! / Y(s.points_rgb, gi), kc[0]));
  assert.ok(near(s.points_rgb[3 * bi + 2]! / Y(s.points_rgb, bi), vc[2]));
  // The cluster is marked by one haze half its R₂₀₀ wide; the small halo is not.
  assert.equal(s.clusters, 1);
  assert.equal(s.groups, 0);
  assert.equal(s.at.length, w.at.length + 3);
  assert.ok(near(s.sigma[s.sigma.length - 1]!, r200Mpc(3e14) / 2));
});

test("a halo's R₂₀₀ is about a megaparsec and a half for a rich cluster", () => {
  const r = r200Mpc(1e15);
  assert.ok(r > 1.5 && r < 2.6, `R200 of 1e15 M☉ (${r} Mpc)`);
  assert.ok(near(r200Mpc(8e15) / r, 2), "R₂₀₀ goes as the cube root of mass");
});

test("life follows safe stars, not light, and keeps the whole so the meter holds", () => {
  assert.ok(near(lifeSafety({ stars_msun: 6.08e10, sfr_msun_yr: 1.65 }), 0.5), "half safe at the Milky Way's rate");
  assert.equal(lifeSafety({ stars_msun: 1e10, sfr_msun_yr: 0 }), 1);
  const w = webLightCloud(v, [giant, busy]);
  const l = webLensLight(w, v, [giant, busy], "life");
  // Whole light kept: Σ luminance × σ² (a Gaussian's output) plus the points'.
  const sum = (rgb: Float32Array, prgb: Float32Array) => {
    let t = 0;
    for (let j = 0; j < w.sigma.length; j++) t += Y(rgb, j) * w.sigma[j]! ** 2 * 2 * Math.PI * MPC ** 2;
    for (let i = 0; i < w.points_of.length; i++) t += Y(prgb, i) * MPC ** 2;
    return t;
  };
  assert.ok(near(sum(l.rgb, l.points_rgb), sum(w.rgb, w.points_rgb), 1e-3), "the lens moves brightness, never adds it");
  // The quiet giant gains on the busy dwarf.
  const gi = [...w.points_of].indexOf(0);
  const bi = [...w.points_of].indexOf(1);
  assert.ok(Y(l.points_rgb, gi) / Y(l.points_rgb, bi) > Y(w.points_rgb, gi) / Y(w.points_rgb, bi));
  assert.ok((l.faint_share ?? -1) >= 0 && (l.faint_share ?? 2) <= 1);
  // Coloured by safety: the quiet giant (nearly all safe) toward the safe colour, the busy dwarf toward the unsafe.
  const safe = unitColour(WEB_LENS.life.safe);
  const unsafe = unitColour(WEB_LENS.life.unsafe);
  const toward = (i: number, c: [number, number, number]) => Math.abs(l.points_rgb[3 * i]! / Y(l.points_rgb, i) - c[0]);
  assert.ok(toward(gi, safe) < toward(gi, unsafe), "the giant is drawn safe");
  assert.ok(toward(bi, unsafe) < toward(bi, safe), "the busy dwarf is drawn less safe");
  assert.ok(lifeSafety(giant) > lifeSafety(busy));
  assert.equal(l.at.length, w.at.length);
  assert.equal(l.shape.length, w.shape.length);
  assert.equal(webLensLight(w, v, [giant, busy], "life", 1, true).clusters, 1);
});
