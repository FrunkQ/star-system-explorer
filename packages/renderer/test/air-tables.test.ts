import assert from "node:assert/strict";
import { test } from "node:test";
import { DataUtils } from "three/webgpu";
import { AIR_TABLES, AIR_TABLES_H, AIR_TABLES_W, createAirTables, tableUv, type AirTable } from "../src/air-tables.ts";

test("each air table is read back whole from the shared picture, and none reaches into another", () => {
  const t = createAirTables();
  const names = Object.keys(AIR_TABLES) as AirTable[];
  // Every texel its own number, told apart by table.
  names.forEach((n, k) => {
    const { w, h } = AIR_TABLES[n];
    t.put(n, Float32Array.from({ length: w * h * 4 }, (_, i) => (k + 1) * 100 + (Math.floor(i / 4) % w) / 4 + Math.floor(i / 4 / w) / 64));
  });
  const px = t.texture.image.data as unknown as Uint16Array;
  /** The picture as a card reads it: blended between the four nearest texels' centres. */
  const read = (u: number, v: number) => {
    const x = u * AIR_TABLES_W - 0.5, y = v * AIR_TABLES_H - 0.5;
    const at = (i: number, j: number) => DataUtils.fromHalfFloat(px[(Math.min(j, AIR_TABLES_H - 1) * AIR_TABLES_W + Math.min(i, AIR_TABLES_W - 1)) * 4]!);
    const i = Math.floor(x + 1e-9), j = Math.floor(y + 1e-9), fx = Math.max(0, x - i), fy = Math.max(0, y - j);
    return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
  };
  names.forEach((n, k) => {
    const { w, h } = AIR_TABLES[n];
    const { scale, offset } = tableUv(n);
    for (const x of [0, 0.3, 1]) for (const y of [0, 0.5, 1]) {
      const want = (k + 1) * 100 + (x * (w - 1)) / 4 + (y * (h - 1)) / 64;
      assert.ok(Math.abs(read(x * scale[0] + offset[0], y * scale[1] + offset[1]) - want) < 0.3, `${n} at ${x}, ${y}`);
    }
  });
  assert.throws(() => t.put("sky", new Float32Array(4)), /air table sky/);
});
