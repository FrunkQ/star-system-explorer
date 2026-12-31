// The designs that come with the app (base-parts `designs`: a landing pad, a ground base, an air plant), read once
// from the parts pack the page serves beside itself, as the Shipyard reads its palette. A campaign's or a pack's own
// design of the same id is used before these.
import type { BaseVehicle } from "./base-sums.ts";
import type { PartsPalette } from "./parts.ts";
import type { ShipDesign } from "./ship-design.ts";

export const PARTS_PACK = "packs/base-parts.json";

/** Several designs put down in one press: the first stands on the spot, the rest so many metres east and north of it. One
 * with a height goes into orbit that far above the world instead; where all of them have one, nothing stands on the
 * ground, `east_m` is metres ahead along the orbit, and each keeps its own name (by-hand.ts `orbitSet`). One `near` a river takes the whole set to the nearest
 * river's bank, and one `near` the far bank stands across the water from it; one `near` hills stands on the roughest ground round its spot (renderer settle-set.ts). A group with a `dam` builds
 * one across the river's valley: a thing `near` the dam stands at the wall's end on the set's own side, one `near` the
 * dam's far end at the other, and one `near` below the dam on the bank downstream; each on ground levelled for it, as
 * wide as its `level_m` (a radius), and each turned so that its north is up the valley. One `near` the flood plain goes
 * down the river as far as it is from the thing at the wall's end, onto ground levelled at the edge of what a storm over
 * the wall floods (`flood_deep_m` deep, less than nothing for clear of it) and turned with its north to the river; what
 * is near nothing goes with the closest of those. One `near` hills is that far up the valley and to its side. `wrecked` is what
 * brought it down, where it lies there a wreck, `faces_deg` which way it is turned from the set's own north, and `buried` how much of it is in the ground.
 * `gm_only`: players know nothing of it until the game master shows it. */
export interface DesignGroup {
  id: string;
  name: string;
  about?: string;
  /** What it wants round it, for "Find a place" on the Land card to look for (renderer find-ground.ts): woods always. */
  setting?: ("river" | "hills" | "storm" | "dam")[];
  /** A wall across the river's valley, this high over the river, and what it is called. */
  dam?: {
    name: string;
    height_m: number;
    /** How far under the wall's top the lake stands, m. */
    freeboard_m?: number;
    /** The lake made wider: a basin dug this far back from the wall, half this wide, and this deep. */
    basin?: { long_m: number; half_m: number; deep_m: number };
  };
  things: { design: string; name: string; east_m: number; north_m: number; height_km?: number; near?: "river" | "far bank" | "hills" | "dam" | "dam's far end" | "below the dam" | "flood plain"; level_m?: number; flood_deep_m?: number; wrecked?: string; faces_deg?: number; buried?: number; gm_only?: true; /** Crags raised round it to hide it (settle-peaks.ts): how high their tops stand, and how far off beside it, m. */ peaks?: { high_m: number; off_m: number } }[];
}

export interface PartsFile {
  palette: PartsPalette;
  designs: ShipDesign[];
  /** Designs put down together, each some way from the spot chosen or in orbit above it. */
  groups: DesignGroup[];
  /** Those of its designs a base keeps to work with (GV5). */
  vehicles: BaseVehicle[];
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

/** The parts pack's palette and designs; null where the page cannot read it (no page, or offline before it was kept). */
export function readPartsFile(): Promise<PartsFile | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  return (reading ??= fetch(new URL(PARTS_PACK, document.baseURI))
    .then((r) => r.json())
    .then((q: { provides: { other: { palette: PartsPalette; designs?: ShipDesign[]; groups?: DesignGroup[]; base_vehicles?: BaseVehicle[]; examples?: unknown[]; sources?: Record<string, string> } } }) => ({ palette: q.provides.other.palette, designs: q.provides.other.designs ?? [], groups: q.provides.other.groups ?? [], vehicles: q.provides.other.base_vehicles ?? [], examples: q.provides.other.examples ?? [], sources: q.provides.other.sources ?? {} }))
    .catch(() => ((reading = null), null)));
}
