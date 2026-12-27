// R1 acceptance: the governor holds its budget. Simulated devices (frame time
// = the plan's estimate × a device factor, with seeded jitter and a thermal
// slowdown) must settle at a level whose frames fit the budget, must not
// flicker between levels, and must climb back when the load lifts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FrameTimes, Governor, badge } from "../src/governor.ts";
import { estimateMs, maxLevel, plan, type RecipeDoc } from "../src/recipe.ts";
import { LIBRARY } from "../src/passes.ts";

const recipe: RecipeDoc = JSON.parse(readFileSync(new URL("../src/recipes/survey-relief.json", import.meta.url), "utf8"));
const PIXELS = 640 * 640; // a 320 px globe at device pixel ratio 2

/** A small seeded generator (mulberry32) for jitter. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function run(o: { tier: "canvas" | "gpu-basic"; factor: (frame: number) => number; frames: number; budget: number; seed?: number }) {
  const max = maxLevel(recipe, o.tier);
  const g = new Governor(max, { budget_ms: o.budget });
  const r = rng(o.seed ?? 7);
  const levels: number[] = [];
  const times: number[] = [];
  let changes = 0;
  for (let f = 0; f < o.frames; f++) {
    const p = plan(recipe, LIBRARY, o.tier, g.level);
    const ms = estimateMs(p, LIBRARY, PIXELS, { [p.tier]: o.factor(f) }) * (0.85 + 0.3 * r()) + (r() < 0.02 ? 40 : 0);
    times.push(ms);
    const ratio = Number.isFinite(g.ewma) ? g.ewma / estimateMs(p, LIBRARY, PIXELS) : null;
    if (g.sample(ms, (lv) => (ratio === null ? null : estimateMs(plan(recipe, LIBRARY, o.tier, lv), LIBRARY, PIXELS) * ratio))) changes++;
    levels.push(g.level);
  }
  return { levels, times, changes, g };
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

test("a fast device keeps full quality", () => {
  const { levels, changes } = run({ tier: "canvas", factor: () => 0.3, frames: 600, budget: 33.3 });
  assert.equal(changes, 0);
  assert.equal(levels.at(-1), 0);
});

test("a device slower than four frames a second is judged by its frames, not by the page's own work", () => {
  // A GPU in software on a slowed phone: 800 ms a frame at full quality, 10 ms of it the page's own work.
  const g = new Governor(5, { budget_ms: 33.3 });
  const t = new FrameTimes();
  let now = 0;
  let frames = 0;
  while (now < 15000) {
    if (g.sample(t.took(now, 10, true)) === "up") assert.fail("it never steps up");
    now += g.level === 5 ? 20 : 800;
    frames++;
  }
  assert.equal(g.level, 5, "every reduction is taken inside 15 s");
  assert.ok(frames > 20, `it kept drawing: ${frames} frames`);
});

test("a device measured quick keeps what it draws through a burst of slow frames, and gives way when they keep coming", () => {
  // What both of Alex's cards did while Earth's ground was read: runs of long frames between long stalls (27 Dec 2026).
  const times = new FrameTimes();
  const g = new Governor(3, { budget_ms: 16.9, sure: true });
  const run = (gaps: number[]) => gaps.forEach((gap) => g.sample(times.pace(gap, 5)));
  const quick = (n: number) => run(Array.from({ length: n }, () => 16.7));
  for (const burst of [[299, 551, 430, 480, 479, 488], [3808, 47, 33, 67, 123, 125], [2901, 5087, 113, 40, 107], [2080, 26, 23, 47, 1613, 26], [254, 128, 346, 39, 4654]]) {
    run(burst);
    quick(30);
  }
  assert.equal(g.level, 0);
  // A spell just too short, then quick frames while the average is still high (the RTX 4070's landing).
  run([...Array.from({ length: 21 }, (_, i) => 96 + 6 * i), 8, 6.7, 7.2, 7.7, 8]);
  quick(30);
  assert.equal(g.level, 0);
  // Without being measured quick, two long frames are enough: a press must not wait on them.
  const slow = new Governor(3, { budget_ms: 16.9 });
  [430, 480, 479].forEach((ms) => slow.sample(ms));
  assert.equal(slow.level, 1);
  // Slow for good: down within two seconds, at 25 ms a frame and at every other frame missing the screen's refresh.
  for (const gaps of [[25], [16.7, 33.4]]) {
    const h = new Governor(3, { budget_ms: 16.9, sure: true });
    let t = 0;
    for (let i = 0; h.level === 0 && t < 5000; i++) (h.sample(gaps[i % gaps.length]!), (t += gaps[i % gaps.length]!));
    assert.equal(h.level, 1);
    assert.ok(t < 2000, `${t} ms`);
  }
});

test("one hitch in quick frames is no step down; frames slow half the time are", () => {
  for (const hitch of [60, 120, 240]) {
    const g = new Governor(3, { budget_ms: 16.7 });
    for (let i = 0; i < 200; i++) g.sample(12);
    g.sample(hitch);
    // Now and then a frame just over the budget, as any screen has.
    for (let i = 0; i < 60; i++) g.sample(i % 9 === 4 ? 17.5 : 12);
    assert.equal(g.level, 0, `${hitch} ms`);
  }
  const half = new Governor(3, { budget_ms: 16.7 });
  for (let i = 0; i < 40; i++) half.sample(i % 2 ? 30 : 12);
  assert.ok(half.level >= 1);
  // One frame in four very long: the average never comes back under, so it steps, only later.
  const jerky = new Governor(3, { budget_ms: 16.7 });
  for (let i = 0; i < 60; i++) jerky.sample(i % 4 ? 12 : 60);
  assert.ok(jerky.level >= 1);
});

test("one long pause is not a slow frame, and frames that do not run on have only their own work", () => {
  const t = new FrameTimes();
  assert.equal(t.took(0, 5, true), 5);
  assert.equal(t.took(16, 5, true), 16);
  assert.equal(t.took(60016, 5, true), 5, "a hidden tab");
  assert.equal(t.took(60032, 5, true), 16);
  assert.equal(t.took(61032, 5, true), 1000, "long again soon after: the frames are slow");
  for (let i = 1; i <= 20; i++) t.took(61032 + 16 * i, 5, true);
  assert.equal(t.took(63000, 5, false), 5, "alone again after many quick ones");
  assert.equal(t.took(63016, 5, false), 5, "nothing asked for this frame straight after the last");
});

test("a slow device steps down until its frames fit the budget, then holds", () => {
  // About four times slower than the reference: full quality would take ~100 ms a frame.
  const { levels, times, changes } = run({ tier: "canvas", factor: () => 4, frames: 900, budget: 33.3 });
  const settled = times.slice(-300);
  assert.ok(median(settled) <= 33.3, `median ${median(settled).toFixed(1)} ms within 33.3`);
  assert.ok(levels.at(-1)! > 0, "it had to reduce");
  assert.ok(changes <= 6, `no flicker: ${changes} changes`);
  assert.equal(new Set(levels.slice(-300)).size, 1, "steady over the last 300 frames");
});

test("thermal throttling part way through: it steps down again, and climbs back when it cools", () => {
  // GPU estimates are small on the reference device; this phone is ~6x slower cool and ~20x when hot.
  const hot = (f: number) => (f < 300 ? 6 : f < 1500 ? 20 : 6);
  const { levels, times } = run({ tier: "gpu-basic", factor: hot, frames: 4000, budget: 33.3, seed: 11 });
  const before = levels[299]!;
  const during = levels[1499]!;
  assert.ok(during > before, `stepped down when hot (${before} to ${during})`);
  assert.ok(median(times.slice(1200, 1500)) <= 33.3, "held the budget while hot");
  assert.ok(levels.at(-1)! < during, `climbed back when cool (${during} to ${levels.at(-1)})`);
  assert.ok(median(times.slice(-300)) <= 33.3);
});

test("a device on the edge does not flicker: a step up that has to be taken back waits longer next time", () => {
  // Level 0 just over budget, level 1 well under: a naive governor would bounce.
  const { changes } = run({ tier: "canvas", factor: () => 0.52, frames: 6000, budget: 33.3, seed: 3 });
  assert.ok(changes <= 8, `${changes} changes in 6000 frames`);
});

test("the badge says nothing at full quality, and what was reduced and why otherwise", () => {
  assert.equal(badge({ reductions: [], ewma_ms: 10, budget_ms: 33.3 }).reduced, false);
  const b = badge({ reductions: ["Drawn at three-quarter resolution.", "Grid lines off."], ewma_ms: 48.2, budget_ms: 33.3, lift: "A faster device would lift it." });
  assert.equal(b.short, "Reduced: Grid lines off");
  assert.deepEqual(b.detail, ["Drawn at three-quarter resolution.", "Grid lines off.", "This device was taking about 48 ms a frame against a budget of 33 ms (30 a second)."]);
  assert.equal(b.lift, "A faster device would lift it.");
});

test("at the plainest setting and still over budget, the badge says so", () => {
  const b = badge({ reductions: ["Drawn at a quarter of full resolution."], ewma_ms: 41, budget_ms: 33.3, at_floor: true });
  assert.equal(b.short, "Over budget at the plainest setting");
  assert.match(b.detail.join(" "), /still slower than the budget/);
  assert.equal(badge({ reductions: ["Drawn at a quarter of full resolution."], ewma_ms: 30, budget_ms: 33.3, at_floor: true }).short, "Reduced: Drawn at a quarter of full resolution");
});

// 7 Dec 2026: on a GPU working in software the land view's frames took half a second; counted in frames, each step down
// took fourteen of them (seven seconds) and the page waited on every one. Slow frames count by their time.
test("frames far over budget step down in the same wall time as frames at budget would", () => {
  const g = new Governor(5, { budget_ms: 33.3 });
  let frames = 0;
  let ms = 0;
  while (g.level < 5 && frames < 200) (g.sample(500), frames++, (ms += 500));
  assert.equal(g.level, 5);
  assert.ok(frames <= 17, `${frames} frames (${ms} ms) to the floor`);
  // Just over the budget nothing changes: ten frames over make a step, as before.
  const h = new Governor(5, { budget_ms: 33.3 });
  let n = 0;
  while (h.level === 0 && n < 100) (h.sample(34), n++);
  assert.equal(n, 10);
});

test("one slow frame just after a step does not bring the next step", () => {
  const g = new Governor(3, { budget_ms: 16.9 });
  while (g.level === 0) g.sample(24);
  for (let i = 0; i < 4; i++) g.sample(10); // settling
  g.sample(120);
  for (let i = 0; i < 60; i++) g.sample(12);
  assert.equal(g.level, 1, "the frames after it fit the budget");
  // Slow from the first frame on, it steps as soon as it ever did: two frames of half a second.
  const slow = new Governor(3, { budget_ms: 16.9 });
  slow.sample(500);
  assert.equal(slow.sample(500), "down");
});
