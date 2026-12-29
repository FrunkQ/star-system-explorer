// The stars on the way in to a system (GZ7): one star seen from two places is one star at one place, the two kernel
// lists' axes agree, the target brightens as it nears without beating, and the exposure ends as System True's does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TARGET_CLIP, WAY_STARS, wayClouds, wayExposure, wayLeast, wayGasScale, wayMeter, wayPlace, wayPointers, wayStars, type SeenFromPlace, type WayReader } from "../src/way-stars.ts";
import { glareLadder, glareTotal } from "../src/finish-glare.ts";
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
  // Along the eye's sky axes, as the kernel gives them: x toward the galaxy's centre, z its north, the galaxy's own -z.
  const r = Math.hypot(eye[0], eye[1]);
  const [cx, cy] = [-eye[0] / r, -eye[1] / r];
  return { xyz_pc: eye, address: Object.keys(stars), dir: at.flatMap((v, i) => [v[0]! * cx + v[1]! * cy, v[0]! * cy - v[1]! * cx, -v[2]!].map((x) => x / d[i]!)), distance_pc: d, mag: { V, B: V.map((m) => m + 0.65) }, sun_mag_v: SUN_V };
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

test("the meter reads the stars in the frame, and near the target its light alone, by the inverse square of the way left", () => {
  const w = wayStars("k", [0, 8000, 0], [], [local("sun", [0, 0, 0], { centre: true }), local("in", [7, 0, 0]), local("behind", [-40, 0, 0])], [{ luminosity_lsun: 1, teff_k: 5772 }]);
  // From 20 pc on the far side of the centre's direction, looking back at the target: "in" is ahead of it, "behind" beyond.
  const view = { forward: [0, 1, 0] as Vec3, up: [0, 0, 1] as Vec3, fovY: Math.PI / 4, aspect: 1 };
  const at = (d: number) => wayMeter(w, [0, -d, 0], view).target;
  const omega = 4 * Math.asin(Math.sin(Math.PI / 8) ** 2);
  const sun1 = luxOfStar() / (PC_AU * PC_AU);
  // Absolute: the Sun from 0.01 pc over the frame's solid angle.
  near(at(0.01) * omega, sun1 / 1e-4, 0.1, "the target's light");
  near(at(0.001) / at(0.01), 100, 0.01, "inverse square");
  // Looking away from everything there is nothing to read.
  assert.deepEqual(wayMeter(w, [0, -20, 0], { ...view, forward: [0, -1, 0] }), { stars: 0, target: 0 });
  // As the camera goes over to its world the target leaves the picture, and the exposure is held.
  near(wayMeter(w, [0.05, -0.01, 0], view).target / at(0.01), 1, 1e-6, "off to the side it counts as ahead");
  // A star flown past a thousandth of a parsec off is thousands of times brighter than the gas, and still counts for little.
  const gas = 1e-4;
  const past: Vec3 = [0, w.at_pc[3 * w.address.indexOf("behind") + 1]! - 1e-3, 0];
  assert.ok(wayMeter(w, past, view).stars > 1000 * gas);
  assert.ok(wayMeter(w, past, view, gas).stars <= 0.0201 * gas, "no flash");
});

test("a star too faint to be listed everywhere is drawn only from close in, so none make a ball about the target", () => {
  const v = (pc: number) => -26.76 - 2.5 * Math.log10(wayLeast(pc) / luxOfStar());
  for (const pc of [5000, 1000, 80]) near(v(pc), 5.5, 1e-9, `from ${pc} pc`);
  assert.ok(v(30) > 7 && v(30) < 13);
  near(v(1), 14, 1e-9, "all of them close in");
});

test("pointers: only named stars, the closest few to the target, where they show; the rest are drawn without a word", () => {
  const w = wayStars("k", [0, 8000, 0], [], [
    local("sun", [0, 0, 0], { centre: true }),
    local("a", [-1, 2, 2]),
    local("b", [-1, -2, -1]),
    local("c", [-3, 3, -4]),
    local("d", [-4, -4, 4]),
    local("e", [-9, 5, 0]),
    local("bright", [-10, 0, 5], { luminosity_lsun: 1e4 }),
  ]);
  const named = ["e", "d", "c", "b", "a"].map((address) => ({ address, name: address.toUpperCase() }));
  const view = { forward: [0, 1, 0] as Vec3, up: [0, 0, 1] as Vec3, fovY: Math.PI / 4, aspect: 1.5 };
  const names = (of = named, seen = 0) => wayPointers(w, of, [0, -12, 0], view, seen).map((p) => p.name);
  assert.deepEqual(names(), ["B", "A", "C", "D"], "the closest four, never the bright one with no name");
  // One the GM hides is not in the list: its pointer goes, and its star is drawn as it was.
  assert.ok(!names(named.filter((n) => n.address !== "a")).includes("A"));
  assert.ok(w.address.includes("a"));
  assert.deepEqual(names([]), []);
  assert.deepEqual(names([{ address: "elsewhere", name: "Far off" }]), [], "one too far to be among the stars read");
  assert.deepEqual(names(named, 1), [], "nothing pointed at where nothing shows");
  near(wayPointers(w, named, [0, -12, 0], view)[1]!.far_pc, 3, 1e-6);
});

test("the list of nearby stars is laid with its x toward the galaxy's centre, and names the target's own star once", () => {
  // The galaxy's centre is along -y from here, so a star 7 pc centreward is at -7 in y.
  const w = wayStars("k", [0, 8000, 0], [], [local("sun", [0, 0, 0], { centre: true }), local("in", [7, 0, 0]), local("up", [0, 0, 3])]);
  assert.deepEqual(w.address, ["in", "up"]);
  near(w.at_pc[1]!, -7, 1e-6, "centreward");
  assert.ok(Math.abs(w.at_pc[0]!) < 1e-6);
  near(w.at_pc[5]!, -3, 1e-6, "up");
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
  // Close in its light, the spot's and its glare's together, comes up to the clip; what the glare spreads is the glare's own
  // share (finish-glare.ts), and the spot is too dim for the finish to glare it again.
  const all = (d_kpc: number) => wayClouds(w, [d_kpc, 0, 0], 1e9, sr).slice(1);
  const lightOf = (c: { scale: number; size?: number }, d_kpc: number) => c.scale * 2 * Math.PI * (c.size! / (d_kpc * Math.sqrt(sr))) ** 2;
  const [core, ...glare] = all(1e-9);
  assert.ok(lightOf(core!, 1e-9) <= 30.001, "the spot stays dim");
  const share = glareTotal(glareLadder((Math.sqrt(sr) * 180) / Math.PI));
  const spread = glare.reduce((a, c) => a + lightOf(c, 1e-9), 0);
  assert.ok(spread > 0.99 * share * TARGET_CLIP && spread < 2 * share * TARGET_CLIP, `${spread} of ${share * TARGET_CLIP}`);
  assert.ok(all(1e-6).every((c, k) => Math.abs(c.scale / all(1e-9)[k]!.scale - 1) < 1e-3), "and grows no more");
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

test("the place: the system's own, or the star it was put at, else the Sun's, asking for no stars; none where neither answers", async () => {
  const asked: { observer?: string; limit_mag?: number }[] = [];
  const reader = (own: { star?: string } | null, sun: boolean) =>
    ({
      universe: { id: "u", seed: "1" },
      skyFromHere: async (a: { observer?: string; limit_mag?: number }) => {
        asked.push(a);
        return (a.observer ? own : sun) ? { ok: true, sky: { observer: { ...own, xyz_pc: a.observer ? [0, 8000, 3] : [-8000, 0, 6] }, ...(a.observer ? { system_frame: { to_galactic: [[0, 0, 1], [1, 0, 0], [0, 1, 0]] } } : {}) } } : { ok: false, why: "none" };
      },
    }) as unknown as WayReader;
  const put = (await wayPlace(reader({ star: "t:star" }, true), "t:put"))!;
  assert.deepEqual({ ...put, to_galaxy: 0 }, { pc: [0, 8000, 3], from: "system", star: "t:star", to_galaxy: 0 });
  // Its z axis is toward the galaxy's centre (l 0), which from there is down the galaxy's own y; its y axis is the galaxy's
  // north, down the galaxy's own z.
  assert.deepEqual(put.to_galaxy.map((r) => r.map((x) => x + 0)), [[-1, 0, 0], [0, 0, -1], [0, -1, 0]]);
  assert.equal((await wayPlace(reader({}, true), "t:sol"))!.star, undefined, "at the Sun's place, with no star of the galaxy's");
  const none = (await wayPlace(reader(null, true), "t:none"))!;
  assert.deepEqual([none.pc, none.from], [[-8000, 0, 6], "sun"]);
  assert.deepEqual(none.to_galaxy.map((r) => r.map((x) => x + 0)), [[1, 0, 0], [0, -1, 0], [0, 0, -1]]);
  assert.equal(await wayPlace(reader(null, false), "t:none"), null);
  assert.ok(asked.every((a) => a.limit_mag! < -2), "brighter than any star");
});

test("the galaxy's gas never fades to black on the way in: it stays about as bright as the band on the system's own screen", () => {
  // As the finish shows it: Khronos PBR Neutral takes light under 0.08 to 6.25 times its square, then the screen's curve.
  const shown = (v: number) => 255 * (1.055 * (6.25 * v * v) ** (1 / 2.4) - 0.055);
  assert.ok(shown(0.04 / 5) < 2, "a fifth of the band's brightest reads as black");
  for (const cd of [1e-6, 1e-4]) assert.ok(shown(cd * wayGasScale(cd)) > 6 && cd * wayGasScale(cd) < 0.04, "seen, and fainter than the band's brightest");
  assert.equal(wayGasScale(0), 0);
});
