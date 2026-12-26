// The ground's sounds (AS3, AS4): the same moment makes the same samples, and each follows what makes it.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Falls, SoundAir } from "../src/index.ts";
import { hullSound, hullSpeaks, newHull, type HullSpec } from "../../sound/src/hull.ts";
import { knockHz, rainLoop, rainLoudness } from "../../sound/src/rain-sound.ts";
import { survivesTo, thunder } from "../../sound/src/thunder.ts";
import { ABOUT_A_PERSON, windDb, windVoice } from "../../sound/src/wind-sound.ts";
import { keyedStream } from "../src/index.ts";

const RATE = 22050;
const air = (density: number, speed: number, loss: number): SoundAir => ({
  temperature_k: 288,
  pressure_bar: 1,
  density_kg_m3: density,
  gases: {},
  // Losses grow with pitch squared.
  bands: [63, 125, 250, 500, 1000, 2000, 4000, 8000].map((hz) => ({ hz, speed_m_s: speed, loss_per_m: loss * (hz / 1000) ** 2 })),
  voice: { tract_hz: 1, fold_share: 1, shout_pa: 1, shout_reach_m: 1 },
});
const earth = air(1.2, 340, 6e-4);
const flash = (x: number, size_m = 9000) => ({ key: "t", at_s: 0, x, y: 0, size_m, strokes: [{ t: 0, share: 1 }] });
const peak = (y: Float32Array, from = 0, to = y.length) => y.subarray(from, to).reduce((m, v) => Math.max(m, Math.abs(v)), 0);

test("thunder comes late by its distance, is one long roll and not clicks, and repeats exactly", () => {
  const t = thunder(flash(3000), 2000, earth, RATE)!;
  assert.ok(t.delay_s > 7 && t.delay_s < 10, `${t.delay_s}`);
  assert.deepEqual(thunder(flash(3000), 2000, earth, RATE)!.samples, t.samples);
  // The first few seconds: hardly a silent moment.
  const win = Math.floor(RATE * 0.02);
  let still = 0;
  const top = peak(t.samples);
  for (let i = 0; i < 150; i++) if (peak(t.samples, i * win, (i + 1) * win) < 0.02 * top) still++;
  assert.ok(still < 30, `${still} silent of 150`);
  assert.ok(peak(thunder(flash(12000), 2000, earth, RATE)!.samples) < top);
  assert.equal(thunder(flash(3000), 2000, { ...earth, density_kg_m3: 0 }, RATE), null);
});

test("far sound keeps only its low notes", () => {
  assert.ok(survivesTo(earth, 10000) < survivesTo(earth, 1000));
  assert.equal(survivesTo(earth, 1), 8000);
});

test("wind doubles to 18 decibels more, and thick air carries more of it", () => {
  assert.ok(Math.abs(windDb(20, earth) - windDb(10, earth) - 18.06) < 0.1);
  assert.ok(windDb(5, air(65, 410, 1e-5)) > windDb(5, earth) + 14);
  assert.equal(windVoice(0, earth, ABOUT_A_PERSON).gain, 0);
  // A breeze over a helmet is under hearing: felt, not played.
  assert.equal(windVoice(5, earth, ABOUT_A_PERSON).bands[4]!.gain, 0);
});

const falls = (o: Partial<Falls>): Falls => ({ kind: "rain", of: "water", rate_mm_h: 40, width_m: 0.0025, largest_m: 0.006, fall_m_s: 7.4, count_m3: 180, extinction_m: 1e-3, splash: 0.5, splash_height_m: 0.02, density_kg_m3: 1000, viscosity_pa_s: 1e-3, ...o });
test("fat slow drops knock lower than quick small ones, and snow is silent", () => {
  assert.ok(knockHz(falls({})) > 5 * knockHz(falls({ width_m: 0.0095, fall_m_s: 1.6 })));
  assert.equal(rainLoudness(falls({ kind: "snow" }), earth), 0);
  assert.ok(rainLoudness(falls({}), earth) > rainLoudness(falls({ count_m3: 20 }), earth));
  const loop = rainLoop(falls({}), earth, RATE, 1);
  assert.ok(peak(loop) <= 1 && peak(loop) > 0.4, `${peak(loop)}`);
});

const hull: HullSpec = { key: "h", radius_m: 2.5, thick_m: 0.006, metal_m_s: 5100, metal_ring: 0.7, parts: 300 };
test("metal gives only on new ground; joints rub both ways; a steady load is quiet", () => {
  const run = (m: ReturnType<typeof newHull>, from: number, to: number) => {
    const r = keyedStream("moments");
    const kinds: string[] = [];
    for (let i = 1; i <= 300; i++) kinds.push(...hullSpeaks(m, from + ((to - from) * i) / 300, 0.1, r).map((e) => e.kind));
    return kinds;
  };
  const m = newHull(0.1);
  assert.ok(run(m, 0.1, 0.9).includes("crack"));
  const down = run(m, 0.9, 0.1);
  assert.ok(down.length > 0 && !down.includes("crack"), down.join());
  assert.ok(!run(m, 0.1, 0.85).includes("crack"));
  assert.equal(run(m, 0.85, 0.85).length, 0);
});
test("every kind of hull sound is finite, heard and the same each time", () => {
  for (const kind of ["tick", "ping", "crack", "creak", "groan", "bang"] as const) {
    const s = hullSound(hull, kind, 0.5, "1", RATE);
    assert.ok(s.samples.every(Number.isFinite) && peak(s.samples) > 0.1, kind);
    assert.deepEqual(hullSound(hull, kind, 0.5, "1", RATE).samples, s.samples);
  }
});
