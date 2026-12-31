// The giants' cloud pictures give way on a slow device (PRESS3, stir-pace.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { FramePace, nextRows } from "../src/stir-pace.ts";

const run = (gaps: number[]) => {
  const p = new FramePace();
  let t = 0;
  p.frame(t);
  for (const g of gaps) p.frame((t += g));
  return p.slow;
};
const of = (n: number, ms: number) => Array.from({ length: n }, () => ms);

test("a page held at a few frames a second is slow; a quick one, with its stalls, is not", () => {
  assert.equal(run(of(40, 250)), true, "4 frames a second for 10 s");
  assert.equal(run(of(600, 16.7)), false, "60 a second");
  assert.equal(run(of(300, 33)), false, "30 a second, a steady laptop");
  // As the RTX 4070 does while a still is carried or a world read: long stalls among quick frames.
  assert.equal(run([...of(60, 16.7), 3000, ...of(60, 16.7), 900, 1200, ...of(120, 16.7)]), false, "stalls among quick frames");
  assert.equal(run([2500, 2500]), false, "two stalls are not a pace");
  assert.equal(run(of(12, 250)), false, "three seconds is not long enough");
});

test("a slow device stays slow for the visit, and a rest starts the judging again", () => {
  const p = new FramePace();
  let t = 0;
  for (let i = 0; i < 12; i++) p.frame((t += 250));
  p.rest();
  t += 60000;
  for (let i = 0; i < 12; i++) p.frame((t += 250));
  assert.equal(p.slow, false, "two short slow spells either side of a rest are not one long one");
  for (let i = 0; i < 12; i++) p.frame((t += 250));
  assert.equal(p.slow, true);
  for (let i = 0; i < 600; i++) p.frame((t += 16.7));
  assert.equal(p.slow, true, "kept");
});

test("a band of the folds is halved when it held the card past a frame, and grows back to its most", () => {
  assert.equal(nextRows(64, 60, 64), 32);
  assert.equal(nextRows(1, 60, 64), 1);
  assert.equal(nextRows(32, 10, 64), 32);
  assert.equal(nextRows(32, 2, 64), 64);
  assert.equal(nextRows(64, 2, 64), 64);
});
