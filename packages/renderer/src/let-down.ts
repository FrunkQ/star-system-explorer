// A craft with one thing let out on a line (HL1), measured from its build: her own model and the thing's, where the line
// is made fast, and her size as the sums of the air's push on her take it (`hang_line`).
import type { HullShape, PartsPalette, ShipState, ShipTotals } from "../../ui-contract/src/index.ts";
import { frameOf, placeBuild, type BuildRecipe } from "./ship-build.ts";
import { hangingOff, wayOut } from "./ship-states.ts";
import { lineEnd } from "./pair.ts";
import { builtModel, type BuiltModel } from "./ground-built.ts";

type V3 = [number, number, number];

export interface HeldParts {
  ship: BuiltModel;
  /** What hangs on the line's end, on its own. */
  end: BuiltModel | null;
  /** Where the line is made fast on her, in her build's frame, and the way out from her hull there. */
  fast: V3;
  clock: [number, number];
}

/** A line shorter than this is a mooring, not something let down into the air, m. */
const LET_DOWN_M = 1000;

/** What a state lets down on a line, and how far; null where it lets nothing down. */
export function letsDown(state: Pick<ShipState, "mounts"> | null | undefined): { key: string; length_m: number } | null {
  for (const [key, m] of Object.entries(state?.mounts ?? {})) if (typeof m === "object" && m.let_out_m >= LET_DOWN_M) return { key, length_m: m.let_out_m };
  return null;
}

/** Her model in a state with one mount let out, and what is let out, each on its own; null where the state lets nothing out. */
export function partsLetDown(build: BuildRecipe, palette: PartsPalette, state: ShipState | null): HeldParts | null {
  const placed = placeBuild(build, palette).placed;
  const key = letsDown(state)?.key;
  const q = placed.find((x) => x.key === key);
  if (!q) return null;
  const out = new Set(hangingOff(placed, q.key));
  const gone = new Set(Object.entries(state?.mounts ?? {}).flatMap(([k, m]) => (m === "released" ? hangingOff(placed, k) : [])));
  const ship = builtModel(build, palette, {}, 40, { only: new Set(placed.map((x) => x.key).filter((k) => !out.has(k) && !gone.has(k))) });
  if (!ship) return null;
  const way = wayOut(q, placed.find((x) => x.key === q.built.on));
  const flat = Math.hypot(way.y, way.z) || 1;
  const c = frameOf(q).c;
  return { ship, end: builtModel(build, palette, {}, 48, { only: out }), fast: [c[0], c[1], c[2]], clock: [way.y / flat, way.z / flat] };
}

/**
 * Her size as the air meets her: her length, how wide she is across it (the mean of her two ways), and where the line is
 * made fast, ahead of her centre of mass and out from it, with `propellant_t` left in her tanks.
 */
export function airHull(p: Pick<HeldParts, "ship" | "fast" | "clock">, build: BuildRecipe, palette: PartsPalette, state: ShipState | null, totals: ShipTotals, propellant_t: number): HullShape {
  const placed = placeBuild(build, palette).placed;
  const out = new Set(hangingOff(placed, letsDown(state)?.key ?? ""));
  const all = Object.values(totals.held_kg ?? {}).reduce((n, kg) => n + kg, 0);
  const held_kg: Record<string, number> = all > 0 ? { held: propellant_t * 1000 } : {};
  const { mass_at_m: at } = lineEnd({ placed: placed.filter((q) => !out.has(q.key)), centre_m: [0, 0, 0], radius_m: 1, pose: null }, { ...totals, held_kg }, p.fast, [0, 0, 1]);
  const [lo, hi] = p.ship.bounds;
  const off = (p.fast[1] - at[1]) * p.clock[0] + (p.fast[2] - at[2]) * p.clock[1];
  return { length_m: hi[0] - lo[0], width_m: (hi[1] - lo[1] + hi[2] - lo[2]) / 2, fast_at_m: [p.fast[0] - at[0], off] };
}
