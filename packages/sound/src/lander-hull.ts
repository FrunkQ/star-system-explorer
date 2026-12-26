// A lander as a structure under load (AS3): what the kernel's descent says it weighs and how wide it is, and what it is
// going through. The rest is a stand-in until a craft comes from the Shipyard with its own parts (fudge register, AS3-hull).
import type { HullSpec } from "./hull.ts";

type Lander = { name: string; mass_kg: number; [k: string]: unknown };
const figure = (l: Lander, k: string): number | null => (typeof l[k] === "number" && (l[k] as number) > 0 ? (l[k] as number) : null);

/** A thin riveted aluminium shell: how thick, m, how fast a push runs along it, m/s, how long it rings against steel. */
const SKIN = { thick_m: 0.006, metal_m_s: 5100, metal_ring: 0.7 };
/** A part of a light craft weighs about this, kg. */
const PART_KG = 8;
/** The push a crewed craft's structure is rated for, in Earth's gravities. */
const RATED_G = 8;

export function landerHull(l: Lander): HullSpec {
  const area = figure(l, "area_m2") ?? 10;
  return { key: l.name, radius_m: Math.sqrt(area / Math.PI), ...SKIN, parts: Math.min(1500, Math.max(60, Math.round(l.mass_kg / PART_KG))) };
}

/** The share of its rating the craft bears: the worse of the push on it and the heat on its skin. */
export function hullLoad(t: { decel_g: number; heat_w_cm2: number }, l: Lander): number {
  return Math.max(Math.abs(t.decel_g) / RATED_G, t.heat_w_cm2 / (figure(l, "heat_limit_w_cm2") ?? 200));
}
