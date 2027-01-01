// The speed mark (speed-mark.ts): what a film says of its speed, and that it doesn't flicker.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_SPEED, SPEED_HOLDS_S, speedShown, speedStep, speedMarkWords } from "../src/speed-mark.ts";
import { ridePlan, rideSpeed } from "../src/ride.ts";
import { SCREEN_COMMANDS, driveCommand } from "../src/index.ts";

test("true speed says nothing; faster says how many times; far faster says time gone by in a second", () => {
  for (const r of [0, 1, 1.2, NaN]) assert.equal(speedMarkWords(r), null);
  assert.deepEqual([1.5, 2, 5, 180].map(speedMarkWords), ["×1.5", "×2", "×5", "×180"]);
  assert.equal(speedMarkWords(3600), "60 min a second");
  assert.equal(speedMarkWords(243 * 86400), "243 days a second");
  // The Saturn V film's own shots.
  assert.deepEqual([4.91, 5.95, 5.3, 4, 1].map(speedStep), [5, 6, 5, 4, 1]);
  assert.deepEqual([1.3, 9.8, 97, 110, 140].map(speedStep), [1.5, 10, 100, 100, 150]);
});

test("a film that slows all the way holds each figure long enough to read, and says nothing the moment it is at true speed", () => {
  let s = NO_SPEED;
  let up = 0;
  const kept: number[] = [];
  for (let k = 0; k < 60 * 10; k++) {
    const t = k / 60;
    const rate = Math.max(1, 100 * Math.exp(-t / 1.5));
    const n = speedShown(s, rate, t, "down");
    if (n.rate !== s.rate) {
      if (s.rate > 1 && n.rate > 1) kept.push(t - up);
      assert.ok(n.rate < s.rate || s.rate === 1, "only ever slower");
      if (n.rate === 1) assert.ok(rate < 1.25 && rate > 1.22, `gone at once, at ${rate}`);
      up = t;
    }
    s = n;
  }
  assert.equal(s.rate, 1);
  assert.ok(kept.length > 3 && kept.every((x) => x >= SPEED_HOLDS_S - 1e-6), `${kept}`);
});

test("a cut changes it at once; the next shot's speed read a moment before the cut is not said", () => {
  let s = speedShown(NO_SPEED, 1, 0, "pad");
  for (const t of [1, 1.1, 1.2]) s = speedShown(s, 5, t, "pad");
  assert.equal(s.rate, 1);
  s = speedShown(s, 5, 1.21, "climb");
  assert.equal(s.rate, 5);
  s = speedShown(s, 6, 1.3, "push");
  assert.equal(s.rate, 6);
  s = speedShown(s, 1, 1.4, "staging");
  assert.equal(s.rate, 1);
  // A dip back to true speed forgets the asking; a real speeding up is said, a third of a second on.
  s = speedShown(s, 3, 2, "staging");
  s = speedShown(s, 1, 2.1, "staging");
  s = speedShown(s, 3, 4, "staging");
  assert.equal(s.rate, 1);
  assert.equal(speedShown(s, 3, 4.4, "staging").rate, 3);
});

test("a ride says each run's steady speed, and nothing at a rest or under reduced motion", () => {
  const ask = { ship: "s", from_s: 0, to_s: 86400 * 10, events: [], approach: {} };
  const p = ridePlan({ ...ask, reduced_motion: false });
  assert.ok(p.ok);
  const run = p.plan.runs[0]!;
  assert.equal(rideSpeed(p.plan, run.t0), 1, "waiting to start");
  const want = (run.s1 - run.s0) / (run.t1 - run.t0);
  for (const u of [0.1, 0.5, 0.9]) assert.equal(rideSpeed(p.plan, run.t0 + u * (run.t1 - run.t0)), want);
  const still = ridePlan({ ...ask, reduced_motion: true });
  assert.ok(still.ok);
  assert.equal(rideSpeed(still.plan, still.plan.runs[0]!.t0 + 0.1), 1);
});

test("the game master's switch is a command", async () => {
  assert.ok(SCREEN_COMMANDS.some((c) => c.id === "speed_marks"));
  const got: boolean[] = [];
  const seat = { speedMarks: (on: boolean) => void got.push(on) } as never;
  await driveCommand(seat, "speed_marks", { on: false });
  await driveCommand(seat, "speed_marks", { on: true });
  assert.deepEqual(got, [false, true]);
});
