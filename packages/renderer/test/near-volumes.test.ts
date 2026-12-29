import { test } from "node:test";
import assert from "node:assert/strict";
import { NEAR, nearVolumes, widths, type VolumeKind } from "../src/near-volumes.ts";
import { volumeTile } from "../src/volume-tile.ts";
import { cloudMeter, GALAXY_CLOUDS } from "../src/galaxy-light.ts";
import { keptShare } from "../src/soft-volumes.ts";
import type { Vec3 } from "../src/frames.ts";

// Test data, not physics: round clouds of width 1 that split twice.
const LOOK = { children: 5, apart: 0.75, clumpy: 0.5, deepest: 2, from: 0.1 };
function kind(places: Vec3[], value: Vec3 = [3, 2, 1]): VolumeKind {
  const shape = Float32Array.from(places.flatMap(() => [1, 1, 1, 0, 0, 0]));
  return { at: Float32Array.from(places.flat()), sigma: new Float32Array(places.length).fill(1), shape, value: Float32Array.from(places.flatMap(() => value)), wide: widths(shape, () => true), look: LOOK, seed: 5 };
}
const VIEW = { forward: [1, 0, 0] as Vec3, half: 0.6 };

test("the noise block's mean is 1, so it only moves what is there, and it is the same block every time", () => {
  const t = volumeTile();
  let sum = 0;
  let wisps = 0;
  for (const b of t.bytes) (sum += (b * t.top) / 255), (wisps += b * t.top > 2 * 255 ? 1 : 0);
  assert.ok(Math.abs(sum / t.bytes.length - 1) < 0.005, `${sum / t.bytes.length}`);
  assert.ok(wisps / t.bytes.length > 0.03 && wisps / t.bytes.length < 0.25, "a little of it is dense");
  assert.equal(volumeTile().bytes, t.bytes);
});

test("far off there is nothing to add, and near it the places are given from a point close to the eye", () => {
  const near = nearVolumes("n", { glow: [kind([[0, 0, 0]])], dark: [] }, 100);
  assert.equal(near.cloud([-50, 0, 0], VIEW), null);
  const c = near.cloud([-4, 0, 0], VIEW)!;
  assert.ok(c.live!.count >= 5);
  for (let i = 0; i < c.live!.count; i++) {
    const x = c.at[3 * i]! - c.origin[0];
    assert.ok(x > 0 && x < 9, `${x} ahead of the eye`);
  }
  assert.notEqual(near.cloud([-3.9, 0, 0], VIEW)!.live!.stamp, c.live!.stamp, "the buffers are written again");
});

/** What a line of sight straight ahead meets of these clouds, the fog and all: the light through each at its nearest. */
function ahead(c: NonNullable<ReturnType<ReturnType<typeof nearVolumes>["cloud"]>>): number {
  let sum = 0;
  for (let i = 0; i < c.live!.count; i++) {
    const s = c.sigma[i]!;
    const y = c.at[3 * i + 1]! - c.origin[1];
    const z = c.at[3 * i + 2]! - c.origin[2];
    sum += c.weight![i]! * c.rgb[3 * i]! * Math.exp((-0.5 * (y * y + z * z)) / (s * s));
  }
  return sum;
}

test("going into a cloud its light turns to fog and out again without a jump", () => {
  const one = { ...kind([[0, 0, 0]]), look: { ...LOOK, deepest: 1 } };
  const near = nearVolumes("n", { glow: [one], dark: [] }, 100);
  let last = ahead(near.cloud([-3, 0, 0], VIEW)!);
  let fogged = false;
  for (let x = -2.98; x < 1; x += 0.02) {
    const c = near.cloud([x, 0, 0], VIEW)!;
    const now = ahead(c);
    assert.ok(Math.abs(now - last) < 0.35, `${last} to ${now} at ${x}`);
    const end = c.live!.count - 1;
    if (c.sigma[end]! > 0.79 * Math.hypot(...([0, 1, 2].map((k) => c.at[3 * end + k]! - c.origin[k]!) as Vec3)) * 40) fogged = true;
    last = now;
  }
  assert.ok(fogged, "inside, part of it is fog");
});

test("a cloud passed to one side thins away and does not go out as its middle goes behind", () => {
  const one = { ...kind([[0, 2.4, 0]]), look: { ...LOOK, deepest: 1 } };
  const near = nearVolumes("n", { glow: [one], dark: [] }, 100);
  // The clouds' own weights, the fog left out (its light is the cloud's that is let go, and grows as they thin).
  const things = (x: number) => {
    // So wide a view that nothing is left out for being off its edge.
    const c = near.cloud([x, 0, 0], { ...VIEW, half: 3 });
    let sum = 0;
    for (let i = 0; c && i < c.live!.count; i++) if (c.phase![4 * i + 3]! >= 0) sum += c.weight![i]! * c.rgb[3 * i]! * c.sigma[i]! ** 2;
    return sum;
  };
  const start = things(-2);
  assert.ok(start > 0.5, `there to begin with: ${start}`);
  let last = start;
  for (let x = -1.99; x < 2.5; x += 0.01) {
    const now = things(x);
    assert.ok(Math.abs(now - last) < 0.03 * start, `${last} to ${now} at ${x}`);
    last = now;
  }
  assert.equal(last, 0, "and behind the eye it is not drawn");
});

test("memory is bounded by the budget, not by how many clouds there are", () => {
  const places = Array.from({ length: 4000 }, (_, i): Vec3 => [(i % 20) * 2, (Math.floor(i / 20) % 20) * 2 - 20, Math.floor(i / 400) * 2 - 10]);
  const near = nearVolumes("n", { glow: [kind(places)], dark: [kind(places)] }, 300);
  for (let x = -5; x < 20; x++) {
    near.cloud([x, 0, 0], VIEW);
    const s = near.stats();
    assert.ok(s.glow <= 301 && s.dark <= 301, `${s.glow} and ${s.dark}`);
    assert.ok(s.bytes < 1.5e6, `${s.bytes} bytes`);
  }
  assert.equal(near.stats().bytes_each, 216);
  assert.ok(NEAR.layings <= 2, "each laying is another read a dot");
});

test("inside an even haze the meter reads the haze's own brightness, not all its light at once", () => {
  // A lattice of round emitters filling the space round the eye: every way it looks there is the same light.
  const at: number[] = [];
  const N = 12;
  for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) for (let k = -N; k <= N; k++) if (i * i + j * j + k * k <= N * N) at.push(i, j, k);
  const n = at.length / 3;
  const w = { at: Float32Array.from(at), lum: new Float64Array(n).fill(1), sigma: new Float32Array(n).fill(0.8) };
  const read = cloudMeter(w, 1, { eye: [0, 0, 0], forward: [1, 0, 0], up: [0, 0, 1], fovY: Math.PI / 4, aspect: 1.6 });
  // One lumen in each unit cube over a radius N: L = j R, j = 1 / (4 pi) per steradian.
  const want = (N + 0.5) / (4 * Math.PI);
  assert.ok(Math.abs(read / want - 1) < 0.1, `${read} against ${want}`);
});

test("a star cluster well inside our galaxy is points, not a ball: many of them, each narrower than a pixel, taking little of the room", () => {
  // A middling cluster, 2.5 pc over 1.18 wide, from 400 pc (kpc), where the picture asks for three times the room there is.
  const s = 0.0025 / 1.18;
  const PIXEL = 0.7 / 1080;
  const one = (x: number, look = GALAXY_CLOUDS.cluster): VolumeKind => ({ ...kind([[x, 0, 0]]), sigma: Float32Array.of(s), shape: Float32Array.of(s * s, s * s, s * s, 0, 0, 0), wide: Float32Array.of(s), look, plain: true });
  assert.ok(keptShare(s / 0.4 / 3, GALAXY_CLOUDS.cluster) === 0, "nothing of it is left whole");
  const c = nearVolumes("n", { glow: [one(0)], dark: [] }, 100).cloud([-0.4, 0, 0], VIEW)!;
  assert.ok(c.live!.count >= 12, `${c.live!.count} stars`);
  for (let i = 0; i < c.live!.count; i++) assert.ok(c.sigma[i]! / 0.4 < PIXEL / 2, `a star ${c.sigma[i]! / 0.4 / PIXEL} pixels wide`);
  // Room for six clouds holds all of a cluster's stars; were each to take a cloud's room it would not.
  assert.ok(nearVolumes("n", { glow: [one(0)], dark: [] }, 6).cloud([-0.4, 0, 0], VIEW)!.live!.count >= 12);
  const whole = nearVolumes("n", { glow: [one(0, { ...GALAXY_CLOUDS.cluster, room: 1 })], dark: [] }, 6).cloud([-0.4, 0, 0], VIEW);
  assert.ok((whole?.live!.count ?? 0) <= 6);
});
