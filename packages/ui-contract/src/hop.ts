// Hopping between two places on one world (HP1, kernel `plan_hop`): up, over and down on the craft's own engines. The
// kernel flies it and says how much to put in; this is the answer's shape, how it reads, and the leg `commit_flight`
// takes. Nothing here works a figure out.
import { say } from "./figures.ts";
import type { Json } from "./json.ts";
import type { RocketEngines } from "./launching.ts";
import { KG_PER_T, tonnesWords } from "./manifest.ts";
import type { DescentHazard, LandingSite } from "./landing.ts";
import { spanWords } from "./span.ts";
import { constant } from "./sheet.ts";

const DAY_S = constant("day");

/** How far a craft could go on what is aboard, keeping its reserve. */
export interface HopReach {
  distance_km: number;
  /** It could come down anywhere on the world. */
  anywhere: boolean;
  propellant_kg: number;
}

/** One moment of the hop. */
export interface HopSample {
  t_s: number;
  /** Above the world's reference radius. */
  height_m: number;
  downrange_km: number;
  speed_m_s: number;
  vertical_m_s: number;
  pitch_deg: number;
  mass_kg: number;
  engines: number;
  thrust: number;
  accel_g: number;
  phase: string;
}

export interface HopPlan {
  body: string;
  label: string;
  from: LandingSite;
  reserve: number;
  /** Asked with no place to go to. */
  reach?: HopReach;
  /** How far it could go and still get back, when asked with cargo to bring back. */
  reach_back?: HopReach;
  to?: LandingSite;
  distance_km?: number;
  heading_deg?: number;
  hazards?: DescentHazard[];
  verdict?: string;
  /** Null when its tanks are too small for the trip. */
  fill?: { put_in_kg: number; burns_kg: number; reserve: number } | null;
  hop?: { outcome: { result: string; duration_s: number; highest_m: number; propellant_used_kg: number; propellant_left_kg: number; why: string[] }; events: { t_s: number; kind: string; text: string }[]; telemetry: HopSample[] };
  /** What to put in for both trips; null when its tanks are too small for them. */
  fill_back?: { put_in_kg: number; burns_kg: number; reserve: number } | null;
  /** The trip back on what the trip out leaves; absent when it does not get there. */
  back?: { cargo_kg: number; propellant_kg: number; heading_deg: number; verdict: string; hazards: DescentHazard[]; hop: NonNullable<HopPlan["hop"]>; leg?: HopPlan["leg"] };
  /** Ready for `commit_flight`; absent when it does not land. */
  leg?: { duration_s: number; state: Record<string, Json> };
}

/** What `plan_hop` is asked. */
export interface HopAsk {
  /** A what-if to read the world on (ED17); left out, the campaign. */
  branch?: string;
  system: string;
  body: string;
  /** A stock lander's id, or `{ ship }`. */
  craft: string | Record<string, unknown>;
  lat_deg: number;
  lon_deg: number;
  to?: { lat_deg: number; lon_deg: number };
  cargo_kg?: number;
  propellant_kg?: number;
  /** It comes back too, with this much aboard (zero: empty). */
  back_cargo_kg?: number;
  /** It starts in the air (a stage let go on the way up): how it moves there toward the place it goes to, where its nose
   * points over level that way, how long it drifts before it lights and how long it is to take in all. */
  start?: { altitude_m: number; level_m_s: number; vertical_m_s: number; pitch_deg?: number; wait_s?: number; takes_s?: number };
  /** The engines it leaves on and those it lands on, in turn, where its craft's own do not say. */
  burn?: RocketEngines[];
  land?: (RocketEngines & { to_m_s?: number })[];
  least_thrust?: number;
  /** Arms that take it out of the air: their rails' and its fittings' heights, and how far along them it may hang. */
  arms?: { rail_m: number; fitting_m: number; within_m: number };
}

/** How a hop's verdict reads. */
export const HOP_VERDICT_WORDS: Record<string, string> = {
  landed: "Gets there and lands safely",
  caught: "Gets there, held by the tower's arms",
  "missed-the-arms": "Comes down wide of the tower's arms",
  "landed-on-a-bad-site": "Gets there, onto bad ground",
  "ground-in-the-way": "High ground stands in its way",
  short: "Cannot get there on what is aboard",
  "stays-on-the-ground": "Too heavy to leave the ground",
  "hard-landing": "Gets there and lands hard",
  crash: "Crashes",
  "out-of-fuel": "Runs out of fuel",
  "burned-up": "Burns up",
};

const km = (x: number) => say(x * 1000, "length").text;

/** How far it could go, in words: "On the 4.1 t aboard it could go about 180 km and land with a tenth left." */
export function hopReachWords(r: HopReach, back?: HopReach): string {
  const one = reachWords(r);
  if (!back || !(r.distance_km > 0) || !(r.propellant_kg > 0)) return one;
  const home = back.anywhere ? "and get back from there" : back.distance_km > 0 ? `or ${km(back.distance_km)} and still get back` : "but not get back";
  return `${one.slice(0, -1)}, ${home}.`;
}

function reachWords(r: HopReach): string {
  if (!(r.propellant_kg > 0)) return "Its tanks are empty.";
  const on = `On the ${tonnesWords(r.propellant_kg / KG_PER_T)} aboard`;
  if (r.anywhere) return `${on} it could come down anywhere on this world.`;
  if (!(r.distance_km > 0)) return `${on} it cannot leave the ground and land again.`;
  return `${on} it could go about ${km(r.distance_km)}.`;
}

/** The trip in words: how far, how long, how high. */
export function hopWords(p: HopPlan): string {
  const o = p.hop?.outcome;
  if (!o || p.distance_km === undefined) return "";
  if (!(o.duration_s > 0)) return `${km(p.distance_km)} away.`;
  return `${km(p.distance_km)} in ${spanWords(o.duration_s)}, up to ${km(o.highest_m / 1000)} high.`;
}

/** Asked to hop to where it already stands: there is no trip to speak of. */
export const standsThere = (p: HopPlan): boolean => p.distance_km !== undefined && p.distance_km < 0.001;

/** What to put in for the trip, in words, beside what is aboard. */
export function fillWords(p: HopPlan, aboard_kg: number): string {
  if (p.fill === undefined) return "";
  if (p.fill === null) return "Its tanks are too small for this trip.";
  const need = tonnesWords(p.fill.put_in_kg / KG_PER_T);
  if (p.fill.put_in_kg > aboard_kg) return `Needs ${need} in the tanks: put in ${tonnesWords((p.fill.put_in_kg - aboard_kg) / KG_PER_T)} more.`;
  return `${need} in the tanks is enough, with ${say(p.fill.reserve, "share").text} of it kept back.`;
}

/** Whether it gets back, in words, and what that would take. */
export function backWords(p: HopPlan, aboard_kg: number): string {
  if (p.back?.leg) return `Gets back with ${tonnesWords(p.back.hop.outcome.propellant_left_kg / KG_PER_T)} left.`;
  if (p.fill_back === undefined) return "";
  if (p.fill_back === null) return "Its tanks are too small to get there and back.";
  const need = p.fill_back.put_in_kg;
  // Enough aboard, and it still does not land at home: the ground or the engines are why, and that is said beside this.
  if (need <= aboard_kg) return "Cannot land back where it started.";
  return `Not enough to get back: that needs ${tonnesWords(need / KG_PER_T)} in the tanks, ${tonnesWords((need - aboard_kg) / KG_PER_T)} more.`;
}

/** The dangers worth a line: everything not in order, worst first. */
export function hopDangers(p: Pick<HopPlan, "hazards">): DescentHazard[] {
  const rank = (h: DescentHazard) => (h.level === "danger" ? 0 : 1);
  return (p.hazards ?? []).filter((h) => h.level !== "ok").sort((a, b) => rank(a) - rank(b));
}

/** When it sets out again after a stay of this many hours. */
export const setsOutAgain = (lands_s: number, stay_h: number): number => lands_s + (Math.max(0, stay_h || 0) * DAY_S) / 24;

/**
 * The hop as `commit_flight` takes it, leaving at `leave_s`: the kernel's own leg with its dates, the place it is going
 * to by address where that is one, and what it leaves in the tanks. Null when it does not land.
 */
export function hopLeg(p: Pick<HopPlan, "leg">, leave_s: number, tanks: Record<string, number>, places: { from?: string; to?: string } = {}): Json | null {
  if (!p.leg) return null;
  const state = { ...p.leg.state, ...(places.from ? { place: places.from } : {}), ...(places.to ? { to_place: places.to } : {}) };
  return { from_s: Math.round(leave_s), to_s: Math.round(leave_s) + p.leg.duration_s, mark: "planned", state, tanks } as unknown as Json;
}

/** What `plan_visit` is asked (LA10): a craft, a place, and what it carries each way. */
export interface VisitAsk {
  system: string;
  body: string;
  at_s?: number;
  /** `{design}` or `{build}`, judged on its own parts, or a lander's own figures. */
  craft: Record<string, unknown> | string;
  lat_deg: number;
  lon_deg: number;
  /** Aboard as it starts down (absent: full, or as its maker has it land), and given to it on the ground. */
  propellant_kg?: number;
  refuel_kg?: number;
  cargo_down_kg?: number;
  cargo_up_kg?: number;
  /** The rocket it goes up as, where part of it stays behind. */
  up?: Record<string, unknown>;
  deck?: import("./landing.ts").LandingDeck;
  heading_deg?: number;
  orbit_m?: number;
  branch?: string;
}

/** Whether it can go there and come back, in words and figures. */
export interface VisitPlan {
  body: string;
  label: string;
  can: "yes" | "no" | "unknown";
  words: string;
  /** The round orbit it leaves and comes back to, metres over the mean radius. */
  orbit_m: number;
  holds_kg: number;
  comes_down_with_kg: number;
  landed_with_kg?: number;
  leaves_with_kg?: number;
  back_with_kg?: number;
  /** The least it must be given on the ground to get back to orbit, where it cannot on what it has. */
  needs_kg?: number;
  down: Record<string, unknown>;
  up?: Record<string, unknown>;
}
