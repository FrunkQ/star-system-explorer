// The designs that come with the app (base-parts `designs`: a landing pad, a ground base, an air plant), read once
// from the parts pack the page serves beside itself, as the Shipyard reads its palette. A campaign's or a pack's own
// design of the same id is used before these.
import type { PartsPalette } from "./parts.ts";
import type { ShipDesign } from "./ship-design.ts";

export const PARTS_PACK = "packs/base-parts.json";

/** Several designs put down in one press: the first stands on the spot, the rest so many metres east and north of it. One
 * with a height goes into orbit that far above the world instead. One `near` a river takes the whole set to the nearest
 * river's bank, and one `near` the far bank stands across the water from it; one `near` hills stands on the roughest ground round its spot (renderer settle-set.ts). `wrecked` is what
 * brought it down, where it lies there a wreck. */
export interface DesignGroup {
  id: string;
  name: string;
  about?: string;
  /** What it wants round it, for "Find a place" on the Land card to look for (renderer find-ground.ts): woods always. */
  setting?: ("river" | "hills" | "storm")[];
  things: { design: string; name: string; east_m: number; north_m: number; height_km?: number; near?: "river" | "far bank" | "hills"; wrecked?: string }[];
}

export interface PartsFile {
  palette: PartsPalette;
  designs: ShipDesign[];
  /** Designs put down together on the ground, each some way from the spot chosen. */
  groups: DesignGroup[];
  /** Builds the Shipyard opens as examples, and what each figure's source is. */
  examples: unknown[];
  sources: Record<string, string>;
}

let reading: Promise<PartsFile | null> | null = null;

const SHIPS_PACK = "packs/base-ships.json";
let ships: Promise<Record<string, unknown> | null> | null = null;
/** The ships pack's rules, styles and materials (`provides.other`), read once for every screen that dresses a craft. The kernel holds none of the
 * looks, so `session.settings` cannot answer for them. Null where the page cannot read it. */
export function readShipsFile(): Promise<Record<string, unknown> | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  return (ships ??= fetch(new URL(SHIPS_PACK, document.baseURI))
    .then((r) => r.json())
    .then((q: { provides: { other: Record<string, unknown> } }) => q.provides.other)
    .catch(() => ((ships = null), null)));
}

const TECH_PACK = "packs/base-tech.json";
let tech: Promise<Cable[]> | null = null;
/** What a line can be made of: the tech ladder's materials that say their strength for their weight. */
export interface Cable {
  id: string;
  name: string;
  /** Strength over density, J/kg. */
  strength_j_kg: number;
  /** False: not made in useful lengths yet. */
  built: boolean;
}
export function readCables(): Promise<Cable[]> {
  if (typeof document === "undefined") return Promise.resolve([]);
  return (tech ??= fetch(new URL(TECH_PACK, document.baseURI))
    .then((r) => r.json())
    .then((q: { provides: { other: { tech: { advances?: { id: string; name: string; mark?: string; sets?: Record<string, number> }[] } } } }) => (q.provides.other.tech.advances ?? []).flatMap((a) => (a.sets?.strength_for_weight ? [{ id: a.id, name: a.name, strength_j_kg: a.sets.strength_for_weight, built: a.mark === "built" }] : [])))
    .catch(() => ((tech = null), [])));
}

/** The parts pack's palette and designs; null where the page cannot read it (no page, or offline before it was kept). */
export function readPartsFile(): Promise<PartsFile | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  return (reading ??= fetch(new URL(PARTS_PACK, document.baseURI))
    .then((r) => r.json())
    .then((q: { provides: { other: { palette: PartsPalette; designs?: ShipDesign[]; groups?: DesignGroup[]; examples?: unknown[]; sources?: Record<string, string> } } }) => ({ palette: q.provides.other.palette, designs: q.provides.other.designs ?? [], groups: q.provides.other.groups ?? [], examples: q.provides.other.examples ?? [], sources: q.provides.other.sources ?? {} }))
    .catch(() => ((reading = null), null)));
}
