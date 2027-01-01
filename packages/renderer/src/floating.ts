// What floats (WC1): a boat or a dock, on a sea, a lake or a river of any liquid. A build floats where one of its parts says
// how much of the surface it covers (`waterplane_m2`). How deep it sits is its mass over that and what the liquid weighs.
// Pure numbers.
import type { PlacedPart } from "./ship-build.ts";

/** The liquid over a point: where its top stands and how deep it is, m. */
export interface Liquid {
  level_m: number;
  depth_m: number;
}
/** What a hull is, from its parts' figures. */
export interface Hull {
  mass_kg: number;
  /** How much of the surface it covers, m². */
  waterplane_m2: number;
  /** From its bottom to its deck, m. */
  deep_m: number;
  /** Its bottom below the line its shape is drawn from, m. */
  keel_m: number;
}
const figure = (q: PlacedPart, k: string) => q.part.figures?.[k]?.v ?? 0;
/** The hull a build floats on; null for one that has none. */
export function floatHullOf(placed: readonly PlacedPart[]): Hull | null {
  const hulls = placed.filter((q) => figure(q, "waterplane_m2") > 0);
  if (!hulls.length) return null;
  const sum = (k: string) => placed.reduce((t, q) => t + figure(q, k), 0);
  return { mass_kg: 1000 * sum("mass_t"), waterplane_m2: sum("waterplane_m2"), deep_m: Math.min(...hulls.map((q) => figure(q, "hull_deep_m"))), keel_m: Math.max(...hulls.map((q) => figure(q, "hull_keel_m"))) };
}
/** How deep a hull sits, m: it pushes aside its own weight (Archimedes), and gravity is on both sides of it. */
export const draughtOf = (h: Hull, density: number): number => h.mass_kg / (density * h.waterplane_m2);
/** The most of a hull's depth that may be under before nobody would go out in it (fudge register, WC1-docks). */
const SWIMS = 0.7;
export const floats = (h: Hull, density: number): boolean => draughtOf(h, density) <= SWIMS * h.deep_m;

/** Where a floating thing's own frame comes to: its line at the top of the liquid less how deep it sits, or resting on the floor where that is higher. Where nobody can say what the liquid weighs, at the line it is drawn to. */
export const lineOf = (h: Hull, density: number | undefined, l: Liquid): number => l.level_m - Math.min(density ? draughtOf(h, density) : h.keel_m, l.depth_m) + h.keel_m;
