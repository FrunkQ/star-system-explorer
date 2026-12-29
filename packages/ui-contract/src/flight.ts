// Flying on the clock (TV10, FL1). There is one way to fly: the screens hand the kernel's `commit_flight` the legs a
// planner charted (a course inside a system, a leg between the stars), and the kernel solves them, writes them into
// the ship's flight log and keeps what each arrival leaves in the tanks, dated at that arrival. Every change (cancel,
// put back, a GM's move, a delay or new course, which are a cancel and a fresh commit) goes through `change_flight`,
// which takes back the fuel a withdrawn arrival never burned. Where the ship is comes from the kernel's `flight_now`.
// What is kept here is the committed flight as the kernel answered it, for drawing: its legs and their dates. Nothing
// in this file writes, steps or solves a flight.
import type { Json } from "./json.ts";
import { constant } from "./sheet.ts";
import { sincePresent } from "./present.ts";
import { FUEL_FIELDS, KG_PER_T, type FuelTank } from "./manifest.ts";
import { spanWords } from "./span.ts";
import { riskWord } from "./flight-computer.ts";

const DAY_S = constant("day");

/**
 * The campaign's now as a universe second (the record's axis: kept values, notes), or null when the campaign keeps no
 * clock. The one source of "now" for every flight screen: `flightClock` below is the same second on the flight
 * ops' axis.
 */
export function campaignSecond(ws: { time?: { now_s?: unknown } | null }): bigint | null {
  const t = ws.time?.now_s;
  return typeof t === "bigint" ? t : null;
}

/**
 * The campaign's now on the flight ops' axis (FL1): what every flight screen plans from (`plan_route`, `plan_voyage`
 * departures), commits at and reads the flight log at (`commit_flight`, `change_flight`, `flight_now`). Null when the
 * campaign keeps no clock (the planner then charts from the system's own date).
 */
export function flightClock(ws: { time?: { now_s?: unknown } | null }): number | null {
  const s = campaignSecond(ws);
  // Seconds from the universe's present (TP2): the flight door turns them back into universe seconds at the edge.
  return s === null ? null : sincePresent(s);
}

/** One leg as committed: where from and to, the second it starts (waiting for its window), leaves and arrives. */
export interface FlightLeg {
  from: string;
  to: string;
  /** The leg starts here (the ship is parked, waiting for the window). */
  from_s: number;
  /** The leaving burn. */
  leave_s: number;
  /** The arrival. */
  to_s: number;
  /** The course flown (hohmann, lambert, torch, spiral, flyby) or the means between stars (jump, ftl, link, flight). */
  course: string;
  /** What the leg leaves in each tank on arrival (kept kind to tonnes), as the kernel kept it. */
  tanks?: Record<string, number>;
}

/** How a flight ended early. */
export interface FlightEnd {
  at_s: number;
  how: "cancelled" | "put_back" | "delayed";
  words: string;
  /** Where the ship was left (a place when it stays somewhere; empty when it drifts round the star). */
  at: string;
}

/** A committed flight, as `commit_flight` answered it (its id is the log's own flight id). */
export interface Flight {
  id: string;
  ship: string;
  from: string;
  /** The stops in order; the last is where the flight ends. */
  stops: string[];
  depart_s: number;
  arrive_s: number;
  legs: FlightLeg[];
  ended?: FlightEnd;
  /** The flight computer's course family this flight flies (TV15), when one was chosen there. */
  course?: string;
}

/** The flight a `commit_flight` reply describes; `stops` are the places asked for (a refuel on the way is not one). */
export function flightOf(reply: Json, ship: string, stops: readonly string[] = [], course?: string): Flight | null {
  const r = reply as { flight_id?: string; depart_s?: number; arrive_s?: number; legs?: FlightLeg[] };
  const legs = (r.legs ?? []).map((l) => ({ ...l, from_s: Number(l.from_s), leave_s: Number(l.leave_s), to_s: Number(l.to_s) }));
  if (!r.flight_id || !legs.length) return null;
  const last = legs[legs.length - 1]!;
  return {
    id: r.flight_id,
    ship,
    from: legs[0]!.from,
    stops: stops.length ? [...stops] : [last.to],
    depart_s: Number(r.depart_s ?? legs[0]!.from_s),
    arrive_s: Number(r.arrive_s ?? last.to_s),
    legs,
    ...(course ? { course } : {}),
  };
}

/** What a leg leaves in the tanks the ship has, as `commit_flight` keeps it (kept kind to kg). */
export function tanksLeft(leg: { propellant_left_t?: number | null; jump_fuel_left_t?: number | null }, tanks: readonly FuelTank[]): Record<string, number> {
  const out: Record<string, number> = {};
  const put = (t: FuelTank, v: number | null | undefined) => {
    if (tanks.includes(t) && typeof v === "number" && Number.isFinite(v)) out[FUEL_FIELDS[t]] = Math.max(0, v) * KG_PER_T;
  };
  put("propellant", leg.propellant_left_t);
  put("jump", leg.jump_fuel_left_t);
  return out;
}

/** A charted leg, as `plan_voyage` gives it (in a system or between the stars). */
export interface ChartedLeg {
  from: string;
  to: string;
  home_days: number;
  wait_days?: number;
  means?: string;
  course?: string;
  propellant_left_t?: number | null;
  jump_fuel_left_t?: number | null;
}

/**
 * The legs of a charted voyage as `commit_flight` takes them, back to back from its departure: a leg between the stars
 * (faster than light, along a link, or a flight) keeps its own numbers; one inside a system is a planned course the kernel solves.
 */
export function voyageLegs(plan: { depart_s?: number; voyage: { legs: readonly ChartedLeg[] } | null }, depart_s: number, tanks: readonly FuelTank[] = []): Json[] {
  const out: Json[] = [];
  let t = Math.round(plan.depart_s ?? depart_s);
  for (const l of plan.voyage?.legs ?? []) {
    const end = t + Math.max(1, Math.round(l.home_days * DAY_S));
    const between = ["jump", "ftl", "link", "flight"].includes(l.means ?? "");
    const state: Json = between ? { kind: "between_stars", leg: l as unknown as Json } : { kind: "course", course: { kind: "planned", course: l as unknown as Json } };
    out.push({ from_s: t, to_s: end, state, mark: "planned", tanks: tanksLeft(l, tanks) });
    t = end;
  }
  return out;
}

/** The second a charted voyage ends (where a further stop is charted from). */
export function voyageEnd_s(plan: { depart_s?: number; voyage: { legs: readonly { home_days: number }[] } | null }): number {
  return Math.round(plan.depart_s ?? 0) + (plan.voyage?.legs ?? []).reduce((t, l) => t + Math.max(1, Math.round(l.home_days * DAY_S)), 0);
}

export type Stage = "waiting" | "flying" | "stopped" | "arrived" | "drifting" | "stayed";

export interface FlightNow {
  stage: Stage;
  /** Where the ship is, when it is somewhere (parked, waiting, arrived); empty while it flies or drifts. */
  at: string;
  /** The leg it is on or waiting for, by index. */
  leg: number;
  /** How far through the leg's flight, 0 to 1 (0 while waiting). */
  share: number;
  /** The next thing due, with its second. */
  next: { kind: "leave" | "arrive"; at_s: number; place: string } | null;
}

/**
 * Where along its committed legs a flight is at a second, for drawing the strip and naming the next stop. Read off the
 * kernel's own leg dates, the same however the clock got there; the kernel's `flight_now` is the record of where the
 * ship is and what a cancel does.
 */
export function flightNow(f: Flight, now_s: number): FlightNow {
  const end = f.ended;
  // A flight that left a drift (no place of its own) goes back to drifting.
  if (end && end.how === "put_back") return { stage: f.from ? "stayed" : "drifting", at: f.from, leg: 0, share: 0, next: null };
  if (end && now_s >= end.at_s) return { stage: end.at ? "stayed" : "drifting", at: end.at, leg: legIndex(f, end.at_s), share: 0, next: null };
  if (now_s >= f.arrive_s) return { stage: "arrived", at: f.legs[f.legs.length - 1]!.to, leg: f.legs.length - 1, share: 1, next: null };
  const i = legIndex(f, now_s);
  const l = f.legs[i]!;
  // At its leaving second nothing of a leg is flown yet (the kernel's cancel says the same): still waiting there.
  if (now_s <= l.leave_s) {
    const stage: Stage = i === 0 ? "waiting" : "stopped";
    return { stage, at: l.from, leg: i, share: 0, next: { kind: "leave", at_s: l.leave_s, place: l.to } };
  }
  const span = Math.max(1, l.to_s - l.leave_s);
  return { stage: "flying", at: "", leg: i, share: Math.min(1, Math.max(0, (now_s - l.leave_s) / span)), next: { kind: "arrive", at_s: l.to_s, place: l.to } };
}

function legIndex(f: Flight, s: number): number {
  const i = f.legs.findIndex((l) => s < l.to_s);
  return i < 0 ? f.legs.length - 1 : i;
}

/** The leg that reaches the stop the ship is making for (a leg may only reach a refuelling place on the way). */
export function nextStopLeg(f: Flight, now: FlightNow): FlightLeg {
  const i = f.legs.findIndex((l, j) => j >= now.leg && f.stops.includes(l.to));
  return i >= 0 ? f.legs[i]! : f.legs[f.legs.length - 1]!;
}

/** The stage in one line for the flight panel ("On its way to Mars: arrives in 7 months"). */
export function stageWords(f: Flight, now: FlightNow, now_s: number, name: (a: string) => string): string {
  const n = now.next;
  const stop = nextStopLeg(f, now);
  const via = n && n.place !== stop.to ? `, by way of ${name(n.place)}` : "";
  // A hop (HP1) starts and ends on one world, so its words name the world once.
  if (f.course === "hop" && now.stage !== "arrived" && !f.ended && n)
    return n.kind === "leave" && n.at_s > now_s
      ? `At ${name(stop.to)}: hops to another place there in ${spanWords(n.at_s - now_s)}.`
      : `Hopping to another place on ${name(stop.to)}: lands in ${spanWords(stop.to_s - now_s)}.`;
  // At its leaving second the ship is still where it leaves from, but it goes now: say so, with its arrival.
  if ((now.stage === "waiting" || now.stage === "stopped") && n && n.at_s <= now_s)
    return `${now.at ? `Leaving ${name(now.at)} now` : "Leaving its drift now"} for ${name(stop.to)}${via}: arrives in ${spanWords(stop.to_s - now_s)}.`;
  switch (now.stage) {
    case "waiting":
      if (!now.at) return `Drifting until its burn: leaves for ${name(stop.to)}${via} in ${spanWords(n!.at_s - now_s)}.`;
      return `Waiting at ${name(now.at)} for the window: leaves for ${name(stop.to)}${via} in ${spanWords(n!.at_s - now_s)}.`;
    case "stopped":
      return `At ${name(now.at)}: leaves for ${name(stop.to)}${via} in ${spanWords(n!.at_s - now_s)}.`;
    case "flying":
      return `On its way to ${name(stop.to)}${via}: arrives in ${spanWords(stop.to_s - now_s)}.`;
    case "arrived":
      return `Arrived at ${name(now.at)}.`;
    case "drifting":
    case "stayed":
      return f.ended?.words ?? "";
  }
}

/** Where the party's ship is at a second: the flight's read when it has one, else its kept place. */
export function placeAt(party: { at: string; flight?: Flight }, now_s: number): string {
  return party.flight ? flightNow(party.flight, now_s).at : party.at;
}

/** What `flyParty` needs of the session: the one commit door, and the log's name line. */
export interface FlightDoor {
  commitFlight?(ask: { construct: string; legs: Json[]; accel_g?: number; at_s: number; fixture?: string; nav?: unknown; system?: string }): Promise<{ ok: true; flight: Json } | { ok: false; code: string; message: string }>;
  logFlight(ask: { construct: string; at_s: number; name?: string }): Promise<{ ok: true } | { ok: false; code: string; message: string }>;
}

/**
 * Fly the party's ship (FL1): the one way every screen commits a flight. The legs go to the kernel's `commit_flight`
 * in one call (the computer's chosen course, an itinerary's legs, a voyage between the stars); the reply is kept as the
 * party's flight, and the clock carries the ship from there. `where` names the system the legs are solved in (none for
 * legs between the stars).
 */
export async function flyParty(
  door: FlightDoor,
  ask: { party: { ship: string; name: string; nav: unknown }; legs: Json[]; where: Record<string, unknown> | null; at_s: number; stops: readonly string[]; course?: string },
): Promise<{ ok: true; flight: Flight; entries: number; notes: string[] } | { ok: false; code: string; message: string }> {
  if (!door.commitFlight) return { ok: false, code: "no_door", message: "this table cannot commit a flight" };
  if (!ask.legs.length) return { ok: false, code: "no_legs", message: "nothing charted to fly" };
  const { party } = ask;
  // The ship's name at the head of its log, so the chart and its HUD call it by name.
  if (party.name) await door.logFlight({ construct: party.ship, at_s: Math.round(ask.at_s), name: party.name });
  const accel = typeof party.nav === "object" && party.nav ? (party.nav as { accel_g?: number }).accel_g : undefined;
  const r = await door.commitFlight({ construct: party.ship, legs: ask.legs, at_s: Math.round(ask.at_s), ...(ask.where ?? {}), ...(typeof accel === "number" ? { accel_g: accel } : {}) });
  if (!r.ok) return r;
  const f = flightOf(r.flight, party.ship, ask.stops, ask.course);
  if (!f) return { ok: false, code: "unexpected", message: "the kernel committed no legs" };
  const c = r.flight as { entries?: string[]; notes?: string[] };
  return { ok: true, flight: f, entries: c.entries?.length ?? 0, notes: c.notes ?? [] };
}

/** The party as it is once a flight is committed: on that flight, where the flight has it now. */
export function partyFlying<P extends { at: string }>(party: P, f: Flight, now_s: number): P & { flight: Flight; voyage: { from: string; to: string; days: number } } {
  return { ...party, at: flightNow(f, now_s).at, voyage: { from: f.from, to: f.stops[f.stops.length - 1]!, days: (f.arrive_s - f.depart_s) / DAY_S }, flight: f };
}

/** What `cancelFlying` needs of the session: the kernel's one door for changing a flight. */
export interface ChangeDoor {
  changeFlight?(ask: { construct: string; change: "cancel"; when_s: number; ship?: unknown; at_s: number; fixture?: string; nav?: unknown; system?: string }): Promise<{ ok: true; result: Json } | { ok: false; code: string; message: string }>;
}

/**
 * Cancel the flight the party's ship is on (kernel `change_flight`), in a system or between the stars: the party as it
 * then is and what happened in words. The fuel its burns have used stays used (the kernel needs the ship for that). Cancelled under way it is nowhere (`at` empty): it drifts from there. A leg that
 * cannot be stopped (a jump, by the universe's rule) is flown to its end, and only the plan after it goes.
 */
export async function cancelFlying<P extends { name: string; at: string; nav?: unknown; flight?: Flight }>(
  door: ChangeDoor,
  ask: { party: P; where: Record<string, unknown> | null; now_s: number; name: (a: string) => string },
): Promise<{ ok: true; party: P; words: string } | { ok: false; message: string }> {
  const { party, now_s } = ask;
  const f = party.flight;
  if (!door.changeFlight || !f) return { ok: false, message: "this table cannot change a flight" };
  const r = await door.changeFlight({ construct: f.ship, change: "cancel", when_s: now_s, at_s: now_s, ...(party.nav && typeof party.nav === "object" ? { ship: party.nav } : {}), ...(ask.where ?? {}) });
  if (!r.ok) return { ok: false, message: r.message };
  const { does, risk, runs_on_to_s } = r.result as { does?: string; risk?: string; runs_on_to_s?: number };
  const at = flightNow(f, now_s).at;
  const words = `Flight cancelled: ${does ?? (at ? `${party.name} stays at ${ask.name(at)}.` : `${party.name} drifts on.`)}${risk && risk !== "safe" ? ` (${riskWord(risk)})` : ""}`;
  if (typeof runs_on_to_s === "number") {
    const legs = f.legs.filter((l) => l.to_s <= runs_on_to_s);
    const end = legs[legs.length - 1];
    if (end) return { ok: true, words: `${party.name} ${does}.`, party: { ...party, at, flight: { ...f, legs, stops: [...f.stops.filter((s) => s !== end.to && legs.some((l) => l.to === s)), end.to], arrive_s: end.to_s } } };
  }
  return { ok: true, party: { ...party, at, flight: { ...f, ended: { at_s: now_s, how: "cancelled", words, at } } }, words };
}
