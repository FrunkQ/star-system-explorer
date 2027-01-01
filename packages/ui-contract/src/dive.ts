// A dive into a world's air and back (DV1, kernel `plan_dive`): from orbit down to a level, or to a station afloat
// there, held up on its engines or docked, and up again. The kernel flies it on the craft's own parts and the world's
// own air; this is the answer's shape, how it reads, and the legs `commit_flight` takes. Nothing here works a figure out.
import type { AloftAir } from "./base-sums.ts";
import type { DescentHazard } from "./landing.ts";
import type { Json } from "./json.ts";
import { FUEL_FIELDS, KG_PER_T, tonnesWords } from "./manifest.ts";
import { sayNumber } from "./figures.ts";
import { spanWords } from "./span.ts";

/** What `plan_dive` is asked. */
export interface DiveAsk {
  world: string;
  lat?: number;
  lon?: number;
  /** How deep; left out with a `station`, or for a ship that is in the air already. */
  bar?: number;
  station?: string;
  ship?: string;
  craft: { design: string } | { build: unknown; year?: number };
  aboard_t?: number;
  docked?: boolean;
  takes_t?: number;
  stays_s?: number;
  parking_radii?: number;
  at_s?: number;
  /** Where its hull really gives way: the game master's alone; the kernel refuses it to any other seat. */
  true_limit?: boolean;
}

/** One way of it. */
export interface DiveWay {
  spent_kg: number;
  /** The whole way, and the part of it in the air. */
  s: number;
  air_s: number;
  peak_g: number;
  downrange_km: number;
  path: [number, number, number][];
}

export interface DiveLeg {
  from_s: number;
  to_s: number;
  mark: string;
  state: Record<string, Json>;
}

export interface DivePlan {
  /** Down, and back to its orbit. */
  can: boolean;
  /** Gets down and stays, whether or not it can leave. */
  gets_down: boolean;
  words: string;
  hazards: DescentHazard[];
  pressed: { outside_pa: number; rated_pa: number | null; breaks_pa: number | null; /** The worst joint over its makers' rating. */ strain: number | null; outside_k: number; heat: number };
  down: DiveWay | null;
  /** Burned each second to stand still there on its engines; zero docked. */
  hold_kg_s: number;
  at_level_kg: number;
  leaves_with_kg: number;
  /** Of that, taken on there. */
  took_kg: number;
  /** What the station has that it burns; absent with no station, or where nothing says what it burns. */
  refuel?: { answer: string; words: string; most_kg: number };
  up: DiveWay | null;
  back_with_kg: number;
  gain_kg: number;
  full_kg: number;
  level: AloftAir;
  /** Ready for `commit_flight` once it says what is left in the tanks. */
  leg_down?: DiveLeg;
  leg_up?: DiveLeg;
}

/** Pa to bar, as a figure to say. */
const BAR_PA = 1e5;
const bar = (pa: number) => `${sayNumber(pa / BAR_PA, 2)} bar`;

/** The dangers worth a line, worst first. */
export function diveDangers(p: Pick<DivePlan, "hazards">): DescentHazard[] {
  const rank = (h: DescentHazard) => (h.level === "danger" ? 0 : 1);
  return p.hazards.filter((h) => h.level !== "ok").sort((a, b) => rank(a) - rank(b));
}

/** What the air does to the hull there: its makers' rating always, where it really gives way only for one who was told. */
export function hullWords(p: Pick<DivePlan, "pressed">): string {
  const { outside_pa, rated_pa, breaks_pa, strain } = p.pressed;
  if (rated_pa === null) return "";
  const how = strain !== null && strain > 1 ? "The hull creaks" : "The hull is sound";
  const most = breaks_pa === null ? "" : ` and gives way at about ${bar(breaks_pa)}`;
  return `${how}: ${bar(outside_pa)} outside, and it is made for ${bar(rated_pa)}${most}.`;
}

/** How long the way down takes and what it burns, and what standing there costs. */
export function downWords(p: Pick<DivePlan, "down" | "hold_kg_s">): string {
  if (!p.down) return "";
  const stands = p.hold_kg_s > 0 ? ` Standing there on its engines burns ${tonnesWords((p.hold_kg_s * 60) / KG_PER_T)} a minute.` : "";
  return `${spanWords(p.down.s)} down, ${tonnesWords(p.down.spent_kg / KG_PER_T)} burned.${stands}`;
}

/** What it fills up with at the station, and how long the climb waits for it. Empty where it goes to no station. */
export function pumpWords(p: Pick<DivePlan, "refuel" | "took_kg">): string {
  if (!p.refuel) return "";
  const some = p.refuel.answer === "yes" || p.refuel.answer === "some";
  if (!some) return `It can't refuel there: the station ${p.refuel.words}.`;
  return p.took_kg > 0 ? `It takes on ${tonnesWords(p.took_kg / KG_PER_T)} there, ${p.refuel.words}.` : `There is fuel for it there, ${p.refuel.words}.`;
}

/** The way down, or back up, as `commit_flight` takes it, with what it leaves in the tanks. Null when it cannot be flown. */
export function diveLeg(p: DivePlan, way: "down" | "up"): Json | null {
  const leg = way === "down" ? p.leg_down : p.leg_up;
  if (!leg) return null;
  return { ...leg, tanks: { [FUEL_FIELDS.propellant]: way === "down" ? p.at_level_kg : p.back_with_kg } } as unknown as Json;
}
