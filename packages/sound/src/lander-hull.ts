// A lander as a structure under load (AS3): what the kernel's descent says it weighs and how wide it is. What it bears
// is the kernel's (`sse.flight.hull_load`). The rest is a stand-in until a craft comes from the Shipyard with its own parts (fudge register, AS3-hull).
import type { HullSpec } from "./hull.ts";

type Lander = { name: string; mass_kg: number; [k: string]: unknown };
const figure = (l: Lander, k: string): number | null => (typeof l[k] === "number" && (l[k] as number) > 0 ? (l[k] as number) : null);

/** A thin riveted aluminium shell: how thick, m, how fast a push runs along it, m/s, how long it rings against steel. */
const SKIN = { thick_m: 0.006, metal_m_s: 5100, metal_ring: 0.7 };
/** A part of a light craft weighs about this, kg. */
const PART_KG = 8;

export function landerHull(l: Lander): HullSpec {
  const area = figure(l, "area_m2") ?? 10;
  return { key: l.name, radius_m: Math.sqrt(area / Math.PI), ...SKIN, parts: Math.min(1500, Math.max(60, Math.round(l.mass_kg / PART_KG))) };
}
