// What the landing film's first look in 4K found (log TV11-TV13): the tube's lines, round glows, a belly hottest at its nose.
import { test } from "node:test";
import assert from "node:assert/strict";
import { blurReads } from "../src/glare-blur.ts";
import { TUBE_LINES, tubeSize } from "../src/gpu-tube.ts";
import { bellyMean } from "../src/surface-lander.ts";

test("the tube has no more lines than a tube, keeps the screen's shape, and never draws finer than the screen", () => {
  assert.deepEqual(tubeSize(3840, 2160), [1920, TUBE_LINES]);
  assert.deepEqual(tubeSize(1280, 720), [1280, 720]);
  assert.deepEqual(tubeSize(0, 0), [1, 1]);
});

test("a blur shares out all its light, ends too faint to see, and is the same blur with its reads paired", () => {
  const n = 9;
  const [one, two] = [blurReads(n, false), blurReads(n, true)];
  for (const b of [one, two]) assert.ok(Math.abs(b.middle + 2 * b.reads.reduce((s, r) => s + r.share, 0) - 1) < 1e-9);
  assert.ok(one.reads.at(-1)!.share / one.middle < 1e-4, "its end is not a hundredth of its height");
  const spread = (b: typeof one) => b.reads.reduce((s, r) => s + r.share * r.at, 0);
  assert.ok(Math.abs(spread(one) - spread(two)) < 1e-9, "paired reads stand where the pair's light does");
  assert.equal(two.reads.length * 2, one.reads.length);
});

test("a belly's mean glow is a part of its nose's, and more of it the hotter the belly", () => {
  const [cool, hot] = [bellyMean(1200), bellyMean(2000)];
  assert.ok(cool > 0 && cool < hot && hot < 1, `${cool}, ${hot}`);
  assert.equal(bellyMean(0), 1);
});
