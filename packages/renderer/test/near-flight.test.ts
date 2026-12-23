// A flight through near clouds holds its brightness (the second film on a real card, 22 Dec 2026: the picture went
// black or pink for a frame as the eye went through a cloud a few parsecs wide, or a wide one drew level with it).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cloudMeter, type Metered } from "../src/galaxy-light.ts";
import { nearVolumes, widths, type VolumeKind } from "../src/near-volumes.ts";
import { aheadShare, LEVEL } from "../src/soft-volumes.ts";
import type { Vec3 } from "../src/frames.ts";

/** Test data, not physics: clouds in a slab along the way, clumpy enough that the smallest are black by themselves. */
function clouds(seed: number, value: number): VolumeKind {
  const at: number[] = [];
  for (let i = 0; i < 160; i++) {
    const r = (k: number) => ((Math.sin((i + 1) * (12.9898 + k) + seed) * 43758.5453) % 1 + 1) % 1;
    at.push(10 * r(1) - 1, 4 * r(2) - 2, 3 * r(3) - 1.5);
  }
  const shape = Float32Array.from(at.filter((_, i) => i % 3 === 0).flatMap(() => [0.16, 0.16, 0.09, 0, 0, 0]));
  const n = shape.length / 6;
  const s = Math.cbrt(0.4 * 0.4 * 0.3);
  return { at: Float32Array.from(at), sigma: new Float32Array(n).fill(s), shape, value: new Float32Array(3 * n).fill(value), wide: widths(shape, () => true), look: { children: 7, apart: 0.75, clumpy: 1, deepest: 5, from: 0.1 }, seed };
}

test("the reading moves smoothly all the way through the clouds: no frame is a flash", () => {
  const glow = clouds(3, 1);
  const dark = clouds(8, 0.1);
  const near = nearVolumes("f", { glow: [glow], dark: [dark] }, 1200);
  const w: Metered = {
    at: glow.at,
    sigma: glow.sigma,
    shape: glow.shape,
    lum: Float64Array.from(glow.sigma, (s) => 8 * Math.PI * Math.PI * s * s),
    gives: near.gives.glow,
    dust: { at: dark.at, sigma: dark.sigma, shape: dark.shape, depth: dark.value, gives: near.gives.dark },
  };
  const forward: Vec3 = [1, 0, 0];
  let last = 0;
  let worst = 0;
  for (let i = 0; i <= 500; i++) {
    const eye: Vec3 = [1 + i * 0.002, 0.1, 0.05];
    const c = near.cloud(eye, { forward, half: 0.7 });
    const read = cloudMeter(w, 1, { eye, forward, up: [0, 0, 1], fovY: Math.PI / 4, aspect: 1.6 }, c);
    assert.ok(read > 0);
    if (last) worst = Math.max(worst, Math.abs(Math.log2(read / last)));
    last = read;
  }
  assert.ok(worst < 0.06, `${worst} stops in one step`);
});

test("a volume drawing level with the eye thins to nothing before it is behind", () => {
  assert.equal(aheadShare(0, 1), 0);
  assert.equal(aheadShare(-1, 1), 0);
  assert.equal(aheadShare(LEVEL, 1), 1);
  assert.ok(aheadShare(LEVEL / 2, 1) === 0.5);
});
