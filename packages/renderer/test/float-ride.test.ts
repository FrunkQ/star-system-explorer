import assert from "node:assert/strict";
import { test } from "node:test";
import { afloatRide, eased, lies, ridden, wavesFor } from "../src/float-ride.ts";
import { swellAt } from "../src/sea.ts";

const trains = [
  { k: 0.04, a: 1.4, w: 0.63, dir: 0.3, phase: 0.4 },
  { k: 0.09, a: 0.5, w: 0.94, dir: -0.8, phase: 2.1 },
  { k: 0, a: 0, w: 0, dir: 0, phase: 0 },
];
// What a cork does: it goes with the water, whole and at once.
const cork = (heading?: number) =>
  wavesFor(trains, heading).map((w) => {
    const slope = (((2 * Math.PI) / w.wavelength_m) * w.amplitude_m * 180) / Math.PI;
    const a = ((w.along_deg ?? 0) * Math.PI) / 180;
    return { rise_m: w.amplitude_m, rise_lag: 0, lean_deg: slope * Math.cos(a), lean_lag: 0, roll_deg: slope * Math.sin(a), roll_lag: 0 };
  });

test("the smallest thing afloat rises and tips with the drawn water, whichever way it points", () => {
  for (const heading of [undefined, 0, 1.1])
    for (const [x, y, t] of [[0, 0, 0], [31, -12, 7.3], [-80, 44, 100]] as const) {
      const r = afloatRide(trains, cork(heading), x, y, t, heading);
      const sea = swellAt(trains, x, y, t);
      assert.ok(Math.abs(r.rise_m - sea.rise_m) < 1e-9, `${r.rise_m} against ${sea.rise_m}`);
      // Its top points back from the way the surface climbs.
      assert.ok(Math.abs(r.east + sea.east) < 1e-9 && Math.abs(r.north + sea.north) < 1e-9);
    }
});
test("what lags is where the wave was before", () => {
  const one = [trains[0]!];
  const late = [{ ...cork()[0]!, rise_lag: 0.5 }];
  assert.ok(Math.abs(afloatRide(one, late, 0, 0, 10).rise_m - swellAt(one, 0, 0, 10 - 0.5 / one[0]!.w).rise_m) < 1e-9);
});
test("it is tipped about the surface, square and unstretched", () => {
  const s = ridden({ origin: [0, 0, 20], axes: [[0, 0, 1], [1, 0, 0], [0, 1, 0]], foundation_m: 0 }, { rise_m: 2, east: 0.1, north: 0 }, 100);
  assert.ok(Math.abs(s.axes[0][0] - Math.sin(0.1)) < 1e-12 && Math.abs(s.axes[0][2] - Math.cos(0.1)) < 1e-12);
  // 80 m under the surface, its foot swings the other way.
  assert.ok(Math.abs(s.origin[0] + 80 * Math.sin(0.1)) < 1e-9 && Math.abs(s.origin[2] - (102 - 80 * Math.cos(0.1))) < 1e-9);
  assert.deepEqual(eased({ rise_m: 2, east: 0.1, north: 0 }, 0), { rise_m: 0, east: 0, north: 0 });
});
test("a craft that came down goes from its splash to its rest, turning about the middle of its mass", () => {
  const rest = { lean_deg: 90, way: "level", under_m: 3, over_m: 6, mass_over_m: 1.5, bob_s: 4, rock_s: 20, roll_s: 3, from_deg: [5, 175] as [number, number] };
  const s = { hull: { mass_at_m: 20 }, rest, settling: [{ t_s: 0, mass_over_m: 20, lean_deg: 0 }, { t_s: 10, mass_over_m: 10, lean_deg: 60 }] };
  const start = lies(s, 0, 100, [5, 0], 0)!;
  assert.ok(Math.abs(start.foot[2] - 100) < 1e-9 && start.up[2] === 1 && !start.settled, "it touches with its foot at the surface");
  const end = lies(s, 1e6, 100, [5, 0], 0)!;
  assert.ok(end.settled && Math.abs(end.foot[2] - 101.5) < 1e-9 && Math.abs(end.foot[0] + 15) < 1e-9 && Math.abs(end.up[0] - 1) < 1e-9, "and lies along the way it fell");
});
