import { test } from "node:test";
import assert from "node:assert/strict";
import { faceDirection, facesEquirect } from "../src/texture-ladder.ts";
import { trueSurface } from "../src/true-look.ts";
import type { SurfaceTile } from "../../ui-contract/src/index.ts";

// A level-0 globe whose ground is bright in one quarter (toward +x and north) and dark elsewhere, so a map laid the
// wrong way round, upside down or shifted in longitude shows it.
const bright = (d: readonly number[]) => d[0]! > 0.3 && d[2]! > 0.2;
function tile(face: number, s = 16): SurfaceTile {
  const albedo: number[] = [];
  for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) albedo.push(bright(faceDirection(face, -1 + (2 * (i + 0.5)) / s, -1 + (2 * (j + 0.5)) / s)) ? 800 : 80);
  return { address: "t", key: { face, level: 0, x: 0, y: 0 }, samples: s, spacing_m: 1e5, epoch_myr: 0, elevation_dm: new Array(s * s).fill(0), material: new Array(s * s).fill(0), cover: new Array(s * s).fill(0), albedo, slope_ddeg: [], surface_age_myr: [], pending: [], hash: `${face}` };
}

test("the card's flat map is laid from the very faces True wears, the same way round as True's own flat picture", () => {
  const tex = trueSurface([0, 1, 2, 3, 4, 5].map((f) => tile(f)), 128, 64)!;
  const map = facesEquirect(tex.faces!, 128, 64);
  const lum = (d: Uint8Array, o: number) => d[o]! + d[o + 1]! + d[o + 2]!;
  const mid = (d: Uint8Array) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let o = 0; o < d.length; o += 4) (lo = Math.min(lo, lum(d, o)), hi = Math.max(hi, lum(d, o)));
    return (lo + hi) / 2;
  };
  const [mt, mm] = [mid(tex.data), mid(map.data)];
  let agree = 0;
  let lit = 0;
  for (let o = 0; o < map.data.length; o += 4) {
    const a = lum(tex.data, o) > mt;
    if (a === lum(map.data, o) > mm) agree++;
    if (lum(map.data, o) > mm) lit++;
  }
  const n = map.data.length / 4;
  assert.ok(lit > n * 0.03 && lit < n * 0.4, `the bright quarter shows on the map: ${lit} of ${n}`);
  assert.ok(agree > n * 0.97, `pixels agreeing with True's flat picture: ${agree} of ${n}`);
});

// PRESS1b (7 Dec 2026): a rocky world's ground picture is made in the giant-detail worker from a structured copy of
// its tiles and stains; the copy must make the very same picture and face pictures.
test("the worker's copy of the tiles makes the same ground picture", () => {
  const tiles = [0, 1, 2, 3, 4, 5].map((f) => tile(f));
  const page = trueSurface(tiles, 64, 32)!;
  const worker = trueSurface(structuredClone(tiles), 64, 32)!;
  assert.deepEqual([...worker.data], [...page.data]);
  assert.deepEqual(worker.faces!.faces.map((f) => f && [...f.rgba]), page.faces!.faces.map((f) => f && [...f.rgba]));
  assert.equal(worker.faces!.signature, page.faces!.signature);
  // And what comes back crosses again whole (the worker posts it to the page).
  assert.deepEqual([...structuredClone(worker).data], [...page.data]);
});
