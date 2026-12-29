// The mark a landing leaves on open ground (LB1): what the kernel is told of the ship (its nozzles and feet, off its own
// model), and its answer as groundworks, the shapes every other worked ground is kept in. The kernel works the sizes out
// (crates/sse-nav/src/blast.rs); nothing here decides how deep or how wide.
import type { GroundShape, LandingBlast, LandingScar } from "../../ui-contract/src/index.ts";
import { STOCK_LEG, STOCK_NOZZLE, type LanderFooting } from "./lander-rest.ts";
import type { LanderShip } from "./surface-lander.ts";

/** How far legs give as they take the weight, over their height, where the design does not say (fudge register, LB1). */
const LEG_GIVES = 0.1;
/** How far past its foot a dent's edge runs, over the foot's half-width. */
const DENT_EDGE = 0.5;

/** Its nozzles' own figures from where each stands: `along` and `across` from its middle, `up` over its feet, all metres. */
function nozzlesOf(at: readonly { along: number; across: number; up: number; r: number }[]): Omit<LandingBlast, "feet"> | null {
  const n = at.length;
  if (!n) return null;
  const mean = (f: (a: (typeof at)[number]) => number) => at.reduce((s, a) => s + f(a), 0) / n;
  const [x, y] = [mean((a) => a.along), mean((a) => a.across)];
  return {
    // Engines of several sizes count as that many of one with the same whole mouth.
    exit_width_m: 2 * Math.sqrt(mean((a) => a.r * a.r)),
    engines: n,
    engine_ring_m: Math.sqrt(mean((a) => (a.along - x) ** 2 + (a.across - y) ** 2)),
    nozzle_height_m: Math.max(0, mean((a) => a.up)),
  };
}

/** The lander as its blast is asked for: the ship's own model `height_m` tall, or the stock shape. Null: no engine to be seen. */
export function blastOf(ship: LanderShip | null, footing: LanderFooting, height_m: number): LandingBlast | null {
  if (!(height_m > 0)) return null;
  if (!ship) {
    const H = height_m;
    return { exit_width_m: 2 * STOCK_NOZZLE.r * H, engines: 1, engine_ring_m: 0, nozzle_height_m: STOCK_NOZZLE.up * H, feet: { count: footing.feet.length, width_m: 2 * STOCK_LEG.pad * H, give_m: 2 * footing.stroke * H } };
  }
  if (ship.belly) {
    const b = ship.belly;
    const sole = b.landed.bounds[0][2];
    const n = nozzlesOf(b.jets.map((j) => ({ along: j.at[0], across: j.at[1], up: j.at[2] - sole, r: j.r_m })));
    return n && { ...n, ...(b.sole_m.width > 0 ? { feet: { count: b.feet.length, width_m: b.sole_m.width, give_m: LEG_GIVES * b.sole_m.leg } } : {}) };
  }
  // On its tail, drawn `height_m` long: on its own legs, or its stern's rim, which has no feet to dent the ground with.
  const [lo, hi] = ship.mesh.bounds;
  const k = height_m / (hi[0] - lo[0]);
  const feet = ship.feet && ship.sole_m && ship.sole_m.width > 0 ? { feet: { count: ship.feet.length, width_m: k * ship.sole_m.width, give_m: LEG_GIVES * k * ship.sole_m.leg } } : {};
  // Engines of its own high up its sides set it down (`sets_down_on`): the ones at its tail are out by then.
  const ring = ship.high_engines;
  if (ring) return { exit_width_m: 2 * ring.mouth_m, engines: ring.n, engine_ring_m: ring.out_m, nozzle_height_m: ring.up_m, ...feet };
  const n = nozzlesOf((ship.nozzles ?? []).map((j) => ({ along: k * j.exit[1], across: k * j.exit[2], up: k * (j.exit[0] - lo[0]), r: k * j.r_m })));
  return n && { ...n, ...feet };
}

/** The groundworks a landing leaves: the ground swept round it, the pit under its jet, and its feet's dents, each where there is one. */
export function scarShapes(scar: LandingScar, middle: [number, number], feet: readonly [number, number][], foot_width_m: number): GroundShape[] {
  const out: GroundShape[] = [];
  const dish = (d: { depth_m: number; radius_m: number }, more: Partial<GroundShape> = {}) => out.push({ line: [middle], half_width_m: 0, side_m: d.radius_m, change: { by_m: -d.depth_m }, ...more });
  if (scar.swept) dish(scar.swept, { sweeps: { ...(scar.stones ?? { stone_m: 0, out_m: 0 }), bared_m: scar.dust_m } });
  if (scar.pit) dish(scar.pit);
  if (scar.foot_m && feet.length) out.push({ line: [...feet], half_width_m: foot_width_m / 2, side_m: (DENT_EDGE * foot_width_m) / 2, change: { by_m: -scar.foot_m }, spots: true });
  return out;
}
