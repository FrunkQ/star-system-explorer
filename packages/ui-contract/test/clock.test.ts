// The session clock, sse.clock/2 (TP3): whole seconds everywhere, years only read from it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CLOCK_SCHEMA, ageYears, atAge, clockElapsed, clockFromSave, clockPace, clockRate, clockSaved, clockStarting, clockYears, fromYears, lookAt, makeNow, reopenAt, stepBy } from "../src/clock.ts";
import { PRESENT_S, fromPresent, sincePresent } from "../src/present.ts";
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

test("a date is a date: another system's star reads its own age at it, and a kept look-ahead reopens there", () => {
  // One axis (TP2): nothing moves when the chart shows another system; only the star's age read from the date does.
  const c = stepBy(clockStarting(PRESENT_S), 17n * DAY + 3n);
  const sol = PRESENT_S - fromYears(4.567e9);
  const young = PRESENT_S - fromYears(2.1e9);
  // An age in years is a display: read back, it is good to a year double's grain there (tens of seconds), never kept.
  const back = atAge(sol, ageYears(c.now_s, sol)) - c.now_s;
  assert.ok(back <= 64n && back >= -64n, `${back}`);
  assert.ok(Math.abs(ageYears(c.now_s, young) - 2.1e9 - 17 / 365.25) < 1e-5);
  const kept = reopenAt(c, fromYears(5e9));
  assert.equal(kept.now_s, kept.epoch_s);
  assert.equal(kept.view_s, kept.epoch_s);
});

test("years are a display read from seconds: whole years exact, the rest well under a second", () => {
  assert.equal(clockYears(YEAR_S * 4_610_000_000n), 4_610_000_000);
  assert.equal(clockYears(-YEAR_S * 3n), -3);
  assert.ok(Math.abs(clockYears(fromYears(1.25)) - 1.25) < 1e-12);
  assert.equal(ageYears(YEAR_S * 7n + 1_000n, 1_000n), 7);
  assert.equal(atAge(1_000n, 7), YEAR_S * 7n + 1_000n);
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
  assert.deepEqual(clockFromSave(kept), { ...c, rate: 0 });
});

test("a save with no clock, or a rounded number in it, gives none: the fresh clock stays", () => {
  assert.equal(clockFromSave(undefined), null);
  assert.equal(clockFromSave({ schema: CLOCK_SCHEMA, now_s: 1.5e17, view_s: "1", epoch_s: "1", pace: "free" }), null);
  // sse.clock/1 counted from the viewed star's birth; read as universe seconds it would land near the Big Bang.
  assert.equal(CLOCK_SCHEMA, "sse.clock/2");
  assert.equal(clockFromSave({ schema: "sse.clock/1", now_s: "100", view_s: "100", epoch_s: "0", pace: "free" }), null);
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

test("seconds from the present are exact plain numbers for 285 million years either side", () => {
  assert.equal(PRESENT_S % 64n, 0n, "the present is a whole multiple of a double's step there");
  assert.equal(BigInt(Number(PRESENT_S)), PRESENT_S);
  const later = PRESENT_S + 9_007_199_254_740_000n;
  assert.equal(fromPresent(sincePresent(later)), later);
  assert.equal(sincePresent(PRESENT_S - 43_200n), -43_200);
});
