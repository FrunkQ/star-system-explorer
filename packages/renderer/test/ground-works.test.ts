// Ground dug out and filled in: the renderer lays it as the kernel does (tests/fixtures/groundworks.json), only the nodes
// under a change are laid again, and taking a change away gives back exactly the ground that was there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { seedOf } from "../src/place-noise.ts";
import { GroundClipmap, type ClipmapSetup } from "../src/ground-clipmap.ts";
import { GroundWorks, changedShapes, rockMoved, type GroundShape } from "../src/ground-works.ts";
import { siteFrame } from "../src/surface-patch.ts";

const golden = JSON.parse(readFileSync(new URL("../../../tests/fixtures/groundworks.json", import.meta.url), "utf8")) as { radius_m: number; shapes: GroundShape[]; points: [number, number, number, number][] };
const dir = (lat: number, lon: number) => siteFrame(lat, lon).up;
const R = golden.radius_m;
const pit: GroundShape = { line: [[10, 20]], half_width_m: 50, side_m: 0, change: { by_m: -8 } };
const pad: GroundShape = { line: [[10, 20]], half_width_m: 30, side_m: 10, change: { to_m: [3] } };

test("groundworks lie as the kernel lays them", () => {
  const g = new GroundWorks(golden.shapes, R);
  let moved = 0;
  for (const [la, lo, h, want] of golden.points) {
    const got = g.over(dir(la, lo), h);
    assert.ok(Math.abs(got - want) < 1e-6, `${la} ${lo}: ${got}, kernel ${want}`);
    if (want !== h) moved++;
  }
  assert.ok(moved > 50, `${moved} points under a work`);
});

test("each work says what it did, in the order made", () => {
  assert.deepEqual(new GroundWorks([pit, pad], R).at(dir(10, 20), 7), [
    { work: 0, by_m: -8 },
    { work: 1, by_m: 4 },
  ]);
  assert.equal(new GroundWorks([pit], R).near(dir(11, 20), 100).count, 0);
  assert.equal(new GroundWorks([pit], R).near(dir(10.001, 20), 20).count, 1);
});

test("the rock a work moves is measured", () => {
  const flat = rockMoved(pit, R, () => 100);
  assert.equal(flat.filled_m3, 0);
  assert.ok(Math.abs(flat.dug_m3 / (Math.PI * 50 * 50 * 8) - 1) < 0.03, `${flat.dug_m3}`);
  const up = dir(10, 20)[2];
  const level = rockMoved({ ...pad, side_m: 0 }, R, (d) => (d[2] > up ? 5 : 1));
  assert.ok(Math.abs(level.dug_m3 / level.filled_m3 - 1) < 0.05, "as much dug as filled");
});

test("only what changed between two lists is found", () => {
  const other = { ...pad, half_width_m: 9 };
  assert.deepEqual(changedShapes([pit, pad], [{ ...pit }, { ...pad }]), []);
  assert.deepEqual(changedShapes([pit, pad], [pit, other, pad]), [other]);
  assert.deepEqual(changedShapes([pit, pad], [pad]), [pit]);
  assert.deepEqual(changedShapes([pit, pad], [pit, other]), [pad, other]);
});

const SITE = { lat: 20.26, lon: 106.88 };
const LEVEL = 10;
const S = 64;
const E_R = 6_371_000;
const setup = (works?: GroundShape[]): ClipmapSetup => ({ seed: seedOf("sol/earth"), tiles: [], level: LEVEL, samples: S, spacing_m: ((Math.PI / 2) * E_R) / (2 ** LEVEL * S), radius_m: E_R, site: SITE, n: 63, levels: 8, beyond: () => ({ z: 100, cover: 0, material: 4, albedo: 0.15 }), detail: { roughness_m: 1 }, ...(works ? { works } : {}) });
const at = (east: number, north: number): [number, number] => [SITE.lat + ((north / E_R) * 180) / Math.PI, SITE.lon + ((east / E_R) * 180) / Math.PI / Math.cos((SITE.lat * Math.PI) / 180)];
const level60: GroundShape = { line: [at(0, 0)], half_width_m: 20, side_m: 5, change: { to_m: [90] } };
const bank: GroundShape = { line: [at(30, -40), at(30, 40)], half_width_m: 4, side_m: 6, change: { by_m: 7 } };

test("a pad is level where it was levelled and the ground beyond is untouched", () => {
  const plain = new GroundClipmap(setup());
  const cut = new GroundClipmap(setup([level60]));
  plain.update(0, 0);
  cut.update(0, 0);
  for (const [x, y] of [[0, 0], [12, 5], [-10, -14]] as const) assert.ok(Math.abs(cut.heightAt(x, y) - 90) < 0.01, `${x} ${y}: ${cut.heightAt(x, y)}`);
  assert.equal(cut.heightAt(40, 0), plain.heightAt(40, 0));
});

test("a change made later is the same ground as one there from the start, and taking it away gives the ground back", () => {
  const plain = new GroundClipmap(setup());
  const all = new GroundClipmap(setup([level60, bank]));
  const live = new GroundClipmap(setup());
  for (const c of [plain, all, live]) c.update(0, 0);
  const baked = live.baked;
  const same = (a: GroundClipmap, b: GroundClipmap) => a.levels.every((L, k) => L.lf.every((x, q) => Math.abs(x - b.levels[k]!.lf[q]!) < 1e-6));
  live.setWorks([level60]);
  const laid = live.setWorks([level60, bank]);
  assert.ok(same(live, all), "made one at a time or all at once");
  assert.equal(live.baked, baked, "nothing is baked again");
  assert.ok(laid > 0 && laid < 8 * 63 * 63, `${laid} nodes laid`);
  assert.equal(live.setWorks([level60, bank]), 0, "nothing changed, nothing laid");
  // Walking on after a change bakes ground that carries it.
  live.update(25, 0);
  all.update(25, 0);
  assert.ok(same(live, all));
  live.update(0, 0);
  live.setWorks([]);
  assert.ok(same(live, plain), "the world's own ground was never changed");
});

test("the plain mesh draws a pit smaller than its cells, and meets its neighbours along every edge", async () => {
  const { workedCells, workedMesh } = await import("../src/ground-worked.ts");
  const { groundMesh } = await import("../src/surface-patch.ts");
  const grid = { n: 21, half_m: 800, step_m: 80 };
  const site = { lat: 10, lon: 20 };
  const f = siteFrame(site.lat, site.lon);
  const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const local = (d: [number, number, number]): [number, number] => [(R * dot(d, f.east)) / dot(d, f.up), (R * dot(d, f.north)) / dot(d, f.up)];
  const small: GroundShape = { line: [[10, 20]], half_width_m: 8, side_m: 6, change: { by_m: -5 } };
  const cells = workedCells([small], grid, local);
  // The site is a corner of the grid, so the pit reaches the four cells that meet there.
  assert.equal(cells.length, 4);
  const at = () => ({ z: 100, cover: 0, material: 0, albedo: 0.2, depth: 0 });
  const m = workedMesh("worked", [small], cells, grid, site, R, at);
  assert.ok(Math.abs(Math.min(...m.kernel_z) - 95) < 1e-3, "its floor is there");
  for (let i = 0; i < m.kernel_z.length; i++) {
    const [x, y] = [m.positions[i * 3]!, m.positions[i * 3 + 1]!];
    if (Math.max(Math.abs(x), Math.abs(y)) > 79.9) assert.equal(m.kernel_z[i], 100, "untouched at its outer edge");
  }
  const whole = groundMesh("near", grid.n, grid.half_m, 0, R, at);
  const cut = groundMesh("near", grid.n, grid.half_m, 0, R, at, 0, new Set(cells));
  assert.equal(whole.indices.length - cut.indices.length, 4 * 6);
  // A road the length of the map stays as light to draw.
  const road: GroundShape = { line: [[9.97, 19.97], [10.03, 20.03]], half_width_m: 3, side_m: 2, change: { by_m: -1 } };
  assert.ok(workedMesh("worked", [road], workedCells([road], grid, local), grid, site, R, at).kernel_z.length <= 24000);
});
