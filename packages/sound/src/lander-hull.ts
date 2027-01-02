// A lander as a structure under load (AS3): what the kernel's descent says it weighs and how wide it is. What it bears
// is the kernel's (`sse.flight.hull_load`). The rest is a stand-in until a craft comes from the Shipyard with its own parts (fudge register, AS3-hull).
import type { HullSpec } from "./hull.ts";

type Lander = { name: string; mass_kg: number; [k: string]: unknown };
const figure = (l: Lander, k: string): number | null => (typeof l[k] === "number" && (l[k] as number) > 0 ? (l[k] as number) : null);

/** A thin riveted aluminium shell: how thick, m, how fast a push runs along it, m/s, how long it rings against steel. */
const SKIN = { thick_m: 0.006, metal_m_s: 5100, metal_ring: 0.7 };
/** A part of a light craft weighs about this, kg. */
const PART_KG = 8;

export const hullOf = (key: string, mass_kg: number, radius_m: number): HullSpec => ({ key, radius_m, ...SKIN, parts: Math.min(1500, Math.max(60, Math.round(mass_kg / PART_KG))) });
export function landerHull(l: Lander): HullSpec {
  return hullOf(l.name, l.mass_kg, Math.sqrt((figure(l, "area_m2") ?? 10) / Math.PI));
}
