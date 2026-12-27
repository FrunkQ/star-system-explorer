// A dam's wall and its lake as they are drawn: the wall reaches the ground all along and faces outwards, and the lake is
// a flat sheet that stops at the wall.
import { test } from "node:test";
import assert from "node:assert/strict";
import { damModel, damStand, floodMesh, lakeAt, lakeMesh, type LakeHere } from "../src/ground-dam.ts";
import type { DamLake } from "../../ui-contract/src/index.ts";

const R = 6e6;
/** A valley running east, its floor at 100 m and its sides one in two. */
const ground = (_x: number, y: number) => 100 + Math.max(0, Math.abs(y) - 20) / 2;
const line: [number, number][] = [[0, -140], [0, 0], [0, 140]];
const model = damModel("d", line, 160, 4, -1, ground);

test("the wall stands from the ground to its parapets, with a lamp every so often", () => {
  const [low, high] = model.bounds;
  assert.ok(high[0] > 4 && high[0] < 5, "the lamps stand above the way");
  assert.ok(low[0] < -60 && low[0] > -66, `its foot is under the valley's floor (${low[0]})`);
  assert.ok(model.lamps!.length >= 8);
  assert.ok(model.positions.every(Number.isFinite) && model.normals.every(Number.isFinite));
  assert.deepEqual(damStand(line, 160, R).origin.slice(0, 2), [0, -140]);
});

test("its downstream face leans out and looks away from the lake, its upstream face looks at it", () => {
  // The lake lies to the right of a line running north: east. So downstream is west.
  const p = model.positions;
  let [west, east] = [0, 0];
  for (let i = 0; i < p.length; i += 3) {
    if (p[i]! > -10) continue;
    const n = model.normals[i + 1]!;
    if (p[i + 1]! < -5) (assert.ok(n < 0, "downstream looks west"), west++);
    else if (p[i + 1]! > 3) (assert.ok(n > 0, "upstream looks east"), east++);
  }
  assert.ok(west > 50 && east > 50);
  assert.ok(Math.min(...Array.from(p).filter((_, i) => i % 3 === 1)) < -15, "the foot stands further out than the top");
});

/** Which way each triangle of a flat sheet faces: up is positive. */
const facing = (m: { positions: Float32Array; indices: Uint32Array }) =>
  Array.from({ length: m.indices.length / 3 }, (_, t) => {
    const [a, b, c] = [0, 1, 2].map((k) => m.indices[t * 3 + k]! * 3) as [number, number, number];
    const p = m.positions;
    return (p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[b + 1]! - p[a + 1]!) * (p[c]! - p[a]!);
  });

const lake: DamLake = { level_m: 150, spills: false, runs_on: false, area_m2: 1, volume_m3: 1, deepest_m: 50, reaches_m: 200, middle: [0, 0], cell_m: 20, rows: Array.from({ length: 11 }, (_, k): [number, number, number] => [k - 5, 1, 10]) };
const here: LakeHere = { lake, toSite: (e, n) => [e, n], toLake: (x, y) => [x, y] };

test("the lake is flat, wet only over ground lower than it, and stops at the wall", () => {
  assert.equal(lakeAt(here, 100, 0, 100), 150);
  assert.ok(Number.isNaN(lakeAt(here, 100, 0, 151)), "ground above the water is dry");
  assert.ok(Number.isNaN(lakeAt(here, -100, 0, 100)), "the valley below the dam is dry");
  const m = lakeMesh("k", here, R, ground, line, -1)!;
  for (let i = 0; i < m.positions.length; i += 3) {
    assert.ok(m.positions[i]! >= -1e-6, `nothing past the wall (${m.positions[i]})`);
    assert.ok(Math.abs(m.positions[i + 2]! - 150) < 0.01);
  }
  const up = facing(m);
  assert.ok(up.every((a) => a >= 0) && up.some((a) => a > 0), "it faces the sky");
  assert.ok(m.depth.some((d) => Math.abs(d - 50) < 1));
  assert.equal(lakeMesh("k", { ...here, lake: { ...lake, rows: [] } }, R, ground, line, -1), null);
});

/** The same valley falling to the west, the way the water leaves (the lake is east of the wall). */
const slope = (x: number, y: number) => 100 + Math.min(0, x) * 0.01 + Math.max(0, Math.abs(y) - 20) / 2;
const cuts = [-60, -300, -700].map((x) => ({ left: [x, -40] as const, right: [x, 40] as const, level_m: slope(x, 0) + 10, speed_m_s: 6 }));

test("a flood lies flat across the valley, comes down off the wall and faces the sky", () => {
  for (const broken of [false, true]) {
    const m = floodMesh("f", { cuts, wall: line, half_m: 4, side: -1, crest_m: 160, from_m: broken ? 158 : 162, broken }, R, 9.8, slope)!;
    assert.ok(m.positions.every(Number.isFinite) && m.froth.every((v) => v >= 0 && v <= 1));
    const up = facing(m);
    // The water down the wall's own face stands nearly upright, and faces away from it.
    assert.ok(up.every((n) => n > 0), `${up.filter((n) => !(n > 0)).length} of ${up.length} face down`);
    const z = Array.from(m.kernel_z);
    assert.equal(Math.max(...z), broken ? 158 : 162);
    assert.ok(Math.min(...z) >= slope(-700, 0) + 10 - 1e-3);
    // Every point runs west.
    for (let i = 0; i < m.flow.length; i += 3) assert.ok(m.flow[i]! < 0);
  }
  assert.equal(floodMesh("f", { cuts: [], wall: line, half_m: 4, side: -1, crest_m: 160, from_m: 162, broken: false }, R, 9.8, slope), null);
});

test("a wall that gave way leaves only its ends, and each broken end faces the gap", () => {
  const m = damModel("d", line, 160, 4, -1, ground, (_x, y) => Math.abs(y) < 100);
  let faced = 0;
  for (let i = 0; i < m.positions.length; i += 3) {
    // Up, east, north from the line's first point (0, -140).
    const y = m.positions[i + 2]! - 140;
    assert.ok(Math.abs(y) > 90, `wall at ${y}`);
    if (Math.abs(y) < 107 && Math.abs(m.normals[i + 2]!) > 0.99) (assert.ok(m.normals[i + 2]! * y < 0, `the end at ${y} faces away from the gap`), faced++);
  }
  assert.ok(faced >= 8);
});
