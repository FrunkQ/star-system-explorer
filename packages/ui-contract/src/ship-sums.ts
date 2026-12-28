// SS1: a ship's figures, worked out once by the kernel's `ship_sums` (crates/sse-kernel/src/ship_sums.rs) from the
// editable ship blocks in packs/base-physics/formulas/ship.json. Every screen that shows what a ship needs, carries or
// can do reads this answer: the designer, the builder and its shopping list, the broker, the plans and the cards. This
// file holds only the answer's shape and its words; there is no maths here (the old screen copies are gone).
import type { KindMass, PartFigure } from "./parts.ts";
import { sayNumber } from "./figures.ts";
import { VIEW_BAND_WORDS, type BandLimits, type ViewBand } from "./view-controls.ts";

/** The drive's figures at full tanks, as the record quotes `accel_g`. */
export interface ShipDrive {
  thrust_n: number;
  mass_flow_kg_s: number;
  jet_power_w: number;
  delta_v_m_s: number;
  burn_s: number;
  /** Kinetic energy each atomic mass unit of exhaust leaves with, eV. */
  ev_per_u: number;
  /** The photon carrying that energy, m: the shortest light the jet can make one atomic mass unit at a time. */
  photon_m: number;
}

/** One tank's load: its mass, and its room at the sheet's density (null when the sheet cannot size the fuel). */
export interface ShipTankNeed {
  name: string;
  fuel: string;
  t: number;
  volume_m3: number | null;
  src?: string;
}

/** What each system must hold and shed, before any style arranges it. */
export interface ShipNeeds {
  drive: ShipDrive;
  tanks: ShipTankNeed[];
  crew: number;
  crew_m3: number;
  cargo_m3: number;
  waste_w: number;
  radiator_k: number;
  /** One face's area of all radiator panels together. */
  radiator_m2: number;
  heat_why?: string;
  /** The crew shield's mass over the shell asked with (0 with no shield or no shell). */
  shield_t: number;
  notes: string[];
}

/** Where a part's mass came from. */
export type MassFrom =
  | { how: "own"; kg: number; figure: PartFigure }
  | { how: "inside"; within: string }
  | { how: "wall"; kg: number; pressure_pa: number; material: string; stress_pa: number; block: string; counted: boolean }
  | { how: "kind"; kg: number; row: KindMass; counted: boolean }
  | { how: "truss"; kg: number; kg_m3: number; share: number; alloy: string; alloy_why: string; fill_why: string; counted: boolean }
  | { how: "none" };

/** A thing the sum could not count. */
export type Gap =
  | { why: "not_on_palette"; key: string; part: string }
  | { why: "no_carrier"; key: string; on: string }
  | { why: "unsized_fuel"; part: string; fuel: string }
  | { why: "stated_drive"; part: string; src: string }
  | { why: "no_thrust"; part: string }
  | { why: "carried_structure"; t: number }
  | { why: "no_mass"; parts: string[] }
  | { why: "advances"; advances: string[] }
  | { why: "no_store"; part: string; needs: string }
  | { why: "keep_power"; need_w: number; made_w: number };

/** A part that draws on a store as it runs, and how long what is held lasts at full (YD18). */
export interface ShipRunning {
  key: string;
  part: string;
  mix: string;
  kg_s: number;
  when: "always" | "ftl" | "on_call" | "thrust";
  held_kg: number;
  endurance_s?: number;
  draw_w?: number;
  heat_w?: number;
}

/** A build's sums: a ledger, never a judgement. */
export interface ShipTotals {
  /** Tonnes of everything but propellant and cargo. */
  dry_t: number;
  propellant_t: number;
  /** Room in tanks by what they hold, m3. */
  tank_m3: Record<string, number>;
  habitat_m3: number;
  cargo_m3: number;
  radiator_m2: number;
  solar_m2: number;
  electric_w: number;
  thrust_n: number;
  /** The engines' exhaust speed together, blended by mass flow (block sse.ship.blended_exhaust), km/s. */
  exhaust_km_s: number;
  /** Outer area of the crew rooms, m2: what shielding covers. */
  crew_area_m2: number;
  shield_t: number;
  /** Parts with no mass yet: the build's masses, and so its delta-v and push, are not known. */
  unmassed: string[];
  mass_from: Record<string, MassFrom>;
  gaps: Gap[];
  truss_kg_m3?: number;
  /** What the stores hold, kg by sheet row or mix id (YD18). */
  held_kg?: Record<string, number>;
  /** Power the stores need all the time to keep their load, W. */
  keep_w?: number;
  running?: ShipRunning[];
}

/** Propellant for a job's legs (block sse.ship.mass_ratio, worked backwards from the end). A null load is a leg no
 * rocket with this exhaust can fly. */
export interface ShipLegs {
  tank_t: number | null;
  per_leg_t: (number | null)[];
  reserve: number;
  dry_t: number;
  start_t: number | null;
  /** Tank room for that load at the build's first fuel as stored; null when the sheet cannot size it. */
  tank_m3: number | null;
  fuel: string | null;
  /** One engine's thrust over the start weight, when an engine's thrust was asked with. */
  twr_each: number | null;
  block: string;
}

/** A ship record as the kernel reads it (sse-nav `Ship`). */
export interface ShipSumsRecord {
  name: string;
  accel_g: number;
  sustained: boolean;
  exhaust_km_s: number;
  wet_t: number;
  dry_t: number;
  fuels?: string[];
  crew?: number;
  cargo_t?: number;
  shield_g_cm2?: number;
  [k: string]: unknown;
}

/** One engine's jet as light (TV12; blocks `sse.jet.*`): what glows on it and behind it in a vacuum. */
export interface DriveJet {
  /** The part it is. */
  key: string;
  /** Its bell's own temperature where the wall sheds its heat by glowing, K; absent: cooled, and dark. */
  wall_k?: number;
  /** The gas in the throat: its temperature, and its light as a share of a black body's. */
  throat?: { k: number; share: number };
  /** Grains it throws out: how much of the light across the exit they stop, how hot they leave, how far they go before
   * their glow is a third, and the share of light they throw back. */
  grains?: { tau: number; k: number; fade_m: number; albedo: number };
  /** Light its gas gives in its own lines, W, and where they are, nm, with each one's share. */
  lines?: { w: number; at: [nm: number, share: number][] };
  /** A drive that throws light: its power, W, its wavelength, µm, its beam's half-angle, degrees, and the share its mirror scatters. */
  beam?: { w: number; um: number; half_deg: number; stray: number };
}

/** A part that keeps its own heat or cold (TV12a): a tank as cold as what it holds, a cabin, a radiator at work. */
export interface PartSkin {
  /** The part it is. */
  key: string;
  /** What it is kept at inside, K, and the heat its wall lets through, W/m² for each kelvin. */
  within_k?: number;
  u_w_m2_k?: number;
  /** What the heat it sheds alone would keep it at, K: always, and what the drive's adds while it burns. */
  sheds_k?: number;
  burning_k?: number;
}

export interface ShipSums {
  record: ShipSumsRecord;
  needs: ShipNeeds;
  /** Each figure's block id, for the "how" beside it. */
  blocks: Record<string, string>;
  totals?: ShipTotals;
  legs?: ShipLegs;
  /** Asked by `design`: the design it was made from. */
  design?: import("./ship-design.ts").ShipDesignAbout;
  /** Each of the design's states, summed as it stands (YD19). */
  states?: ShipStateSums[];
  /** What each engine throws out at full thrust and the light it gives (TV12), by the build's part keys. */
  jets?: DriveJet[];
  /** The parts of a build that keep their own heat or cold. */
  skins?: PartSkin[];
  /** The state the sums were asked in. */
  state?: string;
  /** SN1: each sensor aboard, with what its instruments catch (absent: no sensors). */
  sensors?: ShipSensor[];
  /** SN1: every lens the ship's sensors give, in the band switch's order (absent: no sensors, so no claim). */
  bands?: ViewBand[];
}

/** One spin of a state, summed. */
export interface ShipSpinSums {
  /** Null where it is set by gravity and nothing says how far out its floor is. */
  rpm: number | null;
  axis?: [number, number, number] | null;
  /** The floor's distance from the axis and the gravity felt there, in standard gravities. */
  decks: { part: string; name: string; radius_m: number; felt_g: number; how: string }[];
  why: string;
  comfort_rpm: number | null;
  comfortable: boolean | null;
}
/** One state of a design, summed (YD19): the build as it stands, its push, and for a spin the felt gravity at each
 * crew room (blocks sse.ship.spin_gravity and sse.ship.spin_lever). */
export interface ShipStateSums {
  id: string;
  name: string;
  parts: number | null;
  released: string[];
  let_out: { mount: string; m: number }[];
  poses: Record<string, string>;
  wet_t: number;
  dry_t: number;
  accel_g: number;
  exhaust_km_s: number;
  thrust_n?: number;
  spin?: ShipSpinSums & {
    /** Two sides on one cable: how far the near side (the part it is clipped to) and the far side are from the centre
     * of mass they turn about, m. */
    about?: { mount: string; near_m: number; far_m: number } | null;
    blocks: string[];
  };
  /** The sections that turn by themselves, those with nothing left aboard passed over. `rpm` is against the ship they are on. */
  sections?: (ShipSpinSums & { parts: string[]; turns_with_it: number; wet_t: number })[];
  /** How much of the sections' turning is left over between them: 0 where they cancel, 1 where all turn one way; null where it is not known. */
  turning_left?: number | null;
  /** Changes out of it; a one-way change releases a mount for good. */
  to: { state: string; s: number; one_way: boolean }[];
}

/** One instrument of a sensor: its span of light (or field) and the view bands it catches (sse-sense `bands_seen`). */
export interface ShipInstrument {
  name: string;
  method: string;
  from_m: number;
  to_m: number;
  bands: ViewBand[];
}

/** A sensor aboard (SN1): a part of kind `sensor`, or a pack's combined suite with its range band (Traveller). */
export interface ShipSensor {
  kind: string;
  label?: string;
  count: number;
  instruments?: ShipInstrument[];
  range_band?: string;
  range_m?: number;
  source?: string;
  /** Why it gives nothing: a kind no loaded pack describes. */
  why?: string;
}

/** The band limits a seat aboard this ship has (view-controls `BandLimits.seat`): its sensors' lenses. A ship the sums
 * name no sensors for claims nothing, so the switch is left unlimited. */
export function sensorLimits(sums: Pick<ShipSums, "bands"> | null | undefined): BandLimits {
  return sums?.bands ? { seat: sums.bands } : {};
}

/** What a ship's sensors see, in words (the builder's footer): "Visible, Infrared, Mag", or "" for none. */
export function sensorWords(sums: Pick<ShipSums, "bands"> | null | undefined): string {
  return (sums?.bands ?? []).map((b) => VIEW_BAND_WORDS[b]).join(", ");
}

export interface ShipSumsAsk {
  /** A ship record or a catalogue id; or give `build`. */
  ship?: unknown;
  /** A build recipe (`sse.build/1`), summed from the loaded parts palette. */
  build?: unknown;
  /** The build's "Parts from" year (trusses weigh by the strongest alloy flown by then). */
  year?: number;
  /** The crew rooms' outer shell for the shield, m2 (a build's own habitats when not given). */
  shell_m2?: number;
  waste_per_jet?: number;
  legs?: { dv_m_s: number; cargo_t?: number }[];
  refuel?: boolean;
  reserve?: number;
  engine_n?: number;
  /** SD1: a design the campaign keeps, by id (in place of `ship` or `build`), as in force at `at_s`. */
  design?: string;
  at_s?: number;
  /** What the craft has aboard now. */
  aboard?: import("./ship-design.ts").ShipAboard;
  /** YD19: named states given beside a `build` that is not kept yet (a kept design brings its own). */
  states?: import("./ship-design.ts").ShipState[];
  /** YD19: the state it is in: the sums are of the build as it stands there, what it let go gone. */
  state?: string;
}

const massWords = (kg: number): string => (kg >= 1e3 ? `${Math.round(kg / 100) / 10} t` : `${Math.round(kg)} kg`);
const CARRIED = "; inside the structure carried over from the catalogue record, so not counted again";
const unchecked = (check: string | undefined) => (check === "unverified" ? ", not yet checked against the source" : "");

/** A part's mass in words, as the builder says why a part weighs what it does. `nameOf` names a placed part by key;
 * `year` is the build's "Parts from" year. Empty for a part with no mass. */
export function massFromWords(m: MassFrom | undefined, nameOf: (key: string) => string, year: number): string {
  if (!m) return "";
  const kept = (counted: boolean) => (counted ? "" : CARRIED);
  switch (m.how) {
    case "own": {
      const f = m.figure;
      return `${massWords(m.kg)}, ${f.unit === "kg" ? "" : "dry "}mass from ${f.src}${f.why ? ` (${f.why})` : ""}${unchecked(f.check)}`;
    }
    case "inside":
      return `inside ${nameOf(m.within)}'s dry mass, which counts it, so not counted again`;
    case "wall":
      return `${massWords(m.kg)}, wall from the thin-wall pressure block (m = φ p V ρ / σ): ${Math.round(m.pressure_pa / 1e3)} kPa in ${m.material} at ${Math.round(m.stress_pa / 1e6)} MPa allowed, weighed as a long cylinder${kept(m.counted)}`;
    case "kind":
      return `${massWords(m.kg)}, by its kind: ${m.row.why} (${Math.round(m.row.v * 10) / 10} ${m.row.unit} from ${m.row.src}${unchecked(m.row.check)})${kept(m.counted)}`;
    case "truss":
      return `${massWords(m.kg)}, a lattice of triangles: ${Math.round(m.share * 1000) / 10}% of its cylinder in ${m.alloy} (the strongest structural alloy flown by ${year}: ${m.alloy_why}), ${Math.round(m.kg_m3 * 10) / 10} kg/m3; the share is estimated (${m.fill_why})${kept(m.counted)}`;
    case "none":
      return "";
  }
}

/** What the sum could not count, in words. */
export function gapWords(g: Gap): string {
  switch (g.why) {
    case "not_on_palette":
      return `${g.part} is not on the parts palette (a pack not loaded), so it is left out.`;
    case "no_carrier":
      return `${g.key} is clipped to ${g.on}, which is not built before it, so it is left out.`;
    case "unsized_fuel":
      return `${g.part} holds ${g.fuel}, which the data sheet cannot size, so its load is not counted.`;
    case "stated_drive":
      return `${g.part}: its push and exhaust speed are the ${g.src}'s, until the drive's own figures are read.`;
    case "no_thrust":
      return `${g.part} gives no thrust in its record, so it adds none.`;
    case "carried_structure":
      return `${g.t >= 10 ? Math.round(g.t) : Math.round(g.t * 10) / 10} t of structure is carried over from the catalogue record it was opened from, until the parts' own masses are read.`;
    case "no_mass":
      return `No mass given for ${g.parts.join(", ")}: counted as nothing until their masses are read (a tank's wall comes from the thin-wall block once its material and pressure are known).`;
    case "advances":
      return `${g.advances.join(", ")}: the drive's figures are the tech advance's at the setting's level, which this sum does not read yet.`;
    case "no_store":
      return `${g.part} needs ${g.needs}: no store in the build holds it.`;
    case "keep_power":
      return `The stores need ${sayNumber(g.need_w, 3)} W all the time to keep their load, and the build makes ${sayNumber(g.made_w, 3)} W.`;
  }
}

/** The shield's mass in words, from a build's totals. */
export function shieldWords(t: ShipTotals, g_cm2: number): string {
  if (!(g_cm2 > 0)) return "";
  return t.crew_area_m2 > 0
    ? `${massWords(t.shield_t * 1e3)} of shielding: ${sayNumber(g_cm2, 3, { upTo: 1 })} g/cm2 (aluminium-equivalent) over the crew rooms' ${sayNumber(t.crew_area_m2, 3, { decimals: 0 })} m2 of outer shell`
    : "No crew rooms to shield yet.";
}
