// AS2: a clip through a world's own air. The airs are the kernel's own answers (the area golden).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { airPath, airWords, bandAt, type SoundAir } from "../src/index.ts";
import { carry, fft, levelled, recolour, repitch, throughAir } from "../../sound/src/path.ts";

const golden = readFileSync(new URL("../../../tests/golden/areas/sound.jsonl", import.meta.url), "utf8");
const airs = new Map<string, SoundAir>();
for (const line of golden.trim().split("\n")) {
  const r = JSON.parse(line);
  const read = r.data ? r : (r.response ?? r.ok ?? r);
  if (read.data?.air) airs.set(read.world, read.data.air);
}
const air = (w: string) => airs.get(w) ?? assert.fail(`no air for ${w}`);

const RATE = 16000;
/** A buzz at `note` Hz ringing at `ring` Hz: a vowel with one resonance. */
function vowel(note: number, ring: number, s = 0.5): Float32Array {
  const x = new Float32Array(RATE * s);
  const w = (2 * Math.PI * ring) / RATE;
  const r = Math.exp((-Math.PI * 80) / RATE);
  let a = 0;
  let b = 0;
  const every = Math.round(RATE / note);
  for (let i = 0; i < x.length; i++) {
    const y = (i % every === 0 ? 1 : 0) + 2 * r * Math.cos(w) * a - r * r * b;
    b = a;
    a = y;
    x[i] = y * 0.1;
  }
  return x;
}
function spectrum(x: Float32Array): { hz: (k: number) => number; mag: Float64Array } {
  const n = 8192;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < Math.min(n, x.length); i++) re[i] = x[i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / Math.min(n, x.length)));
  fft(re, im);
  return { hz: (k) => (k * RATE) / n, mag: Float64Array.from({ length: n / 2 }, (_, k) => Math.hypot(re[k]!, im[k]!)) };
}
/** Where the sound is strongest, Hz, smoothed over a note's spacing. */
function ring(x: Float32Array, note: number): number {
  const s = spectrum(x);
  const half = Math.round(note / 2 / s.hz(1));
  let best = 0;
  let top = 0;
  for (let k = half; k < s.mag.length - half; k++) {
    let e = 0;
    for (let j = -half; j <= half; j++) e += s.mag[k + j]! ** 2;
    if (e > top) [top, best] = [e, k];
  }
  return s.hz(best);
}
/** How long until the sound repeats, as a pitch, Hz. */
function noteOf(x: Float32Array): number {
  let best = 0;
  let top = 0;
  for (let lag = Math.round(RATE / 300); lag < RATE / 60; lag++) {
    let e = 0;
    for (let i = 2000; i < 5000; i++) e += x[i]! * x[i + lag]!;
    if (e > top * 1.02) [top, best] = [e, lag];
  }
  return RATE / best;
}
const loud = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

test("a clip heard close by in the air it was made in is the same clip", () => {
  const x = vowel(125, 700);
  const y = throughAir(x, RATE, airPath(air("Earth"), air("Earth"), 1));
  assert.equal(y.length, x.length);
  let worst = 0;
  for (let i = 0; i < x.length; i++) worst = Math.max(worst, Math.abs(x[i]! - y[i]!));
  assert.ok(worst < 1e-6, String(worst));
  assert.deepEqual(airWords(airPath(air("Earth"), air("Earth"), 1)), []);
});

test("light air lifts a voice's colour and leaves its note; heavy cold air sinks it", () => {
  const x = vowel(125, 700);
  for (const world of ["Mars", "Titan", "Jupiter"]) {
    const p = airPath(air("Earth"), air(world), 1);
    const y = recolour(x, RATE, p.colour);
    assert.ok(Math.abs(ring(y, 125) / 700 / p.colour - 1) < 0.12, `${world}: rings at ${ring(y, 125)}, wanted ${700 * p.colour}`);
    assert.ok(Math.abs(noteOf(y) / 125 - 1) < 0.02, `${world}: note ${noteOf(y)}`);
  }
  assert.ok(airPath(air("Earth"), air("Jupiter"), 1).colour > 2);
  assert.ok(airPath(air("Earth"), air("Titan"), 1).colour < 0.65);
});

test("thick air weighs a voice's note down", () => {
  const p = airPath(air("Earth"), air("Venus"), 1);
  assert.ok(p.note > 0.85 && p.note < 0.95, String(p.note));
  const y = repitch(vowel(125, 700), RATE, p.note);
  assert.ok(Math.abs(noteOf(y) / (125 * p.note) - 1) < 0.02, String(noteOf(y)));
});

test("a speaker keeps its own pitch and colour", () => {
  const p = airPath(air("Earth"), air("Titan"), 1, "speaker");
  assert.equal(p.colour, 1);
  assert.equal(p.note, 1);
  assert.ok(p.push > 1);
});

test("the air takes from each pitch just what the kernel says", () => {
  const p = airPath(air("Mars"), air("Mars"), 5);
  const loss = (hz: number) => {
    const x = Float32Array.from({ length: RATE }, (_, i) => Math.sin((2 * Math.PI * hz * i) / RATE));
    return loud(carry(x, RATE, p).slice(4000, 12000)) / loud(x);
  };
  for (const hz of [125, 1000, 4000]) {
    const want = bandAt(p.bands, hz, 1 / 5).left;
    assert.ok(Math.abs(loss(hz) / want - 1) < 0.02, `${hz}: ${loss(hz)} against ${want}`);
  }
  assert.ok(loss(4000) < loss(125));
});

test("on Mars high notes arrive before low ones", () => {
  const p = airPath(air("Mars"), air("Mars"), 100);
  assert.ok(p.smear_s > 0.004 && p.smear_s < 0.03, String(p.smear_s));
  assert.equal(p.bands.at(-1)!.late_s < p.bands[0]!.late_s, true);
  assert.ok(airWords(p).some((w) => w.includes("early")));
});

test("raising a faint sound says by how much", () => {
  const x = vowel(125, 700);
  const y = throughAir(x, RATE, airPath(air("Earth"), air("Mars"), 2));
  const { samples, raised_db } = levelled(y, x);
  assert.ok(raised_db > 30 && raised_db < 55, String(raised_db));
  assert.ok(samples.every((v) => Math.abs(v) <= 1));
});
