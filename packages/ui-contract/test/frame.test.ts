// The one frame's sums (track UF1): the scale bar's unit ladder and round numbers, jog to the mark before or after,
// the sprung shuttle's notches and winds, and the date in words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { constant, frameDate, jogTo, markAt, roundDown125, frameScale, scaleUnit, shuttleNotch, windTo, type FrameMark } from "../src/index.ts";

const PC = constant("pc");
const AU = constant("au");
const LY = constant("c") * constant("yr_julian");

test("the scale bar's unit picks itself from the bar's length, largest first", () => {
  assert.equal(scaleUnit(3e6 * PC), "Mpc");
  assert.equal(scaleUnit(20e3 * PC), "kpc");
  assert.equal(scaleUnit(4.2 * LY), "ly");
  assert.equal(scaleUnit(30 * AU), "AU");
  assert.equal(scaleUnit(12_000e3), "km");
  assert.equal(scaleUnit(250), "m");
});

test("a bar is a round 1, 2 or 5 of its unit, never longer than asked", () => {
  assert.equal(roundDown125(7.3), 5);
  assert.equal(roundDown125(19), 10);
  assert.equal(roundDown125(0.034), 0.02);
  // A galaxy 60 kpc across drawn 600 px wide: 0.1 kpc a pixel, so 140 px is 14 kpc and the bar is 10 kpc, 100 px.
  const b = frameScale((0.1e3 * PC), 140)!;
  assert.equal(b.unit, "kpc");
  assert.equal(b.value, 10);
  assert.ok(Math.abs(b.px - 100) < 1e-9, `px ${b.px}`);
  assert.equal(b.words, "10 kiloparsecs");
  assert.ok(b.px <= 140);
  assert.equal(b.other, "ly");
});

test("a press gives the other common unit of the same size", () => {
  const b = frameScale(0.1e3 * PC, 140, true)!;
  assert.equal(b.unit, "ly");
  assert.ok(b.px <= 140 && b.px > 28, `px ${b.px}`);
  assert.match(b.words, /light years$/);
  const au = frameScale((2 * AU) / 140, 140, true)!;
  assert.equal(au.unit, "lmin");
});

test("no scale, no bar", () => {
  assert.equal(frameScale(0.5 / 140)!.words, "50 cm");
  assert.equal(frameScale(0.006 / 140)!.words, "5 mm");
  assert.equal(frameScale(null), null);
  assert.equal(frameScale(0), null);
  assert.equal(frameScale(Number.NaN), null);
});

const MARKS: FrameMark[] = [
  { t: 0.4, label: "First stars", kind: "era" },
  { t: 3.1, label: "Merger", kind: "event" },
  { t: 13.8, label: "Now", kind: "now" },
];

test("jog lands on the mark before or after, never a stride, and stops at the ends", () => {
  assert.equal(jogTo(MARKS, 5, 1)?.label, "Now");
  assert.equal(jogTo(MARKS, 5, -1)?.label, "Merger");
  // Sitting on a mark, jog leaves it.
  assert.equal(jogTo(MARKS, 3.1, 1)?.label, "Now");
  assert.equal(jogTo(MARKS, 3.1, -1)?.label, "First stars");
  assert.equal(jogTo(MARKS, 13.8, 1), null);
  assert.equal(jogTo(MARKS, 0.1, -1), null);
});

test("the shuttle is sprung: the middle is still, further is faster, three notches each way", () => {
  assert.equal(shuttleNotch(0), 0);
  assert.equal(shuttleNotch(0.1), 0);
  assert.equal(shuttleNotch(0.3), 1);
  assert.equal(shuttleNotch(-0.6), -2);
  assert.equal(shuttleNotch(1), 3);
  const span = { min: 0.2, max: 13.8, rates: [0.1, 0.5, 2] as const };
  assert.equal(windTo(span, 5, 0, 10), 5);
  assert.ok(Math.abs(windTo(span, 5, 1, 2) - 5.2) < 1e-12);
  assert.ok(Math.abs(windTo(span, 5, -3, 1) - 3) < 1e-12);
  // Kept inside the span.
  assert.equal(windTo(span, 13, 3, 10), 13.8);
  assert.equal(windTo(span, 1, -3, 10), 0.2);
});

test("the date reads in words, and a moment's place along the line", () => {
  assert.equal(frameDate(13.8, "gyr"), "13.8 billion years after the Big Bang");
  assert.equal(frameDate(0.4, "gyr"), "400 million years after the Big Bang");
  assert.equal(markAt({ min: 0, max: 10 }, 5), 0.5);
  assert.equal(markAt({ min: 0, max: 10 }, 12), 1);
});
