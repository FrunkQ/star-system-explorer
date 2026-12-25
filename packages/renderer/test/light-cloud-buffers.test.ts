// WebGPU refuses a pipeline of more than 8 vertex buffers, and WebGL2 (all a machine without a graphics card draws with)
// allows 16, so only a count catches it: the galaxy was black on a real card (22 Dec 2026, UR3c).
import { test } from "node:test";
import assert from "node:assert/strict";
import type { InterleavedBufferAttribute, Sprite } from "three/webgpu";
import { makeLightClouds, type LightCloud } from "../src/gpu-light-cloud.ts";
import { volumeTile } from "../src/volume-tile.ts";

const WEBGPU_MAX_VERTEX_BUFFERS = 8;
const WEBGPU_MAX_ATTRIBUTES = 16;
const N = 3;
const run = (n: number, from: number) => Float32Array.from({ length: n * N }, (_, i) => from + i);

/** A cloud that carries everything a cloud can. */
const full = (): LightCloud => ({
  key: "full",
  at: run(3, 0), sigma: run(1, 100), rgb: run(3, 200), shape: run(6, 300), weight: run(1, 400), phase: run(4, 500),
  gives: { within: run(1, 600), ease: 1 },
  detail: { tile: volumeTile(), finer: 2, layings: 2 },
  dust: { at: run(3, 0), sigma: run(1, 100), depth: run(3, 700), shape: run(6, 300), weight: run(1, 400), phase: run(4, 500), gives: { within: run(1, 600), ease: 1 } },
  order: { toward: [0, 0, 1], half: 1 },
  origin: [0, 0, 0], scale: 1, pixel_sr: 1e-6,
  live: { stamp: 1, count: N, dark: N },
});
const sprites = (c: LightCloud, made = makeLightClouds()) => made.objects([c]).filter((o) => (o as Sprite).isSprite) as Sprite[];
const buffers = (s: Sprite) => {
  const all = Object.values(s.geometry.attributes);
  return { attributes: all.length, buffers: new Set(all.map((a) => (a as InterleavedBufferAttribute).data ?? a)).size };
};

test("a cloud carrying everything stays inside WebGPU's 8 vertex buffers, light and dust", () => {
  const all = sprites(full());
  assert.ok(all.length > 2, "light and dust are both drawn");
  for (const s of all) {
    const b = buffers(s);
    assert.ok(b.attributes >= 10, `everything is carried (${b.attributes})`);
    assert.ok(b.buffers <= WEBGPU_MAX_VERTEX_BUFFERS, `${b.buffers} buffers`);
    assert.ok(b.attributes <= WEBGPU_MAX_ATTRIBUTES, `${b.attributes} attributes`);
  }
});

test("each number lands in its own place in the packed buffer, and a live cloud's is packed again when written", () => {
  const made = makeLightClouds();
  const c = full();
  const g = sprites(c, made)[0]!.geometry.attributes as unknown as Record<string, InterleavedBufferAttribute>;
  const read = (name: string, i: number) => Array.from({ length: g[name]!.itemSize }, (_, k) => g[name]!.data.array[i * g[name]!.data.stride + g[name]!.offset + k]);
  assert.deepEqual(read("cloudAt", 1), [3, 4, 5]);
  assert.deepEqual(read("cloudDiag", 1), [306, 307, 308]);
  assert.deepEqual(read("cloudOff", 1), [309, 310, 311]);
  assert.deepEqual(read("cloudPhase", 2), [508, 509, 510, 511]);
  assert.deepEqual(read("cloudWithin", 2), [602]);
  const v = g["cloudAt"]!.data.version;
  c.at[3] = -7;
  c.shape![9] = -8;
  made.objects([{ ...c, live: { ...c.live!, stamp: 2 } }]);
  assert.deepEqual(read("cloudAt", 1), [-7, 4, 5]);
  assert.deepEqual(read("cloudOff", 1), [-8, 310, 311]);
  assert.ok(g["cloudAt"]!.data.version > v, "it is sent again");
});

test("a cloud built in another's place finds its shaders still there: the old one goes a frame later", () => {
  const made = makeLightClouds();
  const gone: string[] = [];
  const one = (key: string) => {
    const all = made.objects([{ ...full(), key }]).filter((o) => (o as Sprite).isSprite) as Sprite[];
    all[0]!.material.addEventListener("dispose", () => gone.push(key));
    return all;
  };
  one("first");
  one("second");
  assert.deepEqual(gone, [], "the first is still held while the second is first drawn");
  one("second");
  assert.deepEqual(gone, ["first"], "and let go on the next frame");
  made.dispose();
  assert.ok(gone.includes("second"), "nothing is left behind");
});
