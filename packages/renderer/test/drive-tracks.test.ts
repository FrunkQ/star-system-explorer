import assert from "node:assert/strict";
import { test } from "node:test";
import { straightened, trackShapes, type TrackPoint } from "../src/drive-tracks.ts";
import { nearestRuts, rutGroups, RUT_GROUPS, RUTS_IN_GROUP, type RutRun } from "../src/ground-tracks.ts";
import { GroundWorks } from "../src/ground-works.ts";

const ROVER = { track_width: 1.83, tread_width: 0.23 };
const R = 1_737_400;
/** Site metres as degrees near the equator. */
const spot = (x: number, y: number): [number, number] => [(y / R) * (180 / Math.PI), (x / R) * (180 / Math.PI)];
const down = (g: GroundWorks, x: number, y: number) => {
  const [la, lo] = spot(x, y).map((v) => (v * Math.PI) / 180) as [number, number];
  return g.over([Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)], 0);
};

test("a drive over loose ground leaves two ruts as deep as its wheels sank, and none where it ran on rock", () => {
  // North 100 m: loose, then 20 m of bare rock, then loose again.
  const way: TrackPoint[] = Array.from({ length: 51 }, (_, i) => ({ x: 0, y: 2 * i, rut_m: i > 20 && i <= 30 ? 0 : 0.012 }));
  const works = trackShapes(way, ROVER, spot);
  assert.deepEqual(works.map((w) => w.line.length), [2, 2], "a straight run is two points");
  const g = new GroundWorks(works, R);
  for (const y of [1, 39, 61, 99]) {
    assert.ok(Math.abs(down(g, 0.915, y) + 0.012) < 1e-9, `right rut at ${y} m`);
    assert.ok(Math.abs(down(g, -0.915, y) + 0.012) < 1e-9, `left rut at ${y} m`);
    assert.equal(down(g, 0, y), 0, "between them");
  }
  assert.equal(down(g, 0.915, 50), 0, "on the rock");
  assert.deepEqual(trackShapes(way.map((p) => ({ ...p, rut_m: 0 })), ROVER, spot), []);
});

test("a long winding drive is kept in short lines that lie on the way it went", () => {
  const way: TrackPoint[] = Array.from({ length: 900 }, (_, i) => ({ x: 30 * Math.sin(i / 20), y: 1.5 * i, rut_m: 0.012 }));
  const works = trackShapes(way, ROVER, spot);
  assert.ok(works.every((w) => w.line.length >= 2 && w.line.length <= 48));
  const kept = works.reduce((n, w) => n + w.line.length - 1, 1);
  assert.ok(kept < 0.6 * way.length, `${kept} of ${way.length} points`);
  for (let i = 1; i < works.length; i++) assert.deepEqual(works[i]!.line[0], works[i - 1]!.line.at(-1), "each goes on from the last");
  const line = straightened(way);
  assert.deepEqual([line[0], line.at(-1)], [way[0], way.at(-1)]);
});

test("the ground draws the runs nearest the eye, and a break or another vehicle starts a group of its own", () => {
  const of = { apart: 0.9, half: 0.1, side: 0.02, depth: 0.01 };
  const runs = (n: number, x: number, more = {}): RutRun[] => Array.from({ length: n }, (_, i) => ({ ax: x, ay: 3 * i, bx: x, by: 3 * i + 3, ...of, ...more }));
  const groups = rutGroups([...runs(RUTS_IN_GROUP + 1, 0), ...runs(2, 500), ...runs(1, 500, { half: 0.5 })]);
  assert.deepEqual(groups.map((g) => g.runs.length), [RUTS_IN_GROUP, 1, 2, 1]);
  for (const g of groups) for (const r of g.runs) assert.ok(Math.hypot(r.bx - g.x, r.by - g.y) + r.apart + r.half + r.side <= g.r + 1e-9);
  const many = rutGroups(runs(RUTS_IN_GROUP * (RUT_GROUPS + 5), 0));
  const near = nearestRuts(many, 0, 3 * RUTS_IN_GROUP * (RUT_GROUPS + 5));
  assert.equal(near.length, RUT_GROUPS);
  assert.ok(near.includes(many.at(-1)!) && !near.includes(many[0]!));
});
