// Finding a jungle: the thickest, wettest woods on the whole-world tiles, then the one it rains on now.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { LivingRead, LivingTile } from "../../ui-contract/src/index.ts";
import { findJungle, thickestWoods } from "../src/find-ground.ts";
import { faceDirection } from "../src/texture-ladder.ts";
import type { LivingReader } from "../src/living-look.ts";

const N = 33;
/** One face with round woods on it: where (sample), how closed, how tall. */
function face(f: number, woods: { i: number; j: number; closure: number; canopy_m: number; moist: number }[]): LivingTile {
  const closure = new Uint8Array(N * N);
  const canopy_dm = new Uint16Array(N * N);
  const moist = new Uint8Array(N * N);
  for (const w of woods)
    for (let j = w.j - 2; j <= w.j + 2; j++)
      for (let i = w.i - 2; i <= w.i + 2; i++) {
        closure[j * N + i] = Math.round(w.closure * 255);
        canopy_dm[j * N + i] = w.canopy_m * 10;
        moist[j * N + i] = Math.round(w.moist * 255);
      }
  return { key: { face: f, level: 0, x: 0, y: 0 }, samples: N, closure, canopy_dm, moist } as unknown as LivingTile;
}
const read = (tiles: LivingTile[], land_life = true) => ({ land_life, why: ["nothing came ashore"], tiles }) as unknown as LivingRead;
const reader = (r: LivingRead): LivingReader => ({ livingCover: async () => ({ ok: true, living: r }) });
const at = (f: number, i: number, j: number) => {
  const d = faceDirection(f, -1 + (2 * i) / (N - 1), -1 + (2 * j) / (N - 1));
  return { lat: (Math.asin(d[2]) * 180) / Math.PI, lon: (Math.atan2(d[1], d[0]) * 180) / Math.PI };
};

const TILES = [face(0, [{ i: 8, j: 8, closure: 0.9, canopy_m: 40, moist: 0.9 }, { i: 24, j: 24, closure: 0.8, canopy_m: 25, moist: 0.8 }]), face(2, [{ i: 16, j: 16, closure: 0.4, canopy_m: 50, moist: 1 }])];

test("the thickest woods come first, one place for each wood, and open ground is not one", () => {
  const w = thickestWoods(read(TILES));
  assert.equal(w.length, 2);
  const best = at(0, 8, 8);
  assert.ok(Math.hypot(w[0]!.lat_deg - best.lat, w[0]!.lon_deg - best.lon) < 8, JSON.stringify(w[0]));
  assert.ok(w[0]!.canopy_m === 40 && w[1]!.canopy_m === 25);
});

test("of those it takes the one it rains on, else the thickest", async () => {
  const second = at(0, 24, 24);
  const wet = await findJungle(reader(read(TILES)), "s", "b", async (lat) => (Math.abs(lat - second.lat) < 8 ? 12 : 0));
  assert.ok(wet.ok && wet.at.canopy_m === 25 && wet.rain_mm_day === 12);
  const dry = await findJungle(reader(read(TILES)), "s", "b", async () => 0);
  assert.ok(dry.ok && dry.at.canopy_m === 40 && dry.rain_mm_day === 0);
});

test("a world with nothing on its land, or no woods, says so", async () => {
  const bare = await findJungle(reader(read([], false)), "s", "b", async () => 0);
  assert.ok(!bare.ok && /nothing came ashore/.test(bare.why));
  const open = await findJungle(reader(read([TILES[1]!])), "s", "b", async () => 0);
  assert.ok(!open.ok && /no wood closes/.test(open.why));
});
