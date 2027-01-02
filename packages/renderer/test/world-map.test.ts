import assert from "node:assert/strict";
import { test } from "node:test";
import { ClampToEdgeWrapping, LinearFilter, RepeatWrapping } from "three";

import { worldMap } from "../src/world-map.ts";

test("a picture laid round a world joins up where its two ends meet, and stays held at the poles", () => {
  const data = new Uint8Array(4 * 2 * 4).fill(7);
  const map = worldMap(data, 4, 2);
  assert.equal(map.wrapS, RepeatWrapping);
  assert.equal(map.wrapT, ClampToEdgeWrapping);
  assert.equal(map.magFilter, LinearFilter);
  data[0] = 9;
  assert.equal((map.image.data as Uint8Array)[0], 7, "the texture keeps its own copy");
});
