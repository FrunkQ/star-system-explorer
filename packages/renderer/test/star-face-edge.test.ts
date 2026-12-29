// The star's face as the ground's sky shows it: a giant's edge is lifted and dropped by its cells, so the face brings its
// own edge there. Held to a circle, the dropped parts stood as flat slivers along the disc (Varrow from Ixora, 27 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { DataUtils } from "three";
import { starFaceTexels } from "../src/gpu-surface.ts";

const W = 32;
/** A disc of one light whose right half stops short of the circle, over a floor of another colour that is not there. */
const face = (round: boolean) => {
  const data = new Uint8ClampedArray(W * W * 4);
  for (let y = 0; y < W; y++)
    for (let x = 0; x < W; x++) {
      const [dx, dy] = [x + 0.5 - W / 2, y + 0.5 - W / 2];
      data.set(Math.hypot(dx, dy) < (dx > 0 ? 11 : 14) ? [255, 255, 255, 255] : [90, 60, 20, 0], (y * W + x) * 4);
    }
  return { width: W, data, disc: 0.9, round };
};
const at = (t: Uint16Array, x: number) => DataUtils.fromHalfFloat(t[((W / 2) * W + x) * 4]!);

test("a lumpy star's face fades to nothing where its edge has dropped, and its mean counts only what is there", () => {
  const { texels, over_mean } = starFaceTexels(face(false));
  assert.equal(at(texels, W / 2 + 12), 0);
  assert.equal(at(texels, W / 2 - 12), 1);
  assert.ok(Math.abs(over_mean[0] - 1) < 1e-6, `${over_mean}`);
});

test("a round star's face is read as it is: the sky cuts its circle", () => {
  assert.ok(at(starFaceTexels(face(true)).texels, W / 2 + 12) > 0);
});
