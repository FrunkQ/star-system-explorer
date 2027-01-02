import { test } from "node:test";
import assert from "node:assert/strict";
import { MAP_TURNS, compassGrid, hexAt, hexCentres, mapHexCentre, niceRings, hexGrid, mapDistance, projectPoint, readLocalStars, squareGrid, starOnMap, subsectorLines, travellerHex, motionOnMap, closePassWords } from "../src/local-map.ts";
import { bearingTo } from "../src/by-hand.ts";

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test("seen from above a map point keeps its place and its height is invisible; edge-on the height is up", () => {
  const p = { x: 3, y: 4, z: 5 };
  const a = projectPoint(p, MAP_TURNS.above);
  close(a.x, 3);
  close(a.y, 4);
  const e = projectPoint(p, MAP_TURNS.edge);
  close(e.x, 3);
  close(e.y, 5);
  close(e.depth, 4, 1e-9);
  // The depth stretch only lifts heights.
  close(projectPoint(p, MAP_TURNS.edge, 3).y, 15);
  close(projectPoint(p, MAP_TURNS.above, 3).y, 4);
});

test("turning keeps lengths on the plane, and from underneath what was nearer is farther", () => {
  const p = projectPoint({ x: 3, y: 4, z: 0 }, { yaw_deg: 37, tilt_deg: 90 });
  close(Math.hypot(p.x, p.y), 5);
  const up = { x: 0, y: 0, z: 2 };
  close(projectPoint(up, { yaw_deg: 37, tilt_deg: 30 }).depth, -projectPoint(up, { yaw_deg: 37, tilt_deg: -30 }).depth);
  close(projectPoint(up, { yaw_deg: 37, tilt_deg: 30 }).y, projectPoint(up, { yaw_deg: 37, tilt_deg: -30 }).y);
});

test("a hex's centre and the hex at a point agree, and hexes a parsec across sit a parsec apart in a column", () => {
  for (const [c, r] of [[0, 0], [1, 0], [5, 7], [-3, 2], [31, 39]] as [number, number][]) {
    const [x, y] = mapHexCentre(c, r, 1);
    assert.deepEqual(hexAt(x + 0.1, y - 0.1, 1), [c, r]);
  }
  const [, y0] = mapHexCentre(4, 2, 1);
  const [, y1] = mapHexCentre(4, 3, 1);
  close(Math.abs(y1 - y0), 1);
  // Three edges per hex, so a 4 by 4 patch is about 3 x 16 lines, each one hex side long.
  const g = hexGrid([0, -4, 4, 0], 1);
  assert.ok(g.length > 30 && g.length < 300, String(g.length));
  for (const [a, b] of g) close(mapDistance(a, b), 1 / Math.sqrt(3), 1e-9);
  // A capped grid keeps the hexes round the middle, never one corner.
  const capped = hexGrid([-40, -40, 40, 40], 1, 600);
  assert.ok(capped.length <= 600 && capped.length > 500);
  const mean = capped.reduce((m, [a]) => [m[0]! + a.x / capped.length, m[1]! + a.y / capped.length], [0, 0]);
  assert.ok(Math.hypot(mean[0]!, mean[1]!) < 2, String(mean));
});

test("Traveller codes run 0101 to 3240 in a sector, subsectors A to P, and the next sector starts again", () => {
  assert.deepEqual(travellerHex(0, 0), { hex: "0101", sector: [0, 0], subsector: "A" });
  assert.deepEqual(travellerHex(31, 39), { hex: "3240", sector: [0, 0], subsector: "P" });
  assert.equal(travellerHex(8, 0).subsector, "B");
  assert.equal(travellerHex(0, 10).subsector, "E");
  assert.deepEqual(travellerHex(32, 0).sector, [1, 0]);
  assert.equal(travellerHex(-1, 0).hex, "3201");
  assert.ok(subsectorLines([0, -40, 48, 0], 1).length >= 4);
});

test("square grid lines fall on the step inside the box", () => {
  const g = squareGrid([-5, -5, 5, 5], 2);
  assert.equal(g.length, 10);
  for (const [a, b] of g) assert.ok(a.x === b.x ? a.x % 2 === 0 : a.y % 2 === 0);
});

test("the kernel's local stars are read, and laid round the centre in the map's unit", () => {
  const j = {
    t_myr: 13800,
    radius_pc: 10,
    centre: { system: "u:x/sys:@1", star: "s0" },
    total: 2,
    stars: [
      { address: "s0", centre: true, system: "u:x/sys:@1", xyz_pc: [0, 0, 0], v_kms: [0, 0, 0], distance_pc: 0, luminosity_lsun: 1 },
      { address: "s1", xyz_pc: [1, 2, -1], v_kms: [10, -5, 2], distance_pc: 2.449, radial_kms: 0.8, teff_k: 3400 },
      { address: "broken", xyz_pc: [1, 2] },
    ],
    systems: [{ system: "u:x/sys:@1", star: "s0", xyz_pc: [0, 0, 0] }],
  };
  const r = readLocalStars(j)!;
  assert.equal(r.stars.length, 2);
  assert.equal(r.stars[0]!.system, "u:x/sys:@1");
  assert.deepEqual(r.stars[1]!.v_kms, [10, -5, 2]);
  const at = starOnMap(r.stars[1]!, { x: 100, y: 0, z: 0 }, "ly")!;
  close(at.x, 100 + 3.261563777);
  close(at.z, -3.261563777);
  assert.equal(starOnMap(r.stars[1]!, { x: 0, y: 0, z: 0 }, "jumps"), null);
  assert.equal(readLocalStars({ nothing: 1 }), null);
});

test("the compass: rings round the centre (round distances when scaled), 24 spokes, bearings clockwise from up", () => {
  const c = { x: 10, y: -4, z: 0 };
  assert.deepEqual(niceRings(12), [2, 4, 6, 8, 10, 12]);
  assert.deepEqual(niceRings(26), [5, 10, 15, 20, 25]);
  const g = compassGrid(c, 12, true);
  assert.equal(g.spokes.length, 24);
  assert.equal(g.rings.length, 6 * 72);
  for (const [a] of g.rings.slice(0, 72)) close(Math.hypot(a.x - c.x, a.y - c.y), 2, 1e-9);
  assert.deepEqual(g.ringLabels.map((l) => l.value), [2, 4, 6, 8, 10, 12]);
  const east = g.bearings.find((b) => b.deg === 90)!;
  assert.ok(east.at.x > c.x && Math.abs(east.at.y - c.y) < 1e-9);
  close(bearingTo(c, g.bearings.find((b) => b.deg === 135)!.at).bearing_deg, 135, 1e-9);
  const plain = compassGrid(c, 12, false);
  assert.equal(plain.ringLabels.length, 0);
  close(Math.hypot(plain.rings[0]![0].x - c.x, plain.rings[0]![0].y - c.y), 2, 1e-9);
});

test("hex centres come nearest the middle first, each with its column and row", () => {
  const h = hexCentres([-10, -10, 10, 10], 1, 50);
  assert.equal(h.length, 50);
  assert.deepEqual([h[0]!.x, h[0]!.y].map((v) => Math.abs(v) < 1), [true, true]);
  for (const x of h) close(mapHexCentre(x.col, x.row, 1)[0], x.x, 1e-12);
});

test("a star's arrow: 1 km/s for a million years is about 1.02 pc; against the local standard of rest adds the centre's own motion", () => {
  const d = motionOnMap([1, 0, 0], 1, "pc")!;
  close(d.x, 1.0227, 1e-3);
  close(motionOnMap([0, 0, 2], 0.1, "ly")!.z, 2 * 0.10227 * 3.261563777, 1e-3);
  close(motionOnMap([0, 0, 0], 1, "pc", [0, 10, 0])!.y, 10.227, 1e-2);
  assert.equal(motionOnMap([1, 0, 0], 0, "pc"), null);
  assert.equal(motionOnMap([1, 0, 0], 1, "jumps"), null);
});

test("LG2: close passes in words: the real ones named, the drawn counted, the closest with its edge", () => {
  const h = {
    system: "u:x/sys:@1",
    star: "u:x/star",
    from_myr: 0,
    to_myr: 20,
    now_myr: 10,
    counts: {},
    harmful: 0,
    showers: 0,
    hits: [
      { kind: "encounter", id: "u:x/star/encounter/0/0", occurred_myr: 3, activated_myr: 3, until_myr: 3, distance_pc: 0.08, harmful: false, remnant: false, shower: false, dose: 0, passage: [0.08, 40, 0.3] as [number, number, number], why: "" },
      { kind: "encounter", id: "u:x/star/pass/u:x/cell:1_2_3/sys:f9k7", occurred_myr: 10.02, activated_myr: 10.02, until_myr: 10.02, distance_pc: 0.01, harmful: false, remnant: false, shower: true, dose: 0, passage: [0.01, 25, 0.6] as [number, number, number], why: "" },
    ],
    real_passes: { from_myr: 10, to_myr: 10.1, found: 1 },
    passes: [{ id: "u:x/star/pass/u:x/cell:1_2_3/sys:f9k7", t_myr: 10.02, real: true, strips_beyond_au: 2063, capture_possible: false, worlds_beyond: [] }],
    model: [],
  };
  const w = closePassWords(h);
  assert.match(w.real, /^1 real pass in/);
  assert.equal(w.lines.length, 2);
  assert.match(w.lines[0]!, /2,100 au away at 25 km\/s, in 20,000 years/);
  assert.match(w.lines[1]!, /^1 more drawn/);
  assert.match(w.closest!, /2,100 au.*\(real\); it unbinds anything orbiting beyond 2,100 au/);
  assert.deepEqual(w.worlds, []);
});
