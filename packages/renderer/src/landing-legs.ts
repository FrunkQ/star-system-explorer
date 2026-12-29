// Legs for a ship that stands on its tail (OS1). How many, how far out and how long follow from the ship: her height sets
// the spread, her engine sets the length, her weight where she lands sets the number. The rule is the parts pack's
// (`palette.legs`, the lunar module's proportions); this lays the legs out.
import type { LegRule, PartsPalette } from "../../ui-contract/src/index.ts";
import { placeBuild, type BuildRecipe, type PlacedPart } from "./ship-build.ts";

/** The copies' shared id: a ship has one set, and laying it out again takes the last set's place. */
const SET = "legs";
const round = (x: number, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
const rad = (d: number) => (d * Math.PI) / 180;

/** How many legs hold a weight (newtons), and how many times the rule's load each then takes: over 1 past the most. */
export function legsFor(weight_n: number, rule: LegRule): { count: number; load: number } {
  const count = rule.counts.find((n) => weight_n <= n * rule.each_n) ?? rule.counts.at(-1)!;
  return { count, load: weight_n / (count * rule.each_n) };
}

/** Where the first of `n` legs goes, so that they all stand as far as they can from what is already round the hull. */
function startClock(n: number, placed: readonly PlacedPart[]): number {
  const step = 360 / n;
  const taken = placed.filter((q) => Math.hypot(q.y, q.z) > 0.05).map((q) => (Math.atan2(q.y, q.z) * 180) / Math.PI);
  const room = (from: number) => Math.min(step, ...taken.map((c) => ((d) => Math.min(d, step - d))((((c - from) % step) + step) % step)));
  return [step / 2, 0, step / 4, (3 * step) / 4].reduce((best, c) => (room(c) > room(best) + 0.5 ? c : best));
}

/** A ship with `n` landing legs, in place of any set she had. Null when the parts have no legs or she has nothing to
 * hold them. `on` is what carries them; left out, her hindmost body that is not an engine. */
export function standOnLegs(build: BuildRecipe, palette: PartsPalette, n: number, on?: string): BuildRecipe | null {
  const rule = palette.legs;
  const leg = rule && palette.parts.find((p) => p.id === rule.part);
  if (!rule || !leg) return null;
  const parts = build.parts.filter((b) => b.sym !== SET);
  const { placed } = placeBuild({ ...build, parts }, palette);
  const bodies = placed.filter((q) => Math.hypot(q.y, q.z) < 0.05 && !["engine", "dish", "solar", "radiator", "legs"].includes(q.part.kind));
  const hold = on ? placed.find((q) => q.key === on) : bodies.sort((a, b) => a.x0 - b.x0)[0];
  if (!hold) return null;
  const { length_m: Lc, radius_m: Rc } = hold.part.shape;
  const stern = Math.min(...placed.map((q) => q.x0));
  const nose = Math.max(...placed.map((q) => q.x0 + q.part.shape.length_m));
  // Held where the body is widest: the middle of a short one, past the rounded end of a long one.
  const up = Math.min(Lc / 2, Rc);
  const drop = hold.x0 + up - stern + rule.clear_m;
  const out = (rule.spread * (nose - stern + rule.clear_m)) / Math.cos(Math.PI / n);
  // No flatter than one across for one down, and never straight down: a strut lying flat would not hold her.
  const reach = Math.min(drop, Math.max(0.35 * drop, out - Rc));
  const held = leg.points.find((p) => p.id === "hang")!.at[0] / leg.shape.length_m;
  const start = startClock(n, placed);
  const key = (i: number) => (i ? `leg-${i + 1}` : "leg");
  return {
    ...build,
    parts: [
      ...parts,
      ...Array.from({ length: n }, (_, i) => ({ key: key(i), part: leg.id, on: hold.key, place: "hull" as const, along: round(up / Lc, 4), clock_deg: round((start + (360 * i) / n) % 360), length_m: round(drop / held), radius_m: round(reach / 2, 3), sym: SET })),
    ],
  };
}

/** How a ship stands on her legs: pad to pad across, and how far she can lean before she goes over (her middle taken as
 * her centre of mass, as the lander's own settling does). Null with fewer than three. */
export function stance(placed: readonly PlacedPart[]): { count: number; across_m: number; tips_deg: number } | null {
  const legs = placed.filter((q) => q.built.sym === SET);
  if (legs.length < 3) return null;
  const pads = Math.hypot(legs[0]!.y, legs[0]!.z) + legs[0]!.part.shape.radius_m;
  const foot = Math.min(...legs.map((q) => q.x0));
  const nose = Math.max(...placed.map((q) => q.x0 + q.part.shape.length_m));
  return { count: legs.length, across_m: 2 * pads, tips_deg: Math.atan2(pads * Math.cos(rad(180 / legs.length)), (nose - foot) / 2) / rad(1) };
}
