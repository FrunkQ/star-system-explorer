// One wording for spans (FL1): every flight screen says how long something takes the same way.
import { test } from "node:test";
import assert from "node:assert/strict";
import { daySpanWords, spanWords, whenWords } from "../src/span.ts";

const DAY = 86400;

test("a span reads in seconds, minutes, hours, days up to two years, then years", () => {
  assert.equal(spanWords(40), "40 seconds");
  assert.equal(spanWords(1), "1 second");
  assert.equal(spanWords(12 * 60), "12 min");
  assert.equal(spanWords(5 * 3600), "5 hours");
  assert.equal(spanWords(DAY * 1.6), "38 hours");
  assert.equal(spanWords(2 * DAY), "2 days");
  assert.equal(spanWords(259 * DAY), "259 days");
  assert.equal(spanWords(700 * DAY), "700 days");
  assert.equal(spanWords(800 * DAY), "2.2 years");
  assert.equal(spanWords(3000 * DAY), "8.2 years");
  assert.equal(spanWords(340 * 365.25 * DAY), "340 years");
  assert.equal(spanWords(Number.POSITIVE_INFINITY), "never");
  assert.equal(spanWords(-5), "0 seconds", "never a negative span");
  // Days in, the same words out.
  assert.equal(daySpanWords(259), spanWords(259 * DAY));
});

test("a date reads from now: now within the hour, else in or ago", () => {
  assert.equal(whenWords(1800, 0), "now");
  assert.equal(whenWords(43 * DAY, 0), "in 43 days");
  assert.equal(whenWords(0, 3 * DAY), "3 days ago");
});
