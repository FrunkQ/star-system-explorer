import { test } from "node:test";
import assert from "node:assert/strict";
import { flowAtWidth, flowFace, type AirFlow } from "../src/true-air.ts";
import type { TrueTexture } from "../src/true-look.ts";

// A banded giant 1024 across, as the store keeps it, with its jets: a stripe of colour every few pixels, so a slide
// east changes pixels everywhere.
function giant(w: number, h: number): { face: TrueTexture; flow: AirFlow } {
  const data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data.set([((i * 8) / (w / 32)) % 255, 120, 80, 255], (j * w + i) * 4);
  const east = new Float32Array(w * h).fill(100);
  return { face: { width: w, height: h, data, mean: [128, 120, 80] }, flow: { width: w, height: h, east, north: new Float32Array(w * h), rowEast: new Float64Array(h).fill(100) } };
}

test("Sizes' small copy of a giant still moves with its winds: face and winds are made the same size", () => {
  const g = giant(1024, 512);
  const small = flowAtWidth(g.face, g.flow, 256);
  assert.equal(small.face.width, 256);
  assert.equal(small.face.height, 128);
  assert.equal(small.flow.width, small.face.width);
  assert.equal(small.flow.height, small.face.height);
  assert.ok(Math.abs(small.flow.rowEast[64]! - 100) < 1e-9, "the jets keep their speed");
  const moved = flowFace(small.face, small.flow, { radius_m: 6e7, dt_s: 3600 * 10 });
  let changed = 0;
  for (let k = 0; k < moved.data.length; k += 4) if (moved.data[k] !== small.face.data[k]) changed++;
  assert.ok(changed > (moved.data.length / 4) * 0.5, `the bands slide: ${changed} pixels changed`);
  // A face shrunk without its winds is left where it is (the fault this guards).
  const unmatched = flowFace(small.face, g.flow, { radius_m: 6e7, dt_s: 3600 * 10 });
  assert.deepEqual(unmatched.data, small.face.data);
});
