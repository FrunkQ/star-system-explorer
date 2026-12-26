// Lightning as events (WX2): when, where, how large and how forked, the same for the picture and the sound.
import test from "node:test";
import assert from "node:assert/strict";
import { flashesBetween, flashGlow, flashShape, FLASHES_A_SECOND, withinCap, type FlashAsk } from "../src/index.ts";

const storm: FlashAsk = { key: "borneo", rate_m2_s: 3e-11, reach_m: 3e4, cloud_m: 3000, widest_m: 1e5 };

test("the flashes come at the kernel's rate, unevenly, and the same whenever they are asked for", () => {
  const all = flashesBetween(storm, 0, 20000);
  const want = storm.rate_m2_s * Math.PI * storm.reach_m ** 2 * 20000;
  assert.ok(Math.abs(all.length - want) < 4 * Math.sqrt(want), `${all.length} against ${want}`);
  const gaps = all.slice(1).map((f, i) => f.at_s - all[i]!.at_s);
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  assert.ok(Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length) > 0.7 * mean, "never a beat");
  const part = flashesBetween(storm, 7003, 9017);
  assert.deepEqual(part, all.filter((f) => f.at_s >= 7003 && f.at_s < 9017));
  assert.deepEqual(flashesBetween({ ...storm, rate_m2_s: 0 }, 0, 100), []);
});

test("most flashes are one strike; a few run on, never wider than their cloud", () => {
  const all = flashesBetween(storm, 0, 100000);
  const small = all.filter((f) => f.size_m < 2 * storm.cloud_m).length / all.length;
  assert.ok(small > 0.4 && small < 0.8, `${small}`);
  assert.ok(all.every((f) => f.size_m <= storm.widest_m && f.size_m >= storm.cloud_m));
  assert.ok(all.some((f) => f.size_m > 5e4));
});

test("a large flash forks and drops more strikes; a small one reaches the ground once", () => {
  const f = flashesBetween(storm, 0, 1000)[0]!;
  const one = flashShape({ ...f, size_m: 3000 }, 3000, 5);
  assert.equal(one.strikes, 1);
  assert.equal(one.forks, 0);
  assert.equal(one.stretches[0]!.a[2], 0);
  assert.ok(Math.max(...one.stretches.map((s) => s.b[2])) > 1800);
  const big = flashShape({ ...f, size_m: 1e5 }, 3000, 25);
  assert.ok(big.strikes > 3 && big.forks > 5, `${big.strikes} strikes, ${big.forks} forks`);
  assert.ok(big.stretches.every((s) => s.b[2] >= 0));
  assert.deepEqual(flashShape({ ...f, size_m: 1e5 }, 3000, 25), big);
});

test("the screen never changes more than three times in a second, and gently under reduced motion", () => {
  const busy = flashesBetween({ ...storm, rate_m2_s: 5e-9 }, 0, 60);
  const shown = withinCap(busy);
  assert.ok(busy.length > 3 * shown.length || busy.length > 200);
  for (let i = FLASHES_A_SECOND; i < shown.length; i++) assert.ok(shown[i]!.at_s - shown[i - FLASHES_A_SECOND]!.at_s >= 1 - 1e-9);
  const f = busy.find((x) => x.strokes.length > 2)!;
  // One rise, then only down: its later strokes keep the glow, never a new jump.
  let last = flashGlow(f, 0);
  for (let t = 0.005; t < 2; t += 0.005) {
    const v = flashGlow(f, t);
    assert.ok(v <= last + 1e-9);
    last = v;
  }
  for (let t = 0; t < 3; t += 0.02) assert.ok(flashGlow(f, t, true) <= 0.35 + 1e-9);
});
