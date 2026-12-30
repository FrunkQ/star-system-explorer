// A mine's pit and its tip hold the rock the kernel says they do, and stand no steeper than rock does.
import assert from "node:assert/strict";
import { test } from "node:test";
import { deepOf, digReach, movedBy, pitOf, tipOf, type Dig } from "../src/base-digs.ts";

/** The ground moved, added up ring by ring as the drawn ground fades it. */
const sum = (digs: readonly Dig[]) => {
  let v = 0;
  const step = 0.25;
  for (let r = step / 2; r < digReach(digs); r += step)
    for (const d of digs) {
      const x = Math.min(1, Math.max(0, 1 - (r - d.half_width_m) / d.side_m));
      v += d.by_m * x * x * (3 - 2 * x) * 2 * Math.PI * r * step;
    }
  return v;
};

test("a pit holds what was taken from it, in benches one inside the next", () => {
  for (const m3 of [2e4, 1.6e6, 4e7]) {
    const pit = pitOf(m3);
    assert.ok(Math.abs(-sum(pit) / m3 - 1) < 0.02, `${m3}: ${sum(pit)}`);
    for (const [i, d] of pit.entries()) if (i) assert.ok(d.half_width_m + d.side_m < pit[i - 1]!.half_width_m + 0.2, "a bench to walk on");
    assert.ok(pit.at(-1)!.half_width_m > 0);
  }
  assert.ok(pitOf(4e7).length > pitOf(2e4).length);
});

test("a tip holds what was thrown away, at the slope loose rock stands at", () => {
  for (const m3 of [2e4, 1.6e6]) {
    const tip = tipOf(m3);
    assert.ok(Math.abs(sum([tip]) / m3 - 1) < 0.02);
    // The fade is steepest half way, at one and a half times its mean.
    const steepest = (Math.atan((1.5 * tip.by_m) / tip.side_m) * 180) / Math.PI;
    assert.ok(steepest > 33 && steepest < 42, `${steepest}`);
  }
});

test("with no room to widen, a pit goes down steeper, and then gives less than was asked", () => {
  const free = pitOf(1e6);
  const rim = digReach(free);
  const more = pitOf(1.5e6, rim);
  assert.ok(digReach(more) <= rim + 0.11 && deepOf(more) > 1.4 * deepOf(free), `${digReach(more)} of ${rim}, ${deepOf(more)} deep`);
  assert.ok(Math.abs(-sum(more) / 1.5e6 - 1) < 0.02);
  const most = pitOf(1e8, rim);
  assert.ok(digReach(most) <= rim + 0.11 && movedBy(most) < 2e6);
  for (const [i, d] of most.entries()) if (i) assert.ok(d.half_width_m + d.side_m < most[i - 1]!.half_width_m + 0.2, "a bench to walk on");
  assert.ok(digReach([tipOf(1e8, 50)]) <= 50.11);
});
