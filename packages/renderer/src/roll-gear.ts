// The wheels a craft that lands on a runway folds out (LA3), for any such craft that draws none of its own: a pair a
// little behind its middle and one under its nose, on legs just long enough that its tail clears the ground at the angle
// it touches down. Where they sit along the hull and how fat the tyres are is a picture choice (fudge LA3-wheels).

import type { PlacedPart } from "./ship-build.ts";

/** One leg: where it hangs from in its build's frame (x stern to bow, y port to starboard, z up), metres, and its tyres. */
export interface RollLeg {
  hinge: [number, number, number];
  tyres: number;
}
export interface RollGear {
  /** The main pair, then the nose's. */
  legs: RollLeg[];
  /** From a hinge down to the ground, metres. */
  leg_m: number;
  tyre_m: number;
  /** The main pair's place from the stern, metres: it turns about them as its nose comes down. */
  main_m: number;
  /** The ground under the build's own axis when it stands on them, metres. */
  under_m: number;
}

/** Shares of a craft's length: the main pair and the nose's from its stern, and a tyre's radius. */
const ALONG = { main: 0.35, nose: 0.85, tyre: 0.015 };

/** How wide the body that carries the wheels is, metres: the part that says what its wheels bear, else the fattest there is but its wings. */
export function bodyWidth(placed: readonly PlacedPart[]): number {
  const says = placed.find((q) => q.part.figures?.["wheels_sink_m_s"]);
  return 2 * (says?.part.shape.radius_m ?? Math.max(0, ...placed.filter((q) => q.part.kind !== "wing").map((q) => q.part.shape.radius_m)));
}

/** `bounds`: the whole craft's; `hull_width_m`: its body's alone; `nose_up_deg`: as it touches. */
export function rollGear(bounds: readonly [readonly number[], readonly number[]], hull_width_m: number, nose_up_deg: number): RollGear {
  const [lo, hi] = bounds;
  const long = hi[0]! - lo[0]!;
  const tyre = ALONG.tyre * long;
  const main = ALONG.main * long;
  const leg = Math.max(3 * tyre, main * Math.tan((Math.max(0, nose_up_deg) * Math.PI) / 180) + tyre / 2);
  const z = lo[2]!;
  const out = 0.6 * hull_width_m;
  return {
    legs: [
      { hinge: [lo[0]! + main, -out, z], tyres: 2 },
      { hinge: [lo[0]! + main, out, z], tyres: 2 },
      { hinge: [lo[0]! + ALONG.nose * long, 0, z], tyres: 2 },
    ],
    leg_m: leg,
    tyre_m: tyre,
    main_m: main,
    under_m: leg - z,
  };
}

/** How far out they are, 0 to 1: swung out over six seconds, down and locked ten before the touch. */
export const wheelsOut = (t_s: number, touch_s: number | null): number => (touch_s === null ? 0 : Math.min(1, Math.max(0, (t_s - (touch_s - 16)) / 6)));
