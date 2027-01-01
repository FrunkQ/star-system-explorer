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
  /** What its works are there for (base-ships `stores.wares`). */
  wares?: string[];
  /** It floats in the world's air at this pressure (BM4); 0 asks for the level as warm as its people keep it. */
  aloft_bar?: number;
  /** What its envelope is filled with (base-ships `float.fills`); nothing: the first that lifts enough. */
  fill?: string;
  /** Hung under it that no people ask for (a design already made), and the ships it is to hold up docked, t. */
  hangs_t?: number;
  docks_t?: number;
  /** What its dishes are for (base-ships `radio.links`). */
  links?: string[];
}

/** One job a base's dishes do (kernel `Link`): how many it takes and how wide, from how far off the other end is and how
 * much must get through. */
export interface BaseLink {
  id: string;
  /** Who or what is at the other end, in words that end a sentence. */
  says: string;
  listens: boolean;
  distance_m: number;
  /** Wanted, and carried over that distance: less where it would take more dishes than anyone would build. */
  bits_s: number;
  carries_bits_s: number;
  count: number;
  at_once: number;
  dish_m: number;
  /** How far off what is wanted still gets through. */
  reach_m: number;
}

/** The air at a level something floats at (kernel `AirLevel`, crates/sse-weather/src/aloft.rs). */
export interface AloftAir {
  p_bar: number;
  t_k: number;
  density_kg_m3: number;
  /** Above the ground, or above the 1 bar level where there is none. */
  z_m: number;
  /** Eastward, and how far round that carries it. */
  wind_m_s: number;
  drift_deg_day: number;
  /** The levels that can be asked for. */
  least_bar: number;
  most_bar: number;
}

/** What holds a floating base up (kernel `Lift`). */
export interface BaseLift {
  fill: string;
  name: string;
  asked: boolean;
  hung_kg: number;
  /** Of the weight of the air it pushes aside, the share it lifts beyond its filling: none or less, it sinks. */
  lift_share: number;
  /** Absent where it could not float so filled. */
  radius_m?: number;
  inside_k: number;
  heat_w: number;
  implausible?: string;
}

/** One thing a base keeps in store (kernel `Stored`): where it can be had there, and how it is shared out so that losing
 * any one store leaves enough. */
export interface BaseStored {
  id: string;
  from: "outside" | "made" | "kept" | "won";
  /** Absent for fuel, which is kept by the ship. */
  days?: number;
  mass_kg: number;
  count: number;
  each_kg: number;
  each_m3: number;
  /** In its store rooms, not in tanks. */
  indoors: boolean;
  /** How a works' ware is kept: under pressure, in tall tanks or in silos. */
  keep?: "pressure" | "tall" | "silo";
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
  /** Rock its mine has taken out, and the loose rock tipped beside it. */
  pit_m3?: number;
  spoil_m3?: number;
  /** Where it floats: the air there, and what holds it up. */
  aloft?: AloftAir;
  lift?: BaseLift;
  /** What its dishes do. */
  links?: BaseLink[];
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
  /** Works that stand by it, by the palette part each is: one for every so many people, at least one and at most so many,
   * and how far off the kind that burns or vents goes. */
  works?: { part: string; people_each: number; most: number; apart_m?: number }[];
  /** What the works win (base-ships `stores.wares`). */
  wares?: string[];
  /** What its dishes are for, where that is not the usual (`radio.usual`). */
  links?: string[];
  /** Its other aerials, where they are not the usual (`radio.aerials`). */
  aerials?: BaseAerial[];
  /** Things that stand by it: a design's id, or "watch" for a lit ring round it. */
  kit?: string[];
  /** Words a look's `suits` may answer to. */
  words?: string[];
  /** The kinds of place on a world it likes to be by, best first; "any" for no matter. */
  sites?: string[];
}

/** Masts, flat panels and domed dishes by a base: one for every so many people, at least `least` (one) and at most `most`. */
export interface BaseAerial {
  part: string;
  people_each: number;
  least?: number;
  most: number;
}

export interface BaseDesignRules {
  people: { id: string; name: string; m3_per_person: number }[];
  rooms: BaseRoomRule[];
  purposes: BasePurpose[];
  /** What a base has to talk and listen with, where its purpose does not say. */
  radio?: { usual: string[]; aerials: BaseAerial[] };
  /** What a floating base's envelope can be filled with. */
  float?: { fills: { id: string; name: string }[] };
  /** What its people can win, by id: what one of them wins in a day, and whether it is dug. */
  stores?: { wares?: { id: string; name: string; kg_day: number; dug?: { kg_each: number } }[] };
  /** The vehicles it keeps (GV5). */
  fleet?: BaseFleetRules;
}

/** Where a base parks a vehicle: by a door, in a garage or beside its gate, by a landing pad, by its fuel, its pit or its works, out on the ground, or on the liquid beside it (base-shore.ts). */
export type FleetPlace = "door" | "garage" | "gate" | "pad" | "fuel" | "pit" | "works" | "out" | "dock";
/** A job a base has vehicles for (base-ships `base_design.fleet`): one for every so many people once there are `from`, up to `most`. */
export interface FleetJob {
  id: string;
  name: string;
  people_each: number;
  from: number;
  most: number;
  by: FleetPlace;
  /** The places its work is, the likeliest first, where that is more than `by`: each vehicle takes one nobody else stands at. */
  at?: FleetPlace[];
  /** None at all where the base has nothing of that kind to park by. */
  only_there?: boolean;
  /** Only for these purposes. */
  for?: string[];
  /** So many times as many of them, by purpose. */
  more?: Record<string, number>;
}
export interface BaseFleetRules {
  /** The looks vehicles come in, and how readily a base in each style of rooms has them. */
  looks: { id: string; styles: Record<string, number> }[];
  jobs: FleetJob[];
  /** How many it has in all: one, and one more for every so many people, on land and afloat. */
  after_first?: { land: number; afloat: number };
}
/** A vehicle a pack offers to bases (`provides.other.base_vehicles`), by its design. */
export interface BaseVehicle {
  id: string;
  /** The jobs it can do, by id. */
  jobs: string[];
  /** The look it is built in, or "any" for one made for a kind of ground and not a style. */
  look: string;
  /** Words of a spot that call for it, and those without which it is no use there. */
  suits?: string[];
  needs?: string[];
  /** The ground it takes, length by width, m. */
  size_m: [number, number];
}
/** Every vehicle the packs offer to bases, a later pack's winning. */
export function baseVehicles(packs: readonly unknown[]): BaseVehicle[] {
  const out = new Map<string, BaseVehicle>();
  for (const p of packs) for (const v of (p as { provides?: { other?: { base_vehicles?: BaseVehicle[] } } }).provides?.other?.base_vehicles ?? []) if (typeof v?.id === "string" && Array.isArray(v.jobs) && Array.isArray(v.size_m)) out.set(v.id, v);
  return [...out.values()];
}
