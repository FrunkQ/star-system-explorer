// What a lander carries under its deck (GV6; Alex, 31 Dec 2026: "have a dropship drop one"): whether a vehicle fits there,
// where it hangs on the way down, how it is let down on its own wheels, and how she leaves without it. A lander says it
// carries anything by `carries_kg`; the room is read from its own drawn shape, so no second figure can disagree with it.
// Pure: metres and seconds in the site's frame (east, north, up); nothing here draws, and with nothing aboard none of it is asked.
import type { BellyShip } from "./belly-lander.ts";
import type { BuiltModel, BuiltStand } from "./ground-built.ts";

type V3 = [number, number, number];

/** The room under a deck, from the middle of the feet and the level of their soles. */
export interface SlingRoom {
  /** From the ground to the underside, between the legs, and what it may weigh. */
  high_m: number;
  wide_m: number;
  carries_kg: number;
}

/** Air left round what hangs there, m: it swings a little, and the ground is never flat (fudge register, GV6-fulmar). */
const CLEAR = { over_m: 0.35, side_m: 0.35 };
/** How long it takes to let one down, s, and the climb she makes in sight before she is gone, s. */
export const LET_DOWN_S = 5;
export const LEAVES_S = 26;

/** The room under her deck; null for a lander that says it carries nothing, or stands too low. */
export function slingRoom(belly: BellyShip | undefined, carries_kg: unknown): SlingRoom | null {
  if (!belly || typeof carries_kg !== "number" || !(carries_kg > 0)) return null;
  const soles = belly.landed.bounds[0][2];
  // Her deck is level with the tops of her engines: their mouths hang below it, outside the way out.
  const high_m = -soles - 0.26;
  const wide_m = 2 * Math.min(...belly.jets.map((j) => Math.abs(j.at[1]) - j.r_m), ...belly.feet.map((f) => Math.abs(f[1]) - belly.sole_m.width / 2));
  return high_m > 1 && wide_m > 1 ? { high_m, wide_m, carries_kg } : null;
}

/** Whether a vehicle goes under there, and if not, why, in words. */
export function fitsUnder(room: SlingRoom, model: Pick<BuiltModel, "bounds">, mass_kg: number): { ok: true } | { ok: false; why: string } {
  const [lo, hi] = model.bounds;
  if (hi[2] - lo[2] + CLEAR.over_m > room.high_m) return { ok: false, why: "it is too tall to go under her" };
  if (2 * Math.max(-lo[1], hi[1]) + 2 * CLEAR.side_m > room.wide_m) return { ok: false, why: "it is too wide to go between her legs" };
  if (mass_kg > room.carries_kg) return { ok: false, why: "it is too heavy for her" };
  return { ok: true };
}

/** How far off the ground it hangs while she carries it, m: snug under the deck. */
export const hangs_m = (room: SlingRoom, model: Pick<BuiltModel, "bounds">): number => Math.max(0, room.high_m - CLEAR.over_m - (model.bounds[1][2] - model.bounds[0][2]));

/** How far it still hangs so long after she lets it down, 1 to 0: slow to start and slow to touch. */
export function letDown(since_s: number): number {
  const u = Math.min(1, Math.max(0, since_s / LET_DOWN_S));
  return 1 - u * u * (3 - 2 * u);
}

/** Where it stands in the site's frame: under a craft whose soles are at `at`, its nose the way she heads. */
export function slungStand(craft: { at: readonly number[]; heading: readonly number[]; up: readonly number[] }, model: Pick<BuiltModel, "bounds">, off_m: number): BuiltStand {
  const unit = (v: readonly number[]): V3 => {
    const l = Math.hypot(...v) || 1;
    return [v[0]! / l, v[1]! / l, v[2]! / l];
  };
  const up = unit(craft.up);
  const along = craft.heading.reduce((a, h, k) => a + h * up[k]!, 0);
  const nose = unit(craft.heading.map((h, k) => h - along * up[k]!));
  const left: V3 = [up[1] * nose[2] - up[2] * nose[1], up[2] * nose[0] - up[0] * nose[2], up[0] * nose[1] - up[1] * nose[0]];
  const [lo, hi] = model.bounds;
  const [mid, side] = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
  return { origin: [0, 1, 2].map((k) => craft.at[k]! - nose[k]! * mid - left[k]! * side + up[k]! * (off_m - lo[2])) as V3, axes: [nose, left, up], foundation_m: 0 };
}

/** The moment of the way down that she is at so long after leaving the ground: her last half minute flown back up. A hover
 * and a slow climb on the engines take the same push either way (fudge register, GV6-leaving). */
export const leavingAt = (end_s: number, start_s: number, since_s: number): number => Math.max(start_s, end_s - Math.max(0, since_s - 1.5));
/** Whether she is out of the picture by then. */
export const gone = (since_s: number): boolean => since_s >= LEAVES_S + 1.5;
