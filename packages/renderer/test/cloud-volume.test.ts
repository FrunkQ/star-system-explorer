import assert from "node:assert/strict";
import { test } from "node:test";
import { BILLOW_N, billowBlock, VOLUME_TIERS, volumeScale } from "../src/gpu-cloud-volume.ts";

const block = (n: number): Uint8Array => {
  const g = billowBlock(n);
  let at = g.next();
  while (!at.done) at = g.next();
  return at.value as Uint8Array;
};

test("the billows are the same every time, fill their range and meet at the block's sides", () => {
  const n = BILLOW_N / 2;
  const [a, b] = [block(n), block(n)];
  assert.deepEqual(a, b);
  const [low, high] = a.reduce(([l, h], v) => [Math.min(l, v), Math.max(h, v)], [255, 0]);
  assert.ok(low < 40 && high > 215, `${low} to ${high}`);
  // No step across the side is larger than the steps within.
  const step = (x0: number, x1: number): number => {
    let sum = 0;
    for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) sum += Math.abs(a[(z * n + y) * n + x0]! - a[(z * n + y) * n + x1]!);
    return sum / n / n;
  };
  const within = Array.from({ length: n - 1 }, (_, x) => step(x, x + 1));
  assert.ok(step(n - 1, 0) <= 1.2 * Math.max(...within));
});

test("the cloud's own picture is held to its most pixels while the view moves, and whole at rest", () => {
  const t = VOLUME_TIERS.full;
  const [w, h] = [3840, 2160];
  const moving = volumeScale(t, w, h, undefined);
  assert.ok(Math.abs(w * h * moving * moving - t.most) < 1);
  assert.equal(volumeScale(t, w, h, 0), t.scale);
  assert.equal(volumeScale(t, 640, 360, undefined), t.scale);
});
