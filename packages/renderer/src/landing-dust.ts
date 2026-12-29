// The dust a landing raises (LB1), from the kernel's figures (`plan_descent`'s `blast.blowing`: what is carried off each
// second, how far out, and the gas's speed). A picture only: the grains are not followed, and nothing of it is kept.
// - With no air nothing slows the grains and nothing holds them up: a flat sheet flies straight out along the ground,
//   and is gone the moment the engine stops.
// - With air the grains are carried by the wind the jet makes, slow, and roll up into clouds that hang and thin after.
import type { LandingScar } from "../../ui-contract/src/index.ts";

/** The angle a sheet with no air flies out at, radians: 1 to 3 degrees off the Moon's ground (Immer et al. 2011, doi 10.1016/j.icarus.2011.04.018). */
export const SHEET_RISE = (2 * Math.PI) / 180;
/** The grains' speed over the gas's where there is no air: they leave long before it has them at its own speed (fudge register, LB1). */
const GRAIN_SHARE = 0.3;
/** Density of the grains, kg/m³: rock (fudge register, LB1). */
const GRAIN_KG_M3 = 2800;
/** The part of what is carried off that is fine enough to hang in air (fudge register, LB1). */
const HANGS = 0.15;
/** A cloud's height over how far out it has rolled: a jet along the ground thickens by about a tenth of its way, and rolls up to twice that. */
const ROLLS_UP = 0.2;
/** How long a cloud takes to thin away once the engine stops, s (fudge register, LB1). */
const HANGS_S = 14;

export interface LandingDust {
  /** The point under the engines, on the ground, site metres. */
  at: readonly [number, number, number];
  /** Is there air to roll it up? */
  air: boolean;
  /** How far out the ground is still being lifted, m. */
  out_m: number;
  /** How thick it is seen straight down through at `out_m`: its optical depth. */
  depth: number;
  /** How fast it runs outward, m/s. */
  speed_m_s: number;
  /** How far the clouds have rolled out, m (0 with no air). */
  rolled_m: number;
}

/** How much light a load of grains stops, seen straight through: kg/m² over their size and density (geometric optics). */
const depthOf = (kg_m2: number, grain_m: number) => (3 * kg_m2) / (2 * GRAIN_KG_M3 * grain_m);

/**
 * The dust in the air with the feet `height_m` over the ground, or `since_s` after it touched down. Null: none.
 * `sinking_m_s`: how fast it comes down, for how long the cloud has had to roll out.
 */
export function dustNow(scar: LandingScar, at: readonly [number, number, number], air: boolean, height_m: number, sinking_m_s: number, since_s = 0): LandingDust | null {
  const all = scar.blowing;
  const first = all[0];
  if (!first || height_m > first.height_m || (since_s > 0 && (!air || since_s > HANGS_S))) return null;
  const k = all.findIndex((b) => b.height_m <= height_m);
  const now = all[k < 0 ? all.length - 1 : k]!;
  const before = all[Math.max(0, (k < 0 ? all.length : k) - 1)]!;
  // Between two lines of the story, by height.
  const f = before.height_m > now.height_m ? Math.min(1, Math.max(0, (before.height_m - height_m) / (before.height_m - now.height_m))) : 1;
  const mix = (a: number, b: number) => a + (b - a) * f;
  const kg_s = mix(before.kg_s, now.kg_s);
  const out_m = Math.max(1, mix(before.out_m, now.out_m));
  const gas = Math.max(1, mix(before.gas_m_s, now.gas_m_s));
  if (!air) {
    const speed_m_s = GRAIN_SHARE * gas;
    return { at, air, out_m, depth: depthOf(kg_s / (2 * Math.PI * out_m * speed_m_s), scar.grain_m), speed_m_s, rolled_m: 0 };
  }
  // The front of a jet along the ground: its speed falls as one over the distance, so it runs as the root of the time.
  const lit_s = (first.height_m - height_m) / Math.max(0.5, sinking_m_s) + since_s;
  const rolled_m = out_m * Math.sqrt(1 + (2 * gas * lit_s) / (10 * out_m));
  const load = (HANGS * kg_s * Math.max(1, lit_s - since_s)) / (Math.PI * rolled_m * rolled_m);
  return { at, air, out_m, depth: depthOf(load, scar.grain_m) * (1 - since_s / HANGS_S) ** 2, speed_m_s: gas, rolled_m };
}

/** How high a cloud stands that has rolled this far, m. */
export const cloudHigh = (rolled_m: number): number => ROLLS_UP * rolled_m;
