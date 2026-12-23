// VP5 acceptance: sharpen at rest (SSE4-visual-polish-design.md 8.4). Nothing happens while moving or for half a
// second after; then jittered frames up to the tier's count, or until the time budget; any movement drops back at once.
import { test } from "node:test";
import assert from "node:assert/strict";
import { REST_AFTER_MS, REST_BUDGET_MS, REST_FRAMES, RestClock, restJitter } from "../src/still.ts";

test("frames by tier: more on the richer tiers, one supersampled frame on a canvas, none in words", () => {
  assert.equal(REST_FRAMES.text, 0);
  assert.equal(REST_FRAMES.canvas, 1);
  assert.ok(REST_FRAMES["gpu-ultra"] >= REST_FRAMES["gpu-high"]);
  assert.ok(REST_FRAMES["gpu-basic"] >= 8, "Light gets the most from resting");
});

test("jitter: the first frame unshifted, then a Halton spread within half a pixel, never repeating", () => {
  assert.deepEqual(restJitter(0), [0, 0]);
  const seen = new Set<string>();
  for (let k = 1; k < 32; k++) {
    const [x, y] = restJitter(k);
    assert.ok(x >= -0.5 && x < 0.5 && y >= -0.5 && y < 0.5);
    seen.add(`${x},${y}`);
  }
  assert.equal(seen.size, 31);
  // Spread: the mean offset is near zero.
  const mx = Array.from({ length: 16 }, (_, k) => restJitter(k + 1)[0]).reduce((a, b) => a + b, 0) / 16;
  assert.ok(Math.abs(mx) < 0.05);
});

test("waits half a second, then refines to the tier's count", () => {
  const c = new RestClock({ frames: 4 });
  c.moved(0);
  assert.equal(c.state, "waiting");
  assert.equal(c.next(REST_AFTER_MS - 1), null);
  assert.equal(c.dueIn(100), REST_AFTER_MS - 100);
  let t = REST_AFTER_MS;
  const ks: number[] = [];
  for (;;) {
    const s = c.next(t);
    if (!s) break;
    ks.push(s.k);
    c.done(t + 10, 10);
    t += 16;
  }
  assert.deepEqual(ks, [0, 1, 2, 3]);
  assert.equal(c.state, "sharp");
  assert.equal(c.frames, 4);
  assert.equal(c.dueIn(t), Infinity);
});

test("movement drops back at once and starts the wait again", () => {
  const c = new RestClock({ frames: 8 });
  c.moved(0);
  c.next(600);
  c.done(610, 10);
  assert.equal(c.state, "sharpening");
  c.moved(700);
  assert.equal(c.state, "waiting");
  assert.equal(c.frames, 0);
  assert.equal(c.next(800), null);
  assert.equal(c.next(1200)?.k, 0);
});

test("a slow device stops at the time budget, keeping what it averaged", () => {
  const c = new RestClock({ frames: 32 });
  c.moved(0);
  let t = REST_AFTER_MS;
  let n = 0;
  for (;;) {
    const s = c.next(t);
    if (!s) break;
    t += 700;
    c.done(t, 700);
    n++;
  }
  assert.equal(c.state, "sharp");
  assert.ok(n >= 2 && n < 32);
  assert.ok(t - REST_AFTER_MS <= REST_BUDGET_MS + 700);
});

test("no frames (spinning, or words only): never rests", () => {
  const c = new RestClock({ frames: 0 });
  c.moved(0);
  assert.equal(c.state, "moving");
  assert.equal(c.next(10_000), null);
  c.aim(REST_FRAMES["gpu-high"], 0);
  assert.equal(c.state, "waiting");
});

// On a software GPU the processor hands a frame over in milliseconds and the GPU draws it for seconds; the next frame is
// asked for only once the last is drawn, so the gap between two is the frame's real time (9 to 10 Dec 2026, run-through
// e2e: frames handed over in 20 ms took 2 to 5 s each, and the page answered nothing meanwhile).
test("a GPU-bound device: the gap between frames is their time, kept for the next rest; one over the budget never refines", () => {
  const c = new RestClock({ frames: 16 });
  c.moved(0);
  let t = REST_AFTER_MS;
  const ks: number[] = [];
  for (;;) {
    const s = c.next(t);
    if (!s) break;
    ks.push(s.k);
    c.done(t + 20, 20); // the processor's part only
    t += 2000; // the next is asked for once the GPU has drawn this one
  }
  assert.deepEqual(ks, [0], "a 2 s frame: one refining frame within the 3 s budget, not 16");
  // The next rest knows the device: still one frame at 2 s.
  c.moved(t);
  assert.equal(c.next(t + REST_AFTER_MS)?.k, 0);
  // A device whose frame alone passes the budget does not refine at all.
  const slow = new RestClock({ frames: 16 });
  slow.moved(0);
  assert.equal(slow.next(REST_AFTER_MS)?.k, 0);
  slow.done(REST_AFTER_MS + 20, 20);
  assert.equal(slow.next(REST_AFTER_MS + 5000), null, "5 s for a frame: stops");
  slow.moved(10_000);
  assert.equal(slow.next(10_000 + REST_AFTER_MS), null, "and the next rest does not start one");
  assert.equal(slow.state, "sharp");
  // Refused, the guess halves (2.5 s), so the rest after tries one frame again and learns afresh.
  slow.moved(20_000);
  assert.equal(slow.next(20_000 + REST_AFTER_MS)?.k, 0);
  // A gap far past any frame (a hidden tab) is not learned.
  const hid = new RestClock({ frames: 16 });
  hid.moved(0);
  assert.equal(hid.next(REST_AFTER_MS)?.k, 0);
  hid.done(REST_AFTER_MS + 20, 20);
  assert.equal(hid.next(REST_AFTER_MS + 60_000)?.k, undefined, "past the budget in time: stops");
  hid.moved(70_000);
  assert.equal(hid.next(70_000 + REST_AFTER_MS)?.k, 0, "but the minute is not taken for a frame");
});

// The moving frame's own cost shows as lateness: the first refining frame, due half a second after the move, is asked for
// seconds later because the page was waiting on the GPU (10 Dec 2026, run-through e2e: due at 0.5 s, asked at 4.1 s).
test("a first refining frame asked for late learns the device's frame from the delay", () => {
  const c = new RestClock({ frames: 16 });
  c.moved(0);
  assert.equal(c.next(REST_AFTER_MS + 4000), null, "4 s late: a frame costs more than the budget, so none");
  const ok = new RestClock({ frames: 16 });
  ok.moved(0);
  assert.equal(ok.next(REST_AFTER_MS + 5)?.k, 0, "on time: refines as before");
});

// Slow frames leave the page as much time as they take: the next is due only after a wait as long as the last frame,
// and that wait is not counted as frame time (10 Dec 2026, run-through e2e).
test("after a slow refining frame the next waits as long as it took, and the wait is not learned as frame time", () => {
  const c = new RestClock({ frames: 16, budget_ms: 10_000 });
  c.moved(0);
  let t = REST_AFTER_MS;
  assert.equal(c.next(t)?.k, 0);
  c.done(t + 20, 20);
  t += 800; // the GPU drew it in 0.8 s
  assert.equal(c.next(t)?.k, 1);
  c.done(t + 20, 20);
  assert.equal(c.dueIn(t + 20), 780, "waits 0.8 s from the frame's start");
  t += 800 + 800; // the wait, then the frame's own 0.8 s
  assert.equal(c.next(t)?.k, 2);
  assert.equal(c.dueIn(t), 800, "still 0.8 s: the wait was not counted as frame time");
  // A fast device never waits.
  const f = new RestClock({ frames: 4 });
  f.moved(0);
  f.next(REST_AFTER_MS);
  f.done(REST_AFTER_MS + 5, 5);
  f.next(REST_AFTER_MS + 16);
  assert.equal(f.dueIn(REST_AFTER_MS + 16), 0);
});

// A refining frame may ask for shaders the moving picture did not have; they are built in the background and the mean
// waits for them (Jupiter's globe, 23 Dec 2026: counted as a move, rest and movement took turns without end).
test("a refining frame held for its shaders: the mean starts again at once, and the wait is not learned as frame time", () => {
  const c = new RestClock({ frames: 16 });
  c.moved(0);
  assert.equal(c.next(REST_AFTER_MS)?.k, 0);
  c.held();
  assert.equal(c.state, "waiting");
  assert.equal(c.dueIn(REST_AFTER_MS + 2500), 0, "due as soon as the shaders are there");
  assert.equal(c.next(REST_AFTER_MS + 2500)?.k, 0, "from the first frame again");
  c.done(REST_AFTER_MS + 2505, 5);
  assert.equal(c.next(REST_AFTER_MS + 2516)?.k, 1, "2.5 s of building is not a slow frame");
  assert.equal(c.dueIn(REST_AFTER_MS + 2516), 0);
});
