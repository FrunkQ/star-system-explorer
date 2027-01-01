// The fuel graph's words and lines (FU1), on a small sweep: what it says to load, what it says of too little and too much, where its lines go, and that a sweep asked for in parts ends.
import assert from "node:assert/strict";
import test from "node:test";
import { flyLoads, fuelDrawing, fuelRequest, fuelSays, loadSays, type FuelFlown, type FuelLoads, type FuelTrip } from "../src/index.ts";

const flown = (t: number, ok: boolean, used: number, more: Partial<FuelFlown> = {}): FuelFlown => ({ load_kg: t * 1000, ok, ends: ok ? "landed" : "crash", used_kg: used * 1000, left_kg: ok ? (t - used) * 1000 : 0, ...more });
const SWEEP: FuelLoads = {
  way: "down",
  flown: [flown(10, false, 10), flown(30, true, 29), flown(40, true, 35), flown(100, true, 60, { how: "engines" }), flown(150, true, 125, { how: "engines-from-orbit" }), flown(200, false, 90)],
  most_kg: 200_000,
  tanks_kg: 200_000,
  dry_kg: 50_000,
  reserve: 0.1,
  leave_kg: 0,
  done: true,
  burns_nothing: false,
  least: 1,
  fill: 2,
  most_left: 3,
  heaviest: 4,
};
const TRIP: FuelTrip = { way: "down", lander: { design: "x" }, system: "s", body: "b", lat_deg: 1, lon_deg: 2 };

test("it says what to load, then why not less and why not more", () => {
  const s = fuelSays(SWEEP, 20_000).join(" ");
  assert.match(s, /^Load about 40 t: it burns 35 t to land and has 5 t left\./);
  assert.match(s, /less than about 30 t it can't land/);
  assert.match(s, /more than about 150 t it's too heavy/);
  assert.match(s, /Past about 100 t it's too heavy for the air to slow it/);
  assert.match(s, /It has 20 t aboard: not enough\./);
  assert.match(fuelSays({ ...SWEEP, burns_nothing: true })[0]!, /needs no fuel/);
  const none = { ...SWEEP, flown: [flown(10, false, 10)], least: undefined, fill: undefined, most_left: undefined, heaviest: undefined };
  assert.match(fuelSays(none)[0]!, /No load was found/);
  assert.equal(loadSays(SWEEP, SWEEP.flown[1]!), "30 t loaded: burns 29 t, 1 t left.");
});

test("the lines cover only the loads that get there, and the rest is shaded out to the edges", () => {
  const d = fuelDrawing(SWEEP, 760, 220, 20_000);
  assert.equal(d.left.length, 1);
  assert.deepEqual(d.fails.map((f) => f.label), [null, "Too heavy"]);
  assert.equal(d.fails[0]!.x, d.plot.left);
  const end = d.fails[1]!;
  assert.ok(Math.abs(end.x + end.width - d.plot.right) < 1e-6);
  assert.deepEqual(d.marks.map((m) => m.id), ["fill", "aboard"]);
  const ys = d.points.flatMap((p) => [p.burned_y, p.left_y]).filter((y): y is number => y !== null);
  assert.ok(ys.every((y) => y >= d.plot.top && y <= d.plot.bottom));
  assert.ok(Math.abs(d.names[0]!.y - d.names[1]!.y) >= 14);
});

test("a sweep is asked for in parts, each going on from the last, and stops when told to", async () => {
  const asked: number[] = [];
  const reader = {
    fuelLoads: async (_: FuelTrip, a: { flown?: FuelFlown[] }) => {
      const n = (a.flown ?? []).length;
      asked.push(n);
      const now = SWEEP.flown.slice(0, Math.min(6, n + 4));
      return { ok: true as const, loads: { ...SWEEP, flown: now, done: now.length === 6 } };
    },
  };
  const r = await flyLoads(reader, TRIP, {}, () => true, () => {});
  assert.ok(r?.ok && r.loads.done);
  assert.deepEqual(asked, [0, 4]);
  assert.equal(await flyLoads(reader, TRIP, {}, () => false, () => assert.fail("handed over after it was stopped")), null);
  const stuck = { fuelLoads: async () => ({ ok: true as const, loads: { ...SWEEP, flown: [], done: false } }) };
  assert.equal((await flyLoads(stuck, TRIP, {}, () => true, () => {}))?.ok, false);
});

test("it is asked as the flight it weighs", () => {
  const q = fuelRequest(TRIP, { flights: 4 });
  assert.equal(q.op, "plan_descent");
  assert.deepEqual(q.loads, { flights: 4 });
  assert.ok(!("way" in q));
});
