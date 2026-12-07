// RC3: a rocky world's decks carried by the kernel's flow between kernel pictures (deck-folds.ts): the same closed
// form the kernel carries its day's cloud by (crates/sse-weather/src/folds.rs), written once for processor and GPU.
import { test } from "node:test";
import assert from "node:assert/strict";
import { carriedFrom, foldTurners, stormActs, FOLD_TURNERS } from "../src/deck-folds.ts";
import type { CarryStorm, FlowTable } from "../src/stirred-carry.ts";

const DAY = 86400;
const A = 6.371e6;
const DEG = 180 / Math.PI;
const low = (over: Partial<CarryStorm> = {}): CarryStorm => ({ lat_deg: 45, lon_deg: 0, size_km: 2000, aspect: 0, strength: 25, sense: 1, born: 9, ends: 13, day_ref: 10, drift_deg_d: 0, rises_and_falls: true, ...over });
const flow = (storms: CarryStorm[], u = 0, turn = 1): FlowTable => ({ day: 10, radius_m: A, turn, renewal_days: 1.2, u_step_deg: 1, u_m_s: Array.from({ length: 181 }, () => u), layer_rise: 0.3, storms });
const angle = (a: [number, number], b: [number, number]) => {
  const p = [Math.cos(a[0] / DEG) * Math.cos(a[1] / DEG), Math.cos(a[0] / DEG) * Math.sin(a[1] / DEG), Math.sin(a[0] / DEG)];
  const q = [Math.cos(b[0] / DEG) * Math.cos(b[1] / DEG), Math.cos(b[0] / DEG) * Math.sin(b[1] / DEG), Math.sin(b[0] / DEG)];
  return Math.acos(Math.min(1, p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]!));
};

test("with no storms a deck slides along its row by its wind, as before", () => {
  const [la, lo] = carriedFrom(flow([], 10), 45, 0, DAY);
  const want = -((10 * DAY) / (A * Math.cos(45 / DEG))) * DEG;
  assert.ok(Math.abs(la - 45) < 1e-9 && Math.abs(lo - want) < 1e-6, `${la} ${lo} ${want}`);
});

test("a northern low on a forward spin winds cloud anticlockwise, and keeps each place's distance from it", () => {
  const f = flow([low()]);
  const east = (1.0e6 / (A * Math.cos(45 / DEG))) * DEG;
  // Carried forward half a day: the cloud now due east of the low was south of east at the key's date.
  const from = carriedFrom(f, 45, east, 0.5 * DAY);
  assert.ok(from[0] < 44.5 && from[1] > 0, `came from ${from}`);
  assert.ok(Math.abs(angle(from, [45, 0]) - angle([45, east], [45, 0])) < 1e-9, "a turn about the low, not a pull");
  // The same low on a backward spin, or south of the equator, turns the other way.
  const back = carriedFrom(flow([low()], 0, -1), 45, east, 0.5 * DAY);
  assert.ok(back[0] > 45.5, `backward spin: ${back}`);
  const south = carriedFrom(flow([low({ lat_deg: -45 })]), -45, east, 0.5 * DAY);
  assert.ok(south[0] > -44.5, `southern low: ${south}`);
});

test("carrying a later key back undoes carrying an earlier key forward over the same hours", () => {
  // Key at day 10; a place carried forward 6 hours and the place it came from carried back 6 hours from day 10.25.
  const f = flow([low({ drift_deg_d: 4, drift_lat_deg_d: 1 })], 8);
  const at: [number, number] = [46, 6];
  const back = carriedFrom(f, at[0], at[1], 0.25 * DAY);
  const later: FlowTable = { ...f, day: 10.25 };
  const again = carriedFrom(later, back[0], back[1], -0.25 * DAY);
  assert.ok(angle(again, at) < 0.02 / DEG, `${again} against ${at}`);
});

test("a storm rising and dying acts half its life, and nothing past three radii turns", () => {
  assert.ok(Math.abs(stormActs(low(), 0, 20) - 2 * DAY) < 1e-6);
  assert.equal(stormActs(low(), 13, 15), 0);
  const far = (3.01 * 1.0e6 * DEG) / A;
  const [la, lo] = carriedFrom(flow([low()]), 45 + far, 0, 0.5 * DAY);
  assert.ok(Math.abs(la - 45 - far) < 1e-9 && Math.abs(lo) < 1e-9);
});

test("the GPU carries at most its slots of storms, the largest, in the order the kernel undoes them", () => {
  const many = Array.from({ length: FOLD_TURNERS + 5 }, (_, i) => low({ lon_deg: 20 * i, strength: 10 + i, born: 9 + 0.01 * i }));
  const fwd = foldTurners(flow(many), 0.5 * DAY);
  assert.equal(fwd.length, FOLD_TURNERS);
  // The five weakest are dropped; forward from the key the table's order (latest born first) is kept.
  const lon = (t: { c: number[] }) => Math.round(Math.atan2(t.c[1]!, t.c[0]!) * DEG);
  assert.deepEqual(fwd.map(lon), many.slice(5).map((s) => (s.lon_deg > 180 ? s.lon_deg - 360 : s.lon_deg)));
  const bwd = foldTurners(flow(many), -0.5 * DAY);
  assert.deepEqual(bwd.map(lon), fwd.map(lon).reverse());
  assert.ok(fwd.every((t) => t.k < 0) && bwd.every((t) => t.k > 0), "forward turns back, back turns on");
});
