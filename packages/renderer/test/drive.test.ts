import assert from "node:assert/strict";
import { test } from "node:test";
import type { BuiltModel } from "../src/ground-built.ts";
import { inTheWay, keepPath, vehicleEdge, startDrive, stepDrive, cellsHit, type DriveFigures, type DriveGround, type DriveKeys, type DriveLimits, type DriveState } from "../src/drive.ts";

// Round figures for a small rover: what it does here is judged against sums done by hand, not against a real one.
const F: DriveFigures = { wheel_count: 4, wheel_width: 0.8, tread_width: 0.23, wheel_power: 200, drive_efficiency: 0.8, geared_speed: 4, track_width: 1.8, base_m: 2.3, weight_height: 0.6, face_area: 2, turn_radius_m: 3, store_j: 1e7, load_kg: 0 };
const MASS = 700;
const limits = (g: number, o: Partial<DriveLimits> = {}): DriveLimits => ({ sinkage: 0.02, steepest_climb: 0.4, tipping_slope: 1.5, hardest_turn: 0.5 * g, hardest_stop: 0.5 * g, top_speed: 4, rolling_resistance: 0.1 * MASS * g, energy_per_metre: 0.125 * MASS * g, ...o });
const flat: DriveGround = { heightAt: () => 0, blocked: () => false };
const on = (go: number, turn = 0, brake = false): DriveKeys => ({ go, turn, brake });
function run(s: DriveState, keys: DriveKeys, seconds: number, g: DriveGround, gravity: number, o: Partial<DriveLimits> = {}, each?: (s: DriveState) => void, f = F): DriveState {
  for (let t = 0; t < seconds; t += 0.05) {
    s = stepDrive(s, keys, f, limits(gravity, o), MASS, { gravity, air_density: 0 }, g, 0.05);
    each?.(s);
  }
  return s;
}

test("on the level it reaches its top speed, stops as short as its grip allows, and spends what the resistance costs", () => {
  const up = run(startDrive(0, 0, 0, 90), on(1), 30, flat, 1.62);
  assert.ok(Math.abs(up.speed - 4) < 0.1, `${up.speed} m/s`);
  assert.ok(up.x > 80 && Math.abs(up.y) < 1e-6, "it goes the way it faces: east");
  // Work against the resistance and to its speed, over the motors' share.
  const work = (0.1 * MASS * 1.62 * up.gone_m + 0.5 * MASS * up.speed ** 2) / F.drive_efficiency;
  assert.ok(Math.abs(up.used_j / work - 1) < 0.05, `${up.used_j} J against ${work}`);
  const stopped = run(up, on(0, 0, true), 12, flat, 1.62);
  assert.equal(stopped.speed, 0);
  // v²/2a with grip and resistance both holding it.
  const short = up.speed ** 2 / (2 * 0.6 * 1.62);
  assert.ok(Math.abs(stopped.gone_m - up.gone_m - short) < 0.3, `stopped in ${stopped.gone_m - up.gone_m} m, not ${short}`);
});

test("weak gravity makes it clumsy: it turns wider at speed, and at a crawl no tighter than its wheels allow", () => {
  const circle = (gravity: number, top_speed: number) => {
    const s = run(startDrive(0, 0, 0, 0), on(1, 1), 20, flat, gravity, { top_speed });
    const t = run(s, on(1, 1), 1, flat, gravity, { top_speed });
    return (t.gone_m - s.gone_m) / (t.heading - s.heading);
  };
  assert.ok(Math.abs(circle(1.62, 1) - 3) < 0.05);
  assert.ok(Math.abs(circle(1.62, 4) - 16 / 0.81) < 1, `${circle(1.62, 4)} m`);
  assert.ok(Math.abs(circle(9.81, 4) - 16 / 4.905) < 0.3, `${circle(9.81, 4)} m`);
});

test("it climbs what its grip allows and no more, holds on its brakes, and is stopped by what stands in its way", () => {
  const hill = (k: number): DriveGround => ({ heightAt: (_x, y) => k * y, blocked: () => false });
  assert.ok(run(startDrive(0, 0, 0, 0), on(1), 20, hill(0.2), 1.62).gone_m > 10);
  const stuck = run(startDrive(0, 0, 0, 0), on(1), 10, hill(0.7), 1.62);
  assert.equal(stuck.held, "steep");
  assert.ok(stuck.y < 0.5, "it goes no way up");
  assert.ok(run(startDrive(0, 0, 0, 0), on(0), 20, hill(0.3), 1.62).gone_m < 0.05, "left alone it stays put");
  const wall = run(startDrive(0, 0, 0, 0), on(1), 20, { heightAt: () => 0, blocked: (_x, y) => y > 5 }, 1.62);
  assert.ok(wall.y <= 5 && wall.y > 4.8 && wall.held === "blocked");
  // Nosed up to it with the wheel hard over, it does not swing into the wall, and it backs away.
  const nose: DriveGround = { heightAt: () => 0, blocked: (_x, y, _z, h) => y + 1.5 * Math.cos(h) + 0.9 * Math.abs(Math.sin(h)) > 5 };
  const nosed = run(run(startDrive(0, 0, 0, 0), on(1), 20, nose, 1.62), on(1, 1), 5, nose, 1.62);
  assert.equal(nose.blocked(nosed.x, nosed.y, 0, nosed.heading), false);
  assert.ok(run(nosed, on(-1), 5, nose, 1.62).y < nosed.y - 3, "it backs away");
  // Put down already touching something, it can still be driven off.
  assert.ok(run(startDrive(0, 6, 0, 0), on(-1), 8, nose, 1.62).y < 3);
  // But nothing is driven on and on through what it may not be in, a sea for one.
  assert.ok(run(startDrive(0, 0, 0, 0), on(1), 30, { heightAt: () => 0, blocked: () => true }, 1.62).y < 10.5);
  const bank = run(startDrive(0, 0, 0, 0), on(1), 20, { heightAt: (x, y) => (y > 5 ? 2 * x : 0), blocked: () => false }, 1.62);
  assert.equal(bank.held, "side");
});

test("over the same crest it leaves the ground in weak gravity and hugs it in strong, and the bound is a thrown thing's", () => {
  // A smooth ridge, 0.7 m high and about 5 m through, met at the same speed in both.
  const ridge: DriveGround = { heightAt: (_x, y) => 0.7 * Math.exp(-(((y - 40) / 2) ** 2)), blocked: () => false };
  const aloft = (gravity: number) => {
    let [n, high] = [0, 0];
    const end = run(startDrive(0, 0, 0, 0), on(1), 25, ridge, gravity, {}, (s) => (s.load === 0 && n++, (high = Math.max(high, s.z))), { ...F, wheel_power: 4000 });
    return { s: n * 0.05, high, end };
  };
  const [moon, home] = [aloft(1.62), aloft(9.81)];
  assert.ok(moon.s >= 0.5, `in the air ${moon.s} s`);
  assert.ok(home.s < moon.s / 3, `${home.s} s against ${moon.s}`);
  assert.ok(Math.abs(moon.end.z) < 0.01 && Math.abs(moon.end.load - 1) < 0.02, "it settles again");
  assert.ok(moon.high < 1.6, `thrown to ${moon.high} m`);
});

test("the path it leaves is a few points on a straight run and more round a bend", () => {
  const laid = (turn: number) => {
    const path: [number, number, number][] = [];
    const last = { heading: 0 };
    let t = 0;
    run(startDrive(0, 0, 0, 0), on(1, turn), 60, flat, 9.81, {}, (s) => keepPath(path, s, (t += 0.05), last));
    return path.length;
  };
  assert.ok(laid(0) <= 14, `${laid(0)} points over 230 m`);
  assert.ok(laid(1) > 40);
});

test("a wall, a leg and a hull are in its way; a low sill and a floor well over its head are not", () => {
  // A flat square a metre up or so, its corner at (10, 0): two triangles, in a frame that is the site's own.
  const plate = (z: number): BuiltModel => ({ positions: new Float32Array([10, 0, z, 20, 0, z, 20, 10, z, 10, 10, z]), normals: new Float32Array(12), indices: new Uint32Array([0, 1, 2, 0, 2, 3]), bounds: [[0, 0, 0], [0, 0, 0]] }) as unknown as BuiltModel;
  const stand = { origin: [0, 0, 0] as [number, number, number], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as [[number, number, number], [number, number, number], [number, number, number]], foundation_m: 0 };
  const hits = (z: number, x: number, y: number) => cellsHit(inTheWay(plate(z), stand, () => 0, 0.2, 2), vehicleEdge({ along: 1.5, across: 0.9 }, x, y, 0));
  assert.deepEqual([hits(1, 15, 5), hits(0.1, 15, 5), hits(3, 15, 5)], [true, false, false]);
  assert.deepEqual([hits(1, 9.2, 5), hits(1, 8.5, 5), hits(1, 15, 11), hits(1, 15, 12)], [true, false, true, false]);
});

test("a rover geared to crawl gets under way, at a crawl", () => {
  // 19 W at the ground against 260 N: enough for 7 cm/s, and never enough at walking pace.
  const weak = { ...F, wheel_power: 6, geared_speed: 0.05 };
  const s = run(startDrive(0, 0, 0, 0), on(1), 60, flat, 3.71, { top_speed: 0.05 }, undefined, weak);
  assert.ok(Math.abs(s.speed - 0.05) < 0.02 && s.gone_m > 2, `${s.speed} m/s, ${s.gone_m} m`);
});
