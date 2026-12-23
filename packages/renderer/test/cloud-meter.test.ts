// The meter reads what the picture shows (UR3d): the first film on a real card went from bright magenta to almost black
// within a second, because the reading took no notice of dust and followed whatever bright thing came into the frame.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cloudMeter, type Metered } from "../src/galaxy-light.ts";

const VIEW = { eye: [0, 0, 0] as [number, number, number], forward: [1, 0, 0] as [number, number, number], up: [0, 0, 1] as [number, number, number], fovY: Math.PI / 4, aspect: 1.6 };
/** Test data, not physics: a wide even glow round the eye. */
const glow = (more: [number, number, number, number, number][] = []): Metered => {
  const all = [[0, 0, 0, 5, 1000] as [number, number, number, number, number], ...more];
  return { at: Float32Array.from(all.flatMap((e) => e.slice(0, 3))), sigma: Float32Array.from(all.map((e) => e[3])), lum: Float64Array.from(all.map((e) => e[4])) };
};
/** A round dark cloud ahead, of width `s`, its middle this deep. */
const cloud = (x: number, s: number, depth: number): NonNullable<Metered["dust"]> => ({ at: Float32Array.of(x, 0, 0), sigma: Float32Array.of(s), shape: Float32Array.of(s * s, s * s, s * s, 0, 0, 0), depth: Float32Array.of(depth, depth, depth) });
const read = (w: Metered) => cloudMeter(w, 1, VIEW);

test("dust before the light dims the reading, as it dims the picture, and dust behind it does not", () => {
  const bare = read(glow());
  // A dark cloud wide enough to fill the frame, close to the eye: most of the glow is behind it.
  const near = read({ ...glow(), dust: cloud(0.5, 1, 2) });
  assert.ok(near < 0.6 * bare && near > 0.05 * bare, `${near / bare} of the light`);
  // The same light with the dust the other side of all of it.
  assert.ok(read({ ...glow(), dust: cloud(-20, 1, 2) }) === bare, "dust behind the eye is not in the picture");
  const lamp: Metered = { at: Float32Array.of(3, 0, 0), sigma: Float32Array.of(1), lum: Float64Array.of(1000) };
  assert.ok(read({ ...lamp, dust: cloud(30, 3, 5) }) > 0.99 * read(lamp), "a cloud behind the lamp takes nothing from it");
});

test("one bright nebula or one black cloud in part of the frame moves the reading by far less than a plain mean", () => {
  const bare = read(glow());
  /** What a line of sight meets of the glow, ahead of the eye. */
  const perLine = 1000 / (2 * Math.PI * 25) / 2;
  // A nebula seven degrees wide (one spread) at the frame's middle, 20 times as bright as the glow: a plain mean of the
  // frame would be more than three times as much (its own light over the frame's).
  const s = 0.045;
  const bright = read(glow([[0.36, 0, 0, s, 20 * perLine * 2 * Math.PI * s * s]]));
  const omega = 4 * Math.asin(Math.sin(Math.atan(Math.tan(Math.PI / 8) * 1.6)) * Math.sin(Math.PI / 8));
  const plain = 1 + (20 * 2 * Math.PI * (s / 0.36) ** 2) / omega;
  assert.ok(plain > 3, `a plain mean: ${plain}`);
  assert.ok(bright > bare && bright < 2.5 * bare, `${bright / bare}`);
  const black = read({ ...glow(), dust: cloud(0.36, s, 5) });
  assert.ok(black < bare && black > bare / 2, `${black / bare}`);
});

test("dust behind a glowing cloud takes nothing from it, far off or near, so its light never leaps as the eye comes up", () => {
  // A small lamp dead ahead, and dust well behind it, wide enough to be met by every line.
  const seen = (d: number) => read({ at: Float32Array.of(d, 0, 0), sigma: Float32Array.of(0.1), lum: Float64Array.of(1000), dust: cloud(d + 6, 2, 4) }) * d * d;
  let last = seen(1.6);
  for (let d = 1.6; d > 0.75; d *= 0.995) {
    const now = seen(d);
    // Read as if behind all the dust until it was near, its light leapt by the whole of what the dust takes.
    assert.ok(Math.abs(Math.log(now / last)) < 0.05, `${now / last} in one step at ${d}`);
    last = now;
  }
});
