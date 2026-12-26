// BM1: what a base on the ground needs of its people and its spot, from the kernel's `base_sums`
// (crates/sse-nav/src/base.rs), every figure from its editable block in packs/base-physics/formulas/base.json. The base
// maker (renderer base-maker.ts) arranges rooms to these and says the words; it works out none of them.

/** The people and the spot. What is not known is left out, and so are the figures that need it. */
export interface BaseSumsAsk {
  population: number;
  /** The world it stands on: what is not given of the spot is read from it. */
  world?: string;
  people?: string;
  pressure_pa?: number;
  temperature_k?: number;
  dose_sv_s?: number;
  insolation_w_m2?: number;
  latitude_deg?: number;
  solar_day_s?: number;
  gust_m_s?: number;
  air_molar_mass_kg_mol?: number;
  /** The outer walls a layout drew, m2: the second ask, for the heat they lose. */
  shell_m2?: number;
  /** How many of each thing that draws power there are (base-ships `base_design.loads`): a lab, a pad, an air plant. */
  loads?: Record<string, number>;
  /** What it is to run on; nothing: what suits the place. */
  power?: PowerKind[];
  /** How many ships it can fill from its own tanks. */
  ships_fuelled?: number;
}

/** One thing a base keeps in store (kernel `Stored`): where it can be had there, and how it is shared out so that losing
 * any one store leaves enough. */
export interface BaseStored {
  id: string;
  from: "outside" | "made" | "kept";
  /** Absent for fuel, which is kept by the ship. */
  days?: number;
  mass_kg: number;
  count: number;
  each_kg: number;
  each_m3: number;
  /** In its store rooms, not in tanks. */
  indoors: boolean;
}

export type PowerKind = "solar" | "fission" | "fusion";

export interface BaseSums {
  population: number;
  people: string;
  volume_m3: number;
  inside_pa: number;
  outside_pa?: number;
  /** Its own air pushes the walls out, the world's presses them in, or neither. */
  push?: "out" | "in" | "even";
  wall_m?: number;
  round: boolean;
  cover_m?: number;
  dug_in: boolean;
  open_dose_sv_s?: number;
  allowed_dose_sv_s: number;
  heat_w?: number;
  power_w: number;
  /** The part of it the rooms and what stands by them draw. */
  loads_w: number;
  /** Starlight above the air, and its mean over a day at the spot. */
  insolation_w_m2?: number;
  sunlight_w_m2?: number;
  night_s?: number;
  /** "both": panels by day, a reactor for the rest and the night. */
  source: "solar" | "reactor" | "both";
  reactor?: "fission" | "fusion";
  source_why: "asked" | "sun" | "dark" | "faint" | "long_night" | "unknown";
  panels_m2?: number;
  store_j?: number;
  reactor_heat_w?: number;
  standoff_m?: number;
  radiator_m2: number;
  wind_pa?: number;
  braced: boolean;
  /** What it keeps; nothing while the air outside is not known. */
  stores: BaseStored[];
  /** Each figure's block id. */
  blocks: Record<string, string>;
}

/** A kind of room the maker can place (base-ships `base_design.rooms`). */
export interface BaseRoomRule {
  id: string;
  name: string;
  /** The palette part that is it. */
  part: string;
  /** One for every so many people, once there are `from` of them. */
  people_each: number;
  from?: number;
  /** At least this many where nobody can walk outside unaided: a second way out. */
  least_sealed?: number;
  near?: string[];
  far?: string[];
  /** The second of them goes on the far side from the first, so one hit does not take both. */
  spread?: boolean;
}

/** What a base is for (base-ships `base_design.purposes`). */
export interface BasePurpose {
  id: string;
  name: string;
  about: string;
  /** Rooms it wants more of: one for every so many people. */
  rooms?: Record<string, number>;
  pads?: number;
  /** Ships it keeps fuel for, for each pad. */
  ships_fuelled?: number;
  /** Things that stand by it: a design's id, or "watch" for a lit ring round it. */
  kit?: string[];
  /** Words a look's `suits` may answer to. */
  words?: string[];
  /** The kinds of place on a world it likes to be by, best first; "any" for no matter. */
  sites?: string[];
}

export interface BaseDesignRules {
  people: { id: string; name: string; m3_per_person: number }[];
  rooms: BaseRoomRule[];
  purposes: BasePurpose[];
}
