// The session clock, sse.clock/1 (TP3): whole seconds everywhere, years only read from it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CLOCK_SCHEMA, clockElapsed, clockFromSave, clockPace, clockRate, clockSaved, clockStarting, clockYears, fromYears, lookAt, makeNow, reopenAt, shiftTo, stepBy, universeSecond } from "../src/clock.ts";
import { YEAR_S } from "../src/intent.ts";

const AGE = fromYears(4.61e9);
const DAY = 86_400n;

test("a jump of exactly 14 days from a star's age lands on the same second of the day", () => {
  // TM3b's evidence for TP3: in a year double this read 01:40 for 01:39.
  const c = stepBy(clockStarting(AGE + 2n * DAY + 99n * 60n), 14n * DAY);
  assert.equal(c.now_s - AGE, 16n * DAY + 99n * 60n);
  assert.equal(c.view_s, c.now_s);
});

test("one-second steps stay distinct at the universe's present", () => {
  const present = 435_494_880_000_000_000n;
  let c = clockStarting(present);
  const seen = new Set<bigint>();
  for (let i = 0; i < 64; i++) (seen.add(c.view_s), (c = stepBy(c, 1n)));
  assert.equal(seen.size, 64);
  // As years a double cannot tell them apart; the clock never holds them so.
  assert.ok(new Set([...seen].map(clockYears)).size < 64);
});

test("looking elsewhere keeps the campaign's now; Make this now keeps the view", () => {
  const c0 = clockStarting(AGE);
  const looked = lookAt(c0, AGE + YEAR_S * 1000n);
  assert.equal(looked.now_s, AGE);
  assert.equal(looked.view_s, AGE + YEAR_S * 1000n);
  const made = makeNow(looked, looked.view_s);
  assert.equal(made.now_s, looked.view_s);
  assert.equal(made.epoch_s, AGE);
  assert.equal(clockElapsed(made), YEAR_S * 1000n);
});

test("moving to another system's present keeps the campaign's elapsed time exactly", () => {
  const c = stepBy(clockStarting(AGE), 17n * DAY + 3n);
  const other = fromYears(2.1e9);
  const moved = shiftTo(c, other);
  assert.equal(moved.epoch_s, other);
  assert.equal(moved.now_s - other, 17n * DAY + 3n);
  assert.equal(moved.view_s, moved.now_s);
  const kept = reopenAt(moved, fromYears(5e9));
  assert.equal(kept.now_s, kept.epoch_s);
  assert.equal(kept.view_s, kept.epoch_s);
});

test("years are a display read from seconds: whole years exact, the rest well under a second", () => {
  assert.equal(clockYears(YEAR_S * 4_610_000_000n), 4_610_000_000);
  assert.equal(clockYears(-YEAR_S * 3n), -3);
  assert.ok(Math.abs(clockYears(fromYears(1.25)) - 1.25) < 1e-12);
  assert.equal(universeSecond(1_000n, 5n), 1_005n);
  assert.equal(universeSecond(null, 5n), 5n);
});

test("rate and pace: a stopped clock is 0, never negative or NaN", () => {
  const c = clockStarting(AGE);
  assert.equal(clockRate(c, 86_400).rate, 86_400);
  assert.equal(clockRate(c, -3).rate, 0);
  assert.equal(clockRate(c, Number.NaN).rate, 0);
  assert.equal(clockPace(c, "stop-at").pace, "stop-at");
});

test("a save keeps seconds as digits and reopens stopped, to the second", () => {
  const big = 435_494_880_000_000_123n;
  const c = clockPace(clockRate(stepBy(clockStarting(big), 7n), 1e6), "catch");
  const kept = JSON.parse(JSON.stringify(clockSaved(c)));
  assert.equal(kept.schema, CLOCK_SCHEMA);
  assert.deepEqual(clockFromSave(kept, { view: 1, now: 1, epoch: 1 }), { ...c, rate: 0 });
});

test("a save from before TP3 is read from its years once; a clock with a rounded number in it is not trusted", () => {
  const old = clockFromSave(undefined, { view: 4.61e9 + 2, now: 4.61e9 + 1, epoch: 4.61e9 });
  assert.equal(old.view_s, fromYears(4.61e9 + 2));
  assert.equal(old.now_s, fromYears(4.61e9 + 1));
  assert.equal(old.epoch_s, fromYears(4.61e9));
  assert.equal(old.rate, 0);
  const bad = clockFromSave({ schema: CLOCK_SCHEMA, now_s: 1.5e17, view_s: "1", epoch_s: "1", pace: "free" }, { view: 3, now: 3, epoch: 3 });
  assert.equal(bad.view_s, fromYears(3));
});

test("the kernel is moved by the campaign's span, never sent the screens' own axis", async () => {
  const { campaignWrites } = await import("../src/clock.ts");
  const present = 435_494_880_000_000_000n;
  assert.deepEqual(campaignWrites(undefined, present, 0n), []);
  // Never set: the universe's present first, so the kernel's elapsed time is the campaign's.
  assert.deepEqual(campaignWrites(undefined, present, 14n * DAY), [present, present + 14n * DAY]);
  // Set by the Sol door on its own axis: moved from there, so the axes never mix.
  const sol = 63_115_200_000n + 27n * YEAR_S;
  assert.deepEqual(campaignWrites(sol, present, -3600n), [sol - 3600n]);
});

test("the universe's present is read from the stack's cosmology, exactly", async () => {
  const { presentSecond } = await import("../src/clock.ts");
  const { readFileSync } = await import("node:fs");
  const text = readFileSync(new URL("../../../packs/base-cosmology/pack.json", import.meta.url), "utf8");
  const digits = text.match(/"present_s":\s*(\d+)/)![1]!;
  assert.equal(presentSecond([{ id: "x" }, JSON.parse(text)]), BigInt(digits));
  assert.equal(presentSecond([{ provides: { other: { cosmology: { params: { present_s: 1.5 } } } } }]), null);
  assert.equal(presentSecond([]), null);
});
