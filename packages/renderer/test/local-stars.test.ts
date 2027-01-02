// The Local stars level in True (GZ18): the neighbourhood's light and its own exposure over the sky behind.
import { test } from "node:test";
import assert from "node:assert/strict";
import { localField, localLight, nearExposure, NEAR_CLIP, wayExposure, type NearStar } from "../src/index.ts";
import type { KeptSky } from "../../ui-contract/src/index.ts";

const PIXEL_SR = (0.785 / 800) ** 2;
const dwarf = (id: string, x: number): NearStar => ({ id, at_pc: [x, 2, 1], stars: [{ luminosity_lsun: 0.004, teff_k: 3200 }] });
const near = [...Array.from({ length: 30 }, (_, i) => dwarf(`d${i}`, i / 4 - 4)), { id: "sun", at_pc: [0, 0, 0] as [number, number, number], stars: [] }];
/** A sky of bright far stars, one of them a star that is on the map already. */
const sky = (n: number): KeptSky =>
  ({
    key: "s",
    sun_mag: { V: -26.74 },
    steps: [{ limit_mag: 4, n: n / 2, at_ms: 0 }, { limit_mag: 6.5, n, at_ms: 1000 }],
    points: { n, address: Array.from({ length: n }, (_, i) => (i === 0 ? "d0" : `far${i}`)), dir: Float32Array.from({ length: 3 * n }, (_, i) => (i % 3 === 0 ? 1 : 0)), distance_pc: Float32Array.from({ length: n }, () => 200), mag: { V: Float32Array.from({ length: n }, (_, i) => 1 + (4 * i) / n) } },
  }) as unknown as KeptSky;
const EYE: [number, number, number] = [0, -20, 8];

test("a star on the map is not drawn again in the sky behind it, and each step of the sky is its own cloud", () => {
  const f = localField("k", near, sky(400), new Set(near.map((s) => s.id)));
  assert.equal(f.near.n, 31);
  assert.deepEqual(f.beyond.map((b) => b.stars.n), [199, 200]);
  assert.equal(f.all.n, 31 + 399);
  assert.ok(!f.beyond.some((b) => b.stars.address.includes("d0")));
});

test("one with no star known is lit as a Sun, far brighter than a red dwarf", () => {
  const f = localField("k", near, null);
  const lux = (i: number) => f.near.lux_1pc[3 * i]! + f.near.lux_1pc[3 * i + 1]! + f.near.lux_1pc[3 * i + 2]!;
  assert.ok(lux(30) > 100 * lux(0) && lux(30) < 1000 * lux(0), `${lux(30) / lux(0)}`);
});

test("lifted, the neighbourhood is exposed longer than the sky behind it; unlifted, both have one exposure", () => {
  const f = localField("k", near, sky(2400));
  const auto = localLight(f, EYE, PIXEL_SR, "lifted", 5000);
  assert.ok(auto.times > 1.5, `${auto.times}`);
  assert.equal(auto.scale, wayExposure(f.all, EYE, PIXEL_SR), "the sky keeps the zoom's own");
  assert.equal(localLight(f, EYE, PIXEL_SR, "one", 5000).times, 1);
  // Never shorter than the sky's: with nothing near, the sky's own.
  assert.equal(nearExposure(localField("e", [], null).near, EYE, PIXEL_SR, 7), 7);
});

test("near stars keep their order of brightness, every one shows, and none is past the most", () => {
  const f = localField("k", near, null);
  const l = localLight(f, EYE, PIXEL_SR, "lifted", 0);
  const c = l.clouds.at(-1)!;
  const n = c.live!.count;
  assert.ok(n >= f.near.n && c.live!.dark === 0);
  // Each star's light on the picture, in pixels filled to white, summed over its spot and its glare.
  const by = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const at = [c.at[3 * i]!, c.at[3 * i + 1]!, c.at[3 * i + 2]!];
    const star = Array.from({ length: f.near.n }, (_, j) => j).find((j) => [0, 1, 2].every((k) => f.near.at_pc[3 * j + k] === at[k]))!;
    const d = Math.hypot(at[0]! - EYE[0], at[1]! - EYE[1], at[2]! - EYE[2]);
    const px = c.sigma[i]! / (Math.sqrt(PIXEL_SR) * d);
    by.set(star, (by.get(star) ?? 0) + ((c.rgb[3 * i]! + c.rgb[3 * i + 1]! + c.rgb[3 * i + 2]!) / 3) * 2 * Math.PI * px * px);
  }
  assert.equal(by.size, f.near.n, "every star is drawn");
  assert.ok(Math.max(...by.values()) <= NEAR_CLIP * 1.001);
  assert.ok(by.get(30)! > 5 * by.get(0)!, "the Sun-like one outshines a dwarf");
  assert.ok(Math.min(...by.values()) > 0.3, `the faintest still marks the picture: ${Math.min(...by.values())}`);
});

test("to the eye, a red dwarf twenty parsecs off is not seen and a Sun-like star just is", () => {
  const f = localField("k", near, null);
  const l = localLight(f, EYE, PIXEL_SR, "eye", 0);
  assert.equal(l.times, 1);
  const px = (i: number) => {
    const lux = (f.near.lux_1pc[3 * i]! + f.near.lux_1pc[3 * i + 1]! + f.near.lux_1pc[3 * i + 2]!) / 3;
    const d2 = [0, 1, 2].reduce((n, k) => n + (f.near.at_pc[3 * i + k]! - EYE[k]!) ** 2, 0);
    return (lux / d2) * l.scale / PIXEL_SR;
  };
  assert.ok(px(0) < 0.05, `${px(0)}`);
  assert.ok(px(30) > 0.5 && px(30) < 10, `${px(30)}`);
});

test("from far outside it the neighbourhood is no lit ball: the longer exposure is let go by then, read or not (UR5b)", () => {
  for (const f of [localField("k", near, sky(2400)), localField("k", near, sky(20)), localField("k", near, null)]) {
    const far = localLight(f, [0, -400, 160], PIXEL_SR, "lifted", 5000);
    assert.ok(Math.abs(far.times - 1) < 1e-9, `${far.times}`);
    const dwarfs = Array.from({ length: 30 }, (_, i) => f.near.lux_1pc[3 * i]! / (400 ** 2 + 160 ** 2));
    assert.ok((Math.max(...dwarfs) * far.scale) / PIXEL_SR < 0.1, "its red dwarfs do not show");
    assert.ok(localLight(f, EYE, PIXEL_SR, "lifted", 5000).times > 1.5);
  }
});

test("it says which near stars show: seven in ten of them clearly in the longer exposure, the faintest not", () => {
  const faint: NearStar = { id: "faint", at_pc: [3, 3, 0], stars: [{ luminosity_lsun: 1e-6, teff_k: 2500 }] };
  const f = localField("shown", [...near, faint], null);
  const { shown } = localLight(f, EYE, PIXEL_SR, "lifted", 0);
  assert.equal(shown.length, f.near.n);
  const clear = [...shown].filter((x) => x >= 0.999).length / shown.length;
  assert.ok(clear > 0.65 && clear < 0.8, `${clear} of them clear`);
  assert.ok(shown[f.near.address.indexOf("faint")]! < 0.05 && shown[f.near.address.indexOf("sun")]! > 1);
});
