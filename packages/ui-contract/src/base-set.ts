// A base kept as a design (BM1; Alex 26 Dec 2026: "user needs a sketchpad to put stuff together and reuse"). The design's
// build is the base itself, so everything that reads designs draws and places it as it is; what stands round it (pads,
// lights, its power) is its `compound`, and putting the design on a world puts down all of it.
import { SHIP_DESIGN_FORMAT, type ShipDesign } from "./ship-design.ts";
import type { PowerKind } from "./base-sums.ts";

/** One thing that stands by a base, metres from its first room. */
export interface SetThing {
  id: string;
  /** The design it is one of, which says what power it draws. */
  design?: string;
  name: string;
  build: unknown;
  east_m: number;
  north_m: number;
}

export interface KeptSet {
  set: SetThing[];
  /** Who it was laid out for and what it was asked to run on, for opening it again. */
  people?: number;
  power?: PowerKind[];
}

const isThing = (t: unknown): t is SetThing => {
  const x = t as SetThing | null;
  return !!x && typeof x === "object" && typeof x.id === "string" && typeof x.name === "string" && !!x.build && Number.isFinite(x.east_m) && Number.isFinite(x.north_m);
};

/** What a kept base brings with it, or null for a design that stands alone. */
export function keptSet(d: Pick<ShipDesign, "compound">): KeptSet | null {
  const c = d.compound as Partial<KeptSet> | null | undefined;
  if (!c || typeof c !== "object" || !Array.isArray(c.set)) return null;
  return { ...c, set: c.set.filter(isThing) };
}

/** A base and all that stands by it, as one design. `was`: the design it was opened from, whose words stay. */
export function designOfSet(id: string, name: string, base: unknown, kept: KeptSet, was: Partial<ShipDesign> = {}): ShipDesign {
  return { ...was, format: SHIP_DESIGN_FORMAT, class: "site", id, name, made: { build: base }, compound: kept };
}
