import assert from "node:assert/strict";
import { test } from "node:test";
import { towAt, towThickEnough, type LineTows } from "../src/tow-line.ts";

const CABLE = { density_kg_m3: 1500, strength_j_kg: 2e6 };
/** A snatch that grows as the line's width, as a stiffer line's does. */
const tow = (radius_m: number, thrust_n: number): LineTows => {
  const parts_at_n = CABLE.density_kg_m3 * CABLE.strength_j_kg * Math.PI * radius_m ** 2;
  const pull = thrust_n + 4e8 * radius_m;
  const at = (t_s: number) => ({ after_s: t_s, ship_m_s: 0, load_m_s: 0, apart_m: 0, closing_m_s: 0, pull_n: 0, load_pull_n: 0, felt_g: 0, load_felt_g: 0 });
  const craft = { mass_t: 1, felt_most_g: 0, g_limit: null };
  return { ship: craft, load: craft, thrust_n, every_s: 0.5, run: { moments: [0, 0.5, 1].map(at), shapes: [], parts_at_n, pull_most_n: Math.min(pull, parts_at_n), most_after_s: 0, steady_n: 0, parted_s: pull > parts_at_n ? 1 : null, loose_s: null, met_s: null, met_m_s: null } };
};

test("a line left to the sums is thick enough for the snatch, and not far thicker", async () => {
  for (const thrust of [1e4, 1e6, 3e7]) {
    let runs = 0;
    const { r, radius_m } = await towThickEnough(async (m) => (runs++, { ok: true, tow: tow(m, thrust) }), CABLE);
    const t = r.tow.run;
    assert.equal(t.parted_s, null);
    assert.ok(t.pull_most_n <= 0.5 * t.parts_at_n && runs < 13);
    assert.ok(radius_m < 0.35, `${radius_m} m`);
  }
});

test("what cannot be worked out is handed back at once", async () => {
  let runs = 0;
  const { r } = await towThickEnough(async () => (runs++, { ok: false as const, message: "no" }), CABLE);
  assert.equal(r.ok, false);
  assert.equal(runs, 1);
});

test("the clock finds the moment it is at and how far on to the next", () => {
  const t = tow(0.1, 1e6);
  assert.deepEqual(towAt(t, 0.75), { i: 1, k: 0.5 });
  assert.deepEqual(towAt(t, 9), { i: 2, k: 0 });
});
