// SD1, YD0: one design record (`sse.design/1`, ships, stations and land structures alike, kernel crates/sse-nav/src/design.rs): what a ship is, apart from
// what is aboard it now. The campaign keeps its designs through the one logged door (`keep_design`, read `designs`),
// placed on a craft or not; a craft points at one by `construct.design` `{ design: <id> }` and keeps its own crew,
// cargo and propellant, which `ship_sums` takes as `aboard`. A design says only what its parts do: nothing rides beside
// them as notes (Alex 7 Dec, on V3 ships).
import { FUEL_FIELDS } from "./manifest.ts";

export const SHIP_DESIGN_FORMAT = "sse.design/1";

export interface ShipDesign {
  format: typeof SHIP_DESIGN_FORMAT;
  id: string;
  name?: string;
  /** A label ("ship", "station", "probe"); never a rule. */
  class?: string;
  /** A sentence or two about it. */
  about?: string;
  /** Exactly one: a build recipe (`sse.build/1`), a stated ship record (no parts yet; `marks` says of each figure
   *  whether it is "authored" or "imported"), or a pack ship's id. */
  made: { build: unknown } | { stated: unknown } | { of: string };
  /** The year its parts are read at; sums are never stored in a design. */
  year?: number;
  ladder?: string;
  level?: number;
  /** The packs its parts come from, pinned (a kept build fills this). */
  parts_from?: { id: string; version: string; fingerprint?: string }[];
  fit_out?: { crew?: number; fittings?: Record<string, number>; shield_g_cm2?: number };
  /** A ship of ships or a station of modules. */
  compound?: unknown;
  /** Presentation only. */
  paint?: unknown;
  /** The designer's drawing recipe: presentation only. */
  look?: unknown;
  /** A model asset: presentation only. */
  model?: string;
  /** Its named states (YD19): mounts joined, released or let out, poses, spin, and the changes between them. */
  states?: ShipState[];
}

/** One named state of a ship (YD19, Shipyard design section 21). Mirrors sse-nav `states::State`. */
export interface ShipState {
  id: string;
  name?: string;
  /** Mounts that differ from joined, by the clipped part's build key. Releasing takes what hangs off it too. */
  mounts?: Record<string, "joined" | "released" | { let_out_m: number }>;
  /** Poses of moving parts, by build key: a pose name on the part's `motion`. */
  poses?: Record<string, string>;
  /** Turns a minute about `axis`; `radius_m` where the parts do not give the decks' distance. */
  spin?: { rpm: number; axis?: [number, number, number]; radius_m?: number };
  /** The states it can change to, and how long each change takes (seconds). */
  to?: { state: string; s: number }[];
}

/** What a craft has aboard now. */
export interface ShipAboard {
  crew?: number;
  cargo_t?: number;
  propellant_t?: number;
  fuel_shares?: Record<string, number>;
}

/** A design the campaign keeps, as `designs` lists it. */
export interface KeptDesign {
  address: string;
  id: string;
  name?: string;
  design: ShipDesign;
  since_s: number;
  until_s?: number;
  writer: string;
  reason?: string;
  source?: string;
  event: string;
}

/** The design a `ship_sums` answer was made from (`sums.design`). */
export interface ShipDesignAbout {
  id: string;
  name: string;
  class: string;
  look: unknown;
  model: string | null;
  made: "build" | "stated" | "of";
  year: number | null;
  /** Its state ids, when it has states. */
  states?: string[];
  parts_from: { id: string; version: string; fingerprint?: string }[];
}

/** The design a craft points at (`construct.design` `{ design: <id> }`), or null. */
export function designRefOf(v: unknown): string | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const d = (v as Record<string, unknown>).design;
  return typeof d === "string" && d ? d : null;
}

/** What a craft has aboard, from its kept values: crew (`construct.crew`) and propellant (`fuel.propellant`). */
export function aboardOf(facts: readonly { field: string; value?: unknown }[]): ShipAboard {
  const num = (field: string) => {
    const v = facts.find((f) => f.field === field)?.value;
    return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined;
  };
  const crew = num("construct.crew");
  const propellant_t = num(FUEL_FIELDS.propellant);
  return { ...(crew !== undefined ? { crew: Math.round(crew) } : {}), ...(propellant_t !== undefined ? { propellant_t } : {}) };
}

/** A design id from a name: lower case words joined by hyphens. */
export function designIdOf(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "ship";
}

/** The ship designs the campaign's packs bring (`provides.other.designs`), by id, a later pack's winning. */
export function packShipDesigns(packs: readonly { id: string }[]): { pack: string; design: ShipDesign }[] {
  const out = new Map<string, { pack: string; design: ShipDesign }>();
  for (const p of packs) {
    const all = (p as { provides?: { other?: { designs?: unknown } } }).provides?.other?.designs;
    for (const d of Array.isArray(all) ? (all as ShipDesign[]) : []) if (typeof d?.id === "string" && d.class === "ship") out.set(d.id, { pack: p.id, design: d });
  }
  return [...out.values()];
}
