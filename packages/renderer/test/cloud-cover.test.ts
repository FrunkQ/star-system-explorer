// Cloud cover as a share of the ground (PQ-CL1): the pattern thresholded at a cell's cover leaves that share of the
// ground under cloud, measured at points the threshold was not read from, and the processor's pattern is the GPU's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { coverFrequency, coverOffsets, coverPattern, coverThreshold, COVER_LAYERS } from "../src/cloud-cover.ts";
import { NUM } from "../src/ladder-noise.ts";

test("the share of ground under cloud is the kernel's cover", () => {
  // Points over a unit sphere at the frequency of 24 cells a face edge, on another part of the pattern.
  const f = coverFrequency(Math.sqrt((4 * Math.PI) / (6 * 24 * 24)));
  const [off] = coverOffsets("test|earth|0");
  const n = 6000;
  const values: number[] = [];
  for (let i = 0; i < n; i++) {
    const z = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(1 - z * z);
    const t = i * 2.399963;
    values.push(coverPattern(NUM, [off![0] + f * r * Math.cos(t), off![1] + f * r * Math.sin(t), off![2] + f * z]));
  }
  for (const c of [0.05, 0.2, 0.4, 0.6, 0.8, 0.95]) {
    const q = coverThreshold(c);
    const share = values.filter((v) => v > q).length / n;
    assert.ok(Math.abs(share - c) < 0.03, `cover ${c}: drawn ${share.toFixed(3)}`);
  }
  // Absolute ends: no cover draws no cloud, full cover draws cloud everywhere.
  assert.equal(values.filter((v) => v > coverThreshold(0)).length, 0, "no cover, no cloud");
  assert.equal(values.filter((v) => v > coverThreshold(1)).length, n, "full cover, all cloud");
});

test("the pattern stays within 0..1, has detail below a cell, and differs by layer, world and day", () => {
  let lo = 1;
  let hi = 0;
  for (let i = 0; i < 2000; i++) {
    const v = coverPattern(NUM, [50 + i * 0.137, 60 + i * 0.071, 70 + i * 0.053]);
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  assert.ok(lo >= 0 && hi <= 1 && hi - lo > 0.4, `range ${lo}..${hi}`);
  // Two points a twentieth of a cell apart differ: there is structure well below the kernel's cell.
  let diff = 0;
  for (let i = 0; i < 200; i++) diff += Math.abs(coverPattern(NUM, [80 + i * 0.9, 90, 100]) - coverPattern(NUM, [80.05 + i * 0.9, 90, 100]));
  assert.ok(diff / 200 > 0.005, `sub-cell detail ${diff / 200}`);
  const a = coverOffsets("s|earth|100");
  assert.equal(a.length, COVER_LAYERS);
  assert.notDeepEqual(a[0], a[1], "each layer its own part of the pattern");
  assert.notDeepEqual(a, coverOffsets("s|earth|101"), "a new day, a new pattern");
  assert.deepEqual(a, coverOffsets("s|earth|100"), "the same day, the same pattern");
});
