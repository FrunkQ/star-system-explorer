// Fly's HUD sums (camera-hud.ts): the artificial horizon, the arrows to things out of sight, and a place over a world.
import { test } from "node:test";
import assert from "node:assert/strict";
import { edgeMarks, eyeAtPlace, horizonOf, overPlace, readAngle, upOfRoll, type HudAxes } from "../src/index.ts";

const near = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} against ${b}`);
const level: HudAxes = { f: [1, 0, 0], u: [0, 0, 1], r: [0, -1, 0] };

test("the artificial horizon: level is a flat line through the middle; looking up puts it below; a bank turns it", () => {
  const h0 = horizonOf(level, [0, 0, 1], 500);
  near(h0.pitch, 0);
  near(h0.bank, 0);
  near(h0.y, 0);
  // Ten degrees up: the level line 500 tan 10° below the middle.
  const c = Math.cos(0.1745);
  const s = Math.sin(0.1745);
  const up: HudAxes = { f: [c, 0, s], u: [-s, 0, c], r: [0, -1, 0] };
  const h1 = horizonOf(up, [0, 0, 1], 500);
  near(h1.pitch, 0.1745, 1e-9);
  near(h1.y, 500 * Math.tan(0.1745), 1e-6);
  // The picture rolled 30° clockwise (the renderer's roll, upOfRoll): the horizon shows turned 30° clockwise too.
  const a = Math.PI / 6;
  const rolled: HudAxes = { f: [1, 0, 0], u: upOfRoll([1, 0, 0], a), r: [0, -Math.cos(a), Math.sin(a)] };
  near(horizonOf(rolled, [0, 0, 1], 500).bank, a, 1e-9);
});

test("arrows point at things out of sight, nearest first, and leave what is in view alone", () => {
  const things = [
    { id: "ahead", name: "Ahead", at: [10, 0, 0] as [number, number, number] },
    { id: "behind", name: "Behind", at: [-3, 0, 0] as [number, number, number] },
    { id: "right", name: "Right", at: [0, -5, 0] as [number, number, number] },
    { id: "far", name: "Far", at: [0, 0, 50] as [number, number, number] },
  ];
  const m = edgeMarks([0, 0, 0], level, 500, 800, 600, [400, 300], things, 2);
  assert.deepEqual(m.map((x) => x.id), ["behind", "right"], "in view left out, nearest two kept");
  // The one to the right sits on the right edge, pointing right.
  const r = m.find((x) => x.id === "right")!;
  near(r.x, 800 - 30);
  near(r.angle, 0);
  // Above the picture: on the top edge, pointing up.
  const f = edgeMarks([0, 0, 0], level, 500, 800, 600, [400, 300], things, 6).find((x) => x.id === "far")!;
  near(f.y, 30);
  near(f.angle, -Math.PI / 2);
});

test("a place over a world reads back to the same eye, and angles are read as people type them", () => {
  const axes: [[number, number, number], [number, number, number], [number, number, number]] = [[0, 1, 0], [-1, 0, 0], [0, 0, 1]];
  const e = eyeAtPlace(-11, 114, 1.06, axes);
  const p = overPlace(e, axes);
  near(p.lat, -11, 1e-9);
  near(p.lon, 114, 1e-9);
  near(p.d, 1.06, 1e-12);
  assert.equal(readAngle("11 S", "lat"), -11);
  assert.equal(readAngle("114°E", "lon"), 114);
  assert.equal(readAngle("-11.5", "lat"), -11.5);
  assert.equal(readAngle("250", "lon"), -110);
  assert.equal(readAngle("95", "lat"), null);
  assert.equal(readAngle("11 E", "lat"), null);
});
