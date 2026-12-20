// The sky's stars behind True (VP2, Y5c): light from the kernel's band magnitudes against the Sun's from 1 au, one
// conversion that every view draws, the eye's fade as each step arrives, and the long exposure's gain.
import { test } from "node:test";
import assert from "node:assert/strict";
import { adaptingWeights, longGain, seenLights, skyLight, starsBehind, starTint } from "../src/stars-behind.ts";
import { starsOverSite } from "../src/night-sky.ts";
import { holeSky, galactic, skyFrame } from "../src/hole-sky.ts";
import { constant, EYE_FADE_MS, mergeParts, readPoints, SKY_PARTS, SkyStore, type KeptSky, type SkyReader } from "../../ui-contract/src/index.ts";

const square = { to_galactic: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as [[number, number, number], [number, number, number], [number, number, number]] };

/** A kept sky of invented stars (no generated star is named): `mags` V magnitudes, all B − V 0.65. */
function kept(mags: number[], steps = [{ limit_mag: 6.5, n: mags.length, at_ms: 0 }], frame: KeptSky["frame"] = null): KeptSky {
  const n = mags.length;
  const points = readPoints({
    n,
    address: mags.map((_, i) => `test:${i}`),
    dir: mags.flatMap((_, i) => [Math.cos(i), Math.sin(i), 0]),
    distance_pc: mags.map(() => 10),
    light_time_yr: mags.map(() => 32.6),
    teff_k: mags.map(() => 5800),
    luminosity_lsun: mags.map(() => 1),
    double: mags.map(() => false),
    pinned: mags.map(() => false),
    mag: { V: mags, B: mags.map((m) => m + 0.65) },
  });
  return { key: "k", observer: "s", from: "system", xyz_pc: null, frame, points, sun_mag: { V: -26.76, B: -26.11 }, steps, limit_mag: 6.5, truncated: false, done: true, bytes: 0, read_ms: [] };
}
const mean = (s: Float32Array | number[], i: number) => (s[i]! + s[i + 1]! + s[i + 2]!) / 3;

test("a star's light is 10^(−0.4 (V − V_sun)): five magnitudes is a hundred times", () => {
  const { share } = skyLight(kept([0, 5]));
  assert.ok(Math.abs(mean(share, 0) / 10 ** (-0.4 * 26.76) - 1) < 1e-4, `${mean(share, 0)}`);
  assert.ok(Math.abs(mean(share, 0) / mean(share, 3) - 100) < 1e-2);
});

test("a star's tint keeps its light: the channels average to one", () => {
  for (const t of [3000, 5800, 20000]) {
    const c = starTint(t);
    assert.ok(Math.abs((c[0] + c[1] + c[2]) / 3 - 1) < 1e-9);
  }
});

test("one star is equally bright in the system's True, the globe's frame, Land and behind a black hole", () => {
  const sky = kept([2.5]);
  const sys = starsBehind(sky, square).share;
  const lit = seenLights(sky)[0]!.share;
  // Land under the Sun from 1 au: its light passes through unchanged.
  const [site] = starsOverSite({ stars: seenLights(sky), frame: square, tilt_deg: 10, orbit_phase_deg: 0, sun_hour_deg: 0, lat_deg: 0, host_lsun: 1, orbit_m: constant("au") });
  for (let c = 0; c < 3; c++) {
    assert.equal(sys[c], lit[c]);
    assert.ok(Math.abs(site!.light[c] - lit[c]) <= 1e-6 * lit[c]);
  }
  // Behind a black hole: radiance over the patch times its texel's solid angle gives back π times the same light.
  const toward = galactic(0, 0);
  const fr = skyFrame(toward);
  const d = seenLights(sky)[0]!.dir;
  const tilt = (d[0] * fr.right[0] + d[1] * fr.right[1] + d[2] * fr.right[2]) / -(d[0] * fr.back[0] + d[1] * fr.back[1] + d[2] * fr.back[2]);
  const { sky: hs } = holeSky("t", d, seenLights(sky), [], { size: 64, half: 0.1 + Math.abs(tilt), wholeW: 8 });
  const texel = (2 * (0.1 + Math.abs(tilt))) / 64;
  let sum = 0;
  for (let i = 0; i < hs.patch.data.length; i += 4) sum += hs.patch.data[i]! + hs.patch.data[i + 1]! + hs.patch.data[i + 2]!;
  assert.ok(Math.abs((sum * texel * texel) / (Math.PI * (lit[0] + lit[1] + lit[2])) - 1) < 0.02);
});

test("directions are turned from galactic into the system's frame", () => {
  const turned = { to_galactic: [[0, 1, 0], [-1, 0, 0], [0, 0, 1]] as typeof square.to_galactic };
  const sky = kept([3]);
  sky.points.dir.set([0, 1, 0]);
  const { dirs } = starsBehind(sky, turned);
  // The system frame is the transpose: galactic +y is this frame's −x.
  assert.deepEqual([...dirs].map((x) => Math.round(x) + 0), [-1, 0, 0]);
});

test("each step fades up as the eye adapts, brightest first; a place already kept shows at once", () => {
  const sky = kept([1, 2, 5, 6], [
    { limit_mag: 4, n: 2, at_ms: 1000 },
    { limit_mag: 6.5, n: 4, at_ms: 3000 },
  ]);
  const mid = adaptingWeights(sky, 3000 + EYE_FADE_MS / 2);
  assert.equal(mid.settled, false);
  assert.deepEqual([...mid.weight!].map((w) => Math.round(w * 100) / 100), [1, 1, 0.5, 0.5]);
  const start = adaptingWeights(sky, 1000);
  assert.deepEqual([...start.weight!], [0, 0, 0, 0]);
  assert.equal(adaptingWeights(sky, 3000 + EYE_FADE_MS).settled, true);
  // Opened after both steps were kept: no fade.
  assert.equal(adaptingWeights(sky, 3100, 3050).settled, true);
});

test("the store reads each place once, brightest step first, for every view that asks", async () => {
  const asks: Record<string, unknown>[] = [];
  const reader: SkyReader = {
    universe: { id: "u", seed: "s" },
    async skyFromHere(ask) {
      // A star step comes in SKY_PARTS parts; each part answers its own stars (here every SKY_PARTS-th, from the
      // faintest), and the store merges them brightest first.
      if (ask.part === 0) asks.push(ask);
      const lim = Number(ask.limit_mag);
      const all = [1, 3, 5, 6].filter((m) => m <= lim);
      const mags = all.filter((_, i) => (all.length - 1 - i) % SKY_PARTS === ask.part);
      const k = kept(mags);
      return { ok: true, sky: { points: { n: mags.length, address: [...k.points.address], dir: [...k.points.dir], distance_pc: mags.map(() => 1), light_time_yr: mags.map(() => 1), teff_k: mags.map(() => 5800), luminosity_lsun: mags.map(() => 1), double: mags.map(() => false), pinned: mags.map(() => false), mag: { V: mags, B: mags } }, sun_mag: { V: -26.76 }, limit_mag: lim } };
    },
  };
  const store = new SkyStore();
  const heard: number[] = [];
  const [a, b] = await Promise.all([store.until(reader, "sys", 6.5), store.until(reader, "sys", 6)]);
  store.read(reader, "sys", (k) => heard.push(k.points.n));
  assert.equal(a, b);
  assert.deepEqual(asks.map((x) => x.limit_mag), [4, 5.5, 6.5], "three reads in all, the brightest first");
  assert.ok(asks.every((x) => x.galaxies === false && x.points === true));
  assert.deepEqual(heard, [4], "a kept place is heard at once, whole");
  assert.deepEqual(a.steps.map((s) => s.n), [2, 3, 4]);
});

test("systems with no place in the galaxy share one read of the Sun's sky", async () => {
  const asks: Record<string, unknown>[] = [];
  const reader: SkyReader = {
    universe: { id: "u", seed: "s" },
    async skyFromHere(ask) {
      if (ask.part === 0) asks.push(ask);
      if (ask.observer) return { ok: false, code: "bad_address", message: "no place in the galaxy" };
      const lim = Number(ask.limit_mag);
      const mags = ask.part === 0 ? [1, 5].filter((m) => m <= lim) : [];
      return { ok: true, sky: { points: { n: mags.length, address: mags.map(String), dir: mags.flatMap(() => [1, 0, 0]), distance_pc: mags, light_time_yr: mags, teff_k: mags, luminosity_lsun: mags, double: mags.map(() => false), pinned: mags.map(() => false), mag: { V: mags } }, sun_mag: { V: -26.76 }, limit_mag: lim } };
    },
  };
  const store = new SkyStore();
  const a = await store.until(reader, "one", 6.5);
  const b = await store.until(reader, "two", 6.5);
  assert.equal(a.from, "sun");
  assert.equal(b.points, a.points, "the same stars, kept once");
  assert.deepEqual(asks.filter((x) => !x.observer).map((x) => x.limit_mag), [4, 5.5, 6.5], "the Sun's sky read once, brightest step first");
});

test("a star step's parts merge into one list, brightest first, ties by address, with every column kept in step", () => {
  const part = (mags: number[], names: string[], cut = false) => ({
    points: { n: mags.length, address: names, dir: names.flatMap((_, i) => [i, mags[i]!, 0]), distance_pc: mags.map((m) => m * 10), light_time_yr: mags, teff_k: mags.map((m) => 1000 * m), luminosity_lsun: mags, double: mags.map((m) => m > 4), pinned: names.map((a) => a === "p"), mag: { V: mags, B: mags.map((m) => m + 0.5) } },
    sun_mag: { V: -26.76 },
    limit_mag: 6.5,
    truncated: cut,
  });
  const m = mergeParts([part([2, 5], ["b", "c"]), part([], []), part([1, 5, 6], ["a", "a2", "p"], true)]);
  assert.equal(m.points.n, 5);
  assert.deepEqual(m.points.address, ["a", "b", "a2", "c", "p"]);
  assert.deepEqual(m.points.mag.V, [1, 2, 5, 5, 6]);
  assert.deepEqual(m.points.mag.B, [1.5, 2.5, 5.5, 5.5, 6.5]);
  assert.deepEqual(m.points.teff_k, [1000, 2000, 5000, 5000, 6000]);
  assert.deepEqual(m.points.pinned, [false, false, false, false, true]);
  assert.deepEqual(m.points.dir, [0, 1, 0, 0, 2, 0, 1, 5, 0, 1, 5, 0, 2, 6, 0]);
  assert.equal(m.truncated, true, "cut where any part was cut");
});

test("the long exposure fills the nth brightest star's pixel to white, and never dims", () => {
  const share = new Float32Array([1e-12, 1e-12, 1e-12, 1e-9, 1e-9, 1e-9]);
  const px = 1e-3;
  const g = longGain(share, px, 2);
  assert.ok(Math.abs(((Math.PI * 1e-12) / (px * px)) * g - 1) < 1e-3);
  assert.equal(longGain(new Float32Array([1, 1, 1]), px, 1), 1);
});
