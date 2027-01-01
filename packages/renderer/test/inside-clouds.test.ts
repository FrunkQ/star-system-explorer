import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { cloudDecks, columnTable } from "../src/gpu-inside-clouds.ts";
import { readFromHere, type FromHereDeck } from "../src/from-here.ts";

const line = readFileSync(new URL("../../../tests/golden/areas/from-here.jsonl", import.meta.url), "utf8").split("\n").find((l) => l.includes('"weather_read"'))!;
const jupiter = readFromHere(JSON.parse(line).data)!;
const deck = (base_z_m: number, top_z_m: number, cover: number, per: number): FromHereDeck => ({ condensate: "x", base_bar: 1, top_bar: 0.5, base_z_m, top_z_m, cover, optical_depth: per * (top_z_m - base_z_m), per_m: [per, per, per], albedo: [1, 1, 1], asymmetry: 0.8, haze: false });

test("decks that share a height are marched as one, with the depth they have between them", () => {
  const fh = { ...jupiter, decks: [deck(0, 10_000, 0.5, 1e-4), deck(4_000, 6_000, 0.5, 1e-3), deck(-9_000, -5_000, 0.3, 2e-4)] };
  const got = cloudDecks(fh);
  assert.deepEqual(got.map((d) => [d.base_z_m, d.top_z_m]), [[0, 10_000], [-9_000, -5_000]]);
  assert.ok(Math.abs(got[0]!.per_m[1] * 10_000 * got[0]!.cover - 1.5) < 1e-9);
  assert.equal(cloudDecks(jupiter).length, 1, "hazes are not cloud");
});

test("the column's table takes as much light as the kernel's gas and hazes do, and stays within a half float", () => {
  const n = 1024;
  const t = columnTable(jupiter, 0.6, 1, n);
  assert.ok(t.data.every((v) => v >= 0 && v <= 6e4));
  let depth = 0;
  for (let i = 0; i < n; i++) depth += (t.data[i * 4 + 1]! * (t.high - t.low)) / n / 1000;
  let want = 0;
  for (let i = 1; i < jupiter.levels.length; i++) want += ((jupiter.levels[i - 1]!.gas_per_m[1] + jupiter.levels[i]!.gas_per_m[1]) / 2) * (jupiter.levels[i - 1]!.z_m - jupiter.levels[i]!.z_m);
  for (const d of jupiter.decks) if (d.haze) want += d.per_m[1] * d.cover * (d.top_z_m - d.base_z_m);
  assert.ok(Math.abs(depth / want - 1) < 0.02, `${depth} against ${want}`);
});
