// What a landing leaves on the ground, and the dust it raises (LB1): the shapes laid from the kernel's scar.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { LandingScar } from "../../ui-contract/src/index.ts";
import type { LanderShip } from "../src/surface-lander.ts";
import { blastOf, scarShapes } from "../src/landing-scar.ts";
import { dustNow } from "../src/landing-dust.ts";

const scar: LandingScar = {
  swept: { depth_m: 0.03, radius_m: 13 },
  pit: null,
  to_rock: false,
  stones: { stone_m: 0.13, out_m: 1.6 },
  dust_m: 14,
  foot_m: 0.06,
  blowing: [
    { height_m: 20, kg_s: 100, out_m: 5, gas_m_s: 600 },
    { height_m: 0, kg_s: 500, out_m: 14, gas_m_s: 900 },
  ],
  grain_m: 7e-5,
  soil_kg: 20000,
  jet_pa: 2000,
  bears_pa: 9000,
};

test("a landing leaves one swept dish and one set of dents, one for each foot", () => {
  const shapes = scarShapes(scar, [10, 20], [[10, 20.0001], [10, 19.9999], [10.0001, 20], [9.9999, 20]], 0.9);
  assert.equal(shapes.length, 2);
  assert.deepEqual(shapes[0]!.sweeps, { stone_m: 0.13, out_m: 1.6, bared_m: 14 });
  assert.deepEqual(shapes[0]!.change, { by_m: -0.03 });
  assert.equal(shapes[1]!.spots, true);
  assert.equal(shapes[1]!.line.length, 4);
  // A pit is dug over, so it keeps no stones; a ship with no feet leaves no dents.
  const dug = scarShapes({ ...scar, pit: { depth_m: 0.5, radius_m: 1 }, foot_m: null }, [10, 20], [], 0);
  assert.deepEqual(dug.map((s) => [!!s.sweeps, !!s.spots]), [[true, false], [false, false]]);
});

test("dust with no air is gone the moment the engine stops; in air it rolls out, hangs and thins", () => {
  const at = [0, 0, 0] as const;
  assert.equal(dustNow(scar, at, false, 40, 2), null, "too high to raise any");
  const sheet = dustNow(scar, at, false, 5, 2)!;
  assert.equal(sheet.rolled_m, 0);
  assert.ok(sheet.out_m > 5 && sheet.out_m < 14);
  assert.equal(dustNow(scar, at, false, 0, 2, 0.5), null);
  const early = dustNow(scar, at, true, 0, 2, 1)!;
  const late = dustNow(scar, at, true, 0, 2, 8)!;
  assert.ok(late.rolled_m > early.rolled_m && early.rolled_m > 14);
  assert.ok(late.depth < early.depth);
  assert.equal(dustNow(scar, at, true, 0, 2, 60), null);
});

test("a ship that sets down on engines high up its sides is asked for by those, and by its own legs' soles", () => {
  const mesh = { bounds: [[-25, -5, -5], [25, 5, 5]] } as unknown as LanderShip["mesh"];
  const nozzles = [{ exit: [-24, 0, 0] as [number, number, number], r_m: 0.65 }];
  const feet = [[4, 0], [0, 4], [-4, 0], [0, -4]] as const;
  const footing = { feet, com: 0.5, stroke: 0, on_legs: true };
  const tail = blastOf({ mesh, nozzles, feet, sole_m: { width: 1.2, leg: 5 } } as unknown as LanderShip, footing, 50)!;
  assert.deepEqual(tail, { exit_width_m: 1.3, engines: 1, engine_ring_m: 0, nozzle_height_m: 1, feet: { count: 4, width_m: 1.2, give_m: 0.5 } });
  const high = blastOf({ mesh, nozzles, high_engines: { n: 24, up_m: 33.4, out_m: 4.63, mouth_m: 0.25 } } as unknown as LanderShip, footing, 50)!;
  assert.deepEqual(high, { exit_width_m: 0.5, engines: 24, engine_ring_m: 4.63, nozzle_height_m: 33.4 });
});
