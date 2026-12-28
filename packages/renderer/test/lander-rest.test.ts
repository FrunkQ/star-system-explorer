// LR7: a landed craft rests on the ground it is drawn on: every pad on that ground, tilted to its slope, never
// tipped over, and the automatic touchdown moves off ground it should not land on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { settle, shipFooting, STOCK_FOOTING, tailFeet, touchdown, touchdownWords, type LanderFooting, type LanderRest } from "../src/lander-rest.ts";

import type { PlacedPart } from "../src/ship-build.ts";

const H = 4;
const LIM = { tilt_share: 0.4, reach_heights: 8 };
const deg = (d: number) => Math.tan((d * Math.PI) / 180);

/** Where each pad sits in the site's metres: the craft's plane plus its leg's give, at its feet (as surface-lander.ts draws it). */
function pads(f: LanderFooting, r: LanderRest, heading = 0, h = H): [number, number, number][] {
  const t = (-heading * Math.PI) / 180;
  const [bx, by] = r.slope;
  const g = Math.hypot(bx, by);
  const cosT = 1 / Math.sqrt(1 + g * g);
  const ux = g > 0 ? bx / g : 1;
  const uy = g > 0 ? by / g : 0;
  return f.feet.map(([fx, fy], i) => {
    const x0 = (fx * Math.cos(t) - fy * Math.sin(t)) * h;
    const y0 = (fx * Math.sin(t) + fy * Math.cos(t)) * h;
    const along = x0 * ux + y0 * uy;
    const x = r.at_m[0] + x0 + ux * along * (cosT - 1);
    const y = r.at_m[1] + y0 + uy * along * (cosT - 1);
    return [x, y, r.base_m + bx * (x - r.at_m[0]) + by * (y - r.at_m[1]) - r.legs_m[i]!];
  });
}

test("on flat ground it stands level with every pad on the ground", () => {
  const r = settle(STOCK_FOOTING, H, 0, [0, 0], () => 12.5);
  assert.equal(r.base_m, 12.5);
  assert.ok(r.tilt_deg < 1e-9);
  for (const l of r.legs_m) assert.ok(Math.abs(l) < 1e-9);
  assert.ok(r.stands);
});

test("on a 10 degree slope it tilts with the ground and no pad floats or sinks (the trailer's Mars shot)", () => {
  // Rising to the east-north-east, so no foot sits on an axis of the slope.
  const ground = (x: number, y: number) => 100 + deg(10) * (0.9 * x + 0.436 * y);
  for (const heading of [0, 30, 117]) {
    const r = settle(STOCK_FOOTING, H, heading, [3, -2], ground);
    assert.ok(Math.abs(r.tilt_deg - 10) < 0.05, `tilt ${r.tilt_deg}`);
    for (const [x, y, z] of pads(STOCK_FOOTING, r, heading)) assert.ok(Math.abs(z - ground(x, y)) < 0.001, `pad ${z.toFixed(4)} over ground ${ground(x, y).toFixed(4)} at heading ${heading}`);
    assert.ok(r.stands && r.hanging_m === 0);
  }
});

test("a bump under one foot is taken by the legs: every pad touches", () => {
  const ground = (x: number, y: number) => (x > 1 && y > 1 ? 0.12 : 0);
  const r = settle(STOCK_FOOTING, H, 0, [0, 0], ground);
  assert.equal(r.hanging_m, 0);
  for (const [x, y, z] of pads(STOCK_FOOTING, r)) assert.ok(Math.abs(z - ground(x, y)) < 0.001, `pad ${z} over ${ground(x, y)}`);
});

test("a hole deeper than a leg can reach leaves that foot hanging, said honestly", () => {
  const ground = (x: number, y: number) => (x > 1 && y > 1 ? -1.5 : 0);
  const r = settle(STOCK_FOOTING, H, 0, [0, 0], ground);
  assert.ok(r.hanging_m > 0.5, `hanging ${r.hanging_m}`);
  // No pad is ever under the ground.
  for (const [x, y, z] of pads(STOCK_FOOTING, r)) assert.ok(z >= ground(x, y) - 0.001);
});

test("the stock lander tips at about 39 degrees toward a side and 49 toward a foot", () => {
  const side = settle(STOCK_FOOTING, H, 0, [0, 0], (x) => deg(5) * x);
  const foot = settle(STOCK_FOOTING, H, 45, [0, 0], (x) => deg(5) * x);
  assert.ok(Math.abs(side.tip_deg - 39.3) < 0.2, `side ${side.tip_deg}`);
  assert.ok(Math.abs(foot.tip_deg - 49.1) < 0.2, `foot ${foot.tip_deg}`);
  assert.ok(!settle(STOCK_FOOTING, H, 0, [0, 0], (x) => deg(45) * x).stands);
});

test("the automatic touchdown leaves a too-steep aim for the nearest fit ground, and never stands it where it would tip", () => {
  // A 30 degree bank west of x = 6 m, level ground beyond it.
  const ground = (x: number) => (x < 6 ? deg(30) * (x - 6) : 0);
  const t = touchdown(STOCK_FOOTING, H, 0, [0, 0], ground, LIM);
  assert.ok(t.aimed.tilt_deg > 25);
  assert.ok(t.moved_m > 0 && t.moved_m <= LIM.reach_heights * H);
  assert.ok(t.fit && t.rest.stands && t.rest.tilt_deg <= LIM.tilt_share * t.rest.tip_deg);
  assert.ok(t.rest.at_m[0] > 6, `set down at x ${t.rest.at_m[0]}`);
  assert.match(touchdownWords(t), /set down [\d.]+ m east of the aim, as the aimed spot sloped 30°/);
});

test("a fit aim is kept, and quiet ground says nothing", () => {
  // Flat ground, but something three heights across stands on the aim: the nearest spot clear of it, and it says why.
  const beside = touchdown(STOCK_FOOTING, H, 0, [0, 0], () => 0, LIM, undefined, (x, y) => Math.hypot(x, y) > 3 * H);
  assert.ok(beside.fit && beside.moved_m >= 3 * H && beside.moved_m < 4 * H, `${beside.moved_m} m`);
  assert.match(touchdownWords(beside), /as something stands there/);
  const t = touchdown(STOCK_FOOTING, H, 0, [0, 0], (x) => deg(3) * x, LIM);
  assert.equal(t.moved_m, 0);
  assert.equal(touchdownWords(t), "");
});

test("a boulder on the aim sends it to the nearest clear ground, and it says why (LB1)", () => {
  const stone = (at: readonly [number, number]) => (Math.hypot(at[0], at[1] - 1) < 4 ? 1.6 : 0);
  const t = touchdown(STOCK_FOOTING, H, 0, [0, 0], () => 0, LIM, stone);
  assert.ok(t.fit && t.moved_m >= 3 && stone(t.rest.at_m) === 0, JSON.stringify(t.rest.at_m));
  assert.match(touchdownWords(t), /a boulder 1\.6 m high stood there/);
  // Boulders everywhere: it still comes down, and never claims the spot was fit.
  assert.equal(touchdown(STOCK_FOOTING, H, 0, [0, 0], () => 0, LIM, () => 2).fit, false);
});

test("with nowhere fit within reach it takes the least bad spot and says so", () => {
  const t = touchdown(STOCK_FOOTING, H, 0, [0, 0], (x, y) => deg(25) * x + 0.001 * y, LIM);
  assert.ok(!t.fit);
  assert.equal(t.level, "danger");
  assert.match(touchdownWords(t), /best within reach|Hazardous ground/);
});

test("a rigid base (a ship on its tail) rocks onto three points, its centre between them", () => {
  const rigid: LanderFooting = { feet: [[0.05, 0], [0, 0.05], [-0.05, 0], [0, -0.05]], com: 0.5, stroke: 0 };
  // One point on a pebble 2 cm high: the hull rests on it and two others, the fourth a little off the ground.
  const ground = (x: number) => (x > 0.5 ? 0.02 : 0);
  const r = settle(rigid, 40, 0, [0, 0], ground);
  const p = pads(rigid, r, 0, 40).map(([x, y, z]) => z - ground(x));
  assert.equal(p.filter((d) => Math.abs(d) < 1e-6).length, 3, `gaps ${p.join(", ")}`);
  assert.ok(p.every((d) => d > -1e-6));
});

test("a ship with its own legs stands on their feet, wider than its hull, and says so", () => {
  const leg = (clock: number) => {
    const at = (r: number, x: number) => ({ at: x, corners: [[r - 0.5, -0.5], [r + 0.5, -0.5], [r + 0.5, 0.5], [r - 0.5, 0.5]] as [number, number][] });
    return { key: `leg-${clock}`, x0: 0, y: 5.5 * Math.sin((clock * Math.PI) / 180), z: 5.5 * Math.cos((clock * Math.PI) / 180), roll_deg: clock, built: { key: `leg-${clock}`, part: "leg", place: "hull" },
      part: { id: "leg", name: "leg", kind: "legs", points: [], shape: { hint: "box", length_m: 6, radius_m: 1, solids: [{ stations: [at(2, 0), at(-1, 1)] }] } } } as unknown as PlacedPart;
  };
  const placed = [30, 90, 150, 210, 270, 330].map(leg);
  const feet = tailFeet(placed, 0)!;
  assert.equal(feet.length, 6);
  // 5.5 m to the part and 2 m on out to its foot.
  for (const [y, z] of feet) assert.ok(Math.abs(Math.hypot(y, z) - 7.5) < 1e-6, `${y}, ${z}`);
  // An engine bell below the feet: it would stand on that.
  assert.equal(tailFeet(placed, -1), null);
  const mesh = { bounds: [[0, -7.5, -7.5], [50, 7.5, 7.5]], hull_bounds: [[3, -4.5, -4.5], [50, 4.5, 4.5]] } as never;
  const slope = (x: number) => 0.15 * x;
  const on = touchdown(shipFooting(mesh, undefined, feet), 50, 0, [0, 0], slope, LIM);
  const off = touchdown(shipFooting(mesh), 50, 0, [0, 0], slope, LIM);
  assert.ok(on.rest.tip_deg > off.rest.tip_deg + 3, `${on.rest.tip_deg} against ${off.rest.tip_deg}`);
  assert.match(touchdownWords(on), /on its legs/);
  assert.match(touchdownWords(off), /on its tail/);
});
