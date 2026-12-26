// The stars on the way in to a system (GZ7): one star seen from two places is one star at one place, the two kernel
// lists' axes agree, the target brightens as it nears without beating, and the exposure ends as System True's does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TARGET_CLIP, WAY_STARS, wayClouds, wayExposure, wayPlace, wayStars, type SeenFromPlace, type WayReader } from "../src/way-stars.ts";
import { luxOfStar } from "../src/lights.ts";
import { LONG_STARS } from "../src/stars-behind.ts";
import { constant, type LocalStar } from "../../ui-contract/src/index.ts";
import type { Vec3 } from "../src/frames.ts";

const PC_AU = constant("pc") / constant("au");
const SUN_V = -26.76;
/** What an eye lists of invented stars like the Sun at galactocentric places (no generated star is named). */
function seenFrom(eye: Vec3, stars: Record<string, Vec3>): SeenFromPlace {
  const at = Object.values(stars).map((p) => [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]]);
  const d = at.map((v) => Math.hypot(...v));
  const V = d.map((x) => SUN_V + 5 * Math.log10(x * PC_AU));
  return { xyz_pc: eye, address: Object.keys(stars), dir: at.flatMap((v, i) => v.map((x) => x / d[i]!)), distance_pc: d, mag: { V, B: V.map((m) => m + 0.65) }, sun_mag_v: SUN_V };
}
const local = (address: string, xyz_pc: Vec3, more: Partial<LocalStar> = {}) => ({ address, xyz_pc, luminosity_lsun: 1, teff_k: 5772, centre: false, ...more }) as LocalStar;
const near = (a: number, b: number, rel: number, what: string) => assert.ok(Math.abs(a - b) <= rel * Math.max(1e-30, Math.abs(b)), `${what}: ${a} is not ${b}`);

test("a star seen from two places on the way is one star, at its own place from the target", () => {
  const target: Vec3 = [-8000, 300, 20];
  const stars = { a: [-7990, 310, 25] as Vec3, b: [-7900, 200, -10] as Vec3 };
  const w = wayStars("k", target, [seenFrom([-7980, 280, 60], stars), seenFrom([-7700, 100, 400], { ...stars, c: [-7600, 0, 300] })]);
  assert.deepEqual(w.address, ["a", "b", "c"]);
  for (const [i, p] of [[10, 10, 5], [100, -100, -30], [400, -300, 280]].entries()) for (let k = 0; k < 3; k++) near(w.at_pc[3 * i + k]!, p[k]!, 1e-4, `place ${i}`);
  // Each gives the Sun's own light at a parsec, wherever it was seen from.
  const sun1 = luxOfStar() / (PC_AU * PC_AU);
  for (let i = 0; i < 3; i++) near(Math.max(w.lux_1pc[3 * i]!, w.lux_1pc[3 * i + 1]!, w.lux_1pc[3 * i + 2]!), sun1, 0.35, "light");
});

test("the list of nearby stars is laid with its x toward the galaxy's centre, and names the target's own star once", () => {
  // The galaxy's centre is along -y from here, so a star 7 pc centreward is at -7 in y.
  const w = wayStars("k", [0, 8000, 0], [], [local("sun", [0, 0, 0], { centre: true }), local("in", [7, 0, 0]), local("up", [0, 0, 3])]);
  assert.deepEqual(w.address, ["in", "up"]);
  near(w.at_pc[1]!, -7, 1e-6, "centreward");
  assert.ok(Math.abs(w.at_pc[0]!) < 1e-6);
  near(w.at_pc[5]!, 3, 1e-6, "up");
  // The same star in both lists is one star.
  assert.equal(wayStars("k", [0, 8000, 0], [seenFrom([0, 8000, 0], { in: [0, 7993, 0] })], [local("in", [7, 0, 0])]).n, 1);
});

test("the target brightens as the inverse square until its clip, on a spot that keeps its size in pixels", () => {
  const w = wayStars("k", [0, 8000, 0], [], [], [{ luminosity_lsun: 1, teff_k: 5772 }]);
  const sr = 1e-6;
  const spot = (d_kpc: number, scale: number) => wayClouds(w, [d_kpc, 0, 0], scale, sr)[1]!;
  const [far, close] = [spot(2, 1e-9), spot(1, 1e-9)];
  near(close.scale / far.scale, 4, 1e-9, "twice as near, four times the light");
  near(far.size! / 2, close.size!, 1e-9, "as many pixels");
  assert.equal(spot(1e-9, 1e9).scale, spot(1e-6, 1e9).scale);
  near(spot(1e-9, 1e9).scale * 2 * Math.PI * 0.64, TARGET_CLIP, 1e-9, "no more than the clip");
  assert.equal(wayClouds(w, [0, 0, 0], 1, sr).length, 1, "none where the eye is on it");
});

test("the exposure: the thousandth brightest fills its pixel far out, the system's own count close in", () => {
  // Stars on a shell about the target, each a tenth of a per cent fainter than the last: from the middle, light is power.
  const n = 3000;
  const lux = Array.from({ length: n }, (_, i) => 1 * 0.999 ** i);
  const at = lux.flatMap((_, i) => [1e4 * Math.cos(i), 1e4 * Math.sin(i), 0]);
  const w = { key: "k", n, address: lux.map((_, i) => `s${i}`), at_pc: Float32Array.from(at), lux_1pc: Float32Array.from(lux.flatMap((l) => [l, l, l])), target_lux: [1, 1, 1] as Vec3 };
  const sr = 1e-6;
  for (const [d, count] of [[2, WAY_STARS], [1e-3, LONG_STARS]] as const) near((lux[count - 1]! / 1e8) * wayExposure(w, [0, 0, d], sr) / sr, 1, 0.08, `${count}th`);
});

test("the place: its own star, else its star slot, else the Sun's place, asking for no stars; none where neither answers", async () => {
  const asked: { observer?: string; limit_mag?: number }[] = [];
  const reader = (own: boolean, sun: boolean, slot = false) =>
    ({
      universe: { id: "u", seed: "1" },
      starSlot: async () => (slot ? { ok: true, slot: { star: "t:star", xyz_pc: [7, 8, 9] } } : { ok: true, slot: { star: null } }),
      skyFromHere: async (a: { observer?: string; limit_mag?: number }) => {
        asked.push(a);
        return (a.observer ? own : sun) ? { ok: true, sky: { observer: { xyz_pc: a.observer ? [1, 2, 3] : [4, 5, 6] } } } : { ok: false, why: "none" };
      },
    }) as unknown as WayReader;
  assert.deepEqual(await wayPlace(reader(false, true, true), "t:slot"), { pc: [7, 8, 9], from: "system", star: "t:star", to_galactic: null });
  assert.deepEqual(await wayPlace(reader(true, true), "t:own"), { pc: [1, 2, 3], from: "system", star: "t:own", to_galactic: null });
  assert.deepEqual(await wayPlace(reader(false, true), "t:none"), { pc: [4, 5, 6], from: "sun", to_galactic: null });
  assert.equal(await wayPlace(reader(false, false), "t:none"), null);
  assert.ok(asked.every((a) => a.limit_mag! < -2), "brighter than any star");
});
