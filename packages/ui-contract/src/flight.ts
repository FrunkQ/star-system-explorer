// Flying on the clock (TV10, ship flight design section 10): a flight the table commits is kept beside the party's
// ship as the legs it flies, each with its own dates, and the ids of the flight-log entries it wrote. Where the ship is
// at any second is read from those dates, never stepped: the clock carries it, scrubbing back and forth gives the same
// answer, and nothing waits on a screen being open. Fuel comes off the tanks at each leg's arrival burn, as the clock
// passes it, not all at the press. Cancel, Delay and Put back work on the written entries; the kernel's
// `flight_now` and `change_flight` (agreed with the kernel thread) replace the local stage words when they land.
import type { Json } from "./json.ts";
import { constant } from "./sheet.ts";
import { voyageSpan } from "./voyage.ts";

const DAY_S = constant("day");

/** One leg as flown: where from and to, the second it starts (waiting for its window), leaves and arrives. */
export interface FlightLeg {
  from: string;
  to: string;
  /** The leg starts here (the ship is parked, waiting for the window). */
  from_s: number;
  /** The leaving burn. */
  leave_s: number;
  /** The arrival: the capture burn, then parked. */
  to_s: number;
  /** The NAV course (hohmann, lambert, torch, spiral) or the means between stars (jump, flight). */
  course: string;
  /** Reaction mass and jump fuel left on arrival, as the planner counted them (refuels on the way included). */
  propellant_left_t: number;
  jump_fuel_left_t: number;
  words: string;
}

/** A flight-log entry the flight wrote: its id (to withdraw it), its span and the state it held. */
export interface FlightWritten {
  id: string;
  from_s: number;
  to_s?: number;
  /** "event" for a stop or a burn mark; else the piece's state kind (orbit, course) and, for a course, its kind. */
  what: string;
  /** The entry as written, so a cancel can write a shortened copy. */
  body: Json;
}

/** How a flight ended early. */
export interface FlightEnd {
  at_s: number;
  how: "cancelled" | "put_back" | "delayed";
  words: string;
  /** Where the ship was left (a place when it stays somewhere; empty when it drifts round the star). */
  at: string;
}

export interface Flight {
  /** `f<depart second>`, unique per ship. */
  id: string;
  ship: string;
  from: string;
  /** The stops in order; the last is where the flight ends. */
  stops: string[];
  depart_s: number;
  arrive_s: number;
  legs: FlightLeg[];
  written: FlightWritten[];
  /** The tank levels before the flight (kept-value kinds), so a GM's Put back can restore them. */
  fuel_before: { kind: string; value: number }[];
  /** The ship's tanks that the flight draws down (its fuel gauges when it was flown). */
  tanks: ("propellant" | "jump")[];
  /** Fuel has been taken off the tanks for every leg arriving by this second. */
  drawn_to_s: number;
  /** What the last draw-down left in the tanks, in words ("Tanks now: reaction mass 25.6 t."). */
  drawn?: string;
  ended?: FlightEnd;
  /** The flight computer's course family this flight flies (TV15), when one was chosen there. */
  course?: string;
}

/** The legs of one charted voyage, from its departure second (each leg's days include its wait for a window). */
export function legsOf(
  voyage: { legs: readonly { from: string; to: string; home_days: number; wait_days?: number; course?: string; means: string; propellant_left_t: number; jump_fuel_left_t: number; words: string }[] } | null,
  depart_s: number,
): FlightLeg[] {
  const out: FlightLeg[] = [];
  let t = Math.round(depart_s);
  for (const l of voyage?.legs ?? []) {
    const end = t + Math.round(l.home_days * DAY_S);
    const leave = Math.min(end, t + Math.round((l.wait_days ?? 0) * DAY_S));
    out.push({ from: l.from, to: l.to, from_s: t, leave_s: leave, to_s: end, course: l.course ?? l.means, propellant_left_t: l.propellant_left_t, jump_fuel_left_t: l.jump_fuel_left_t, words: l.words });
    t = end;
  }
  return out;
}

/** A flight from its legs (one voyage, or several chained into an itinerary) and the stops asked for, in order. */
export function flightOf(ship: string, legs: readonly FlightLeg[], tanks: ("propellant" | "jump")[] = [], fuel_before: { kind: string; value: number }[] = [], goals?: readonly string[]): Flight | null {
  if (!legs.length) return null;
  const first = legs[0]!;
  const last = legs[legs.length - 1]!;
  // The stops are the places asked for; a refuelling place a leg reaches on the way is not one.
  const stops: string[] = goals?.length ? [...goals] : [last.to];
  return { id: `f${first.from_s}`, ship, from: first.from, stops, depart_s: first.from_s, arrive_s: last.to_s, legs: [...legs], written: [], fuel_before, tanks: [...tanks], drawn_to_s: first.from_s };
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

/** Where the flight has the ship at a second: read from the legs' dates alone, the same however the clock got there. */
export function flightNow(f: Flight, now_s: number): FlightNow {
  const end = f.ended;
  if (end && end.how === "put_back") return { stage: "stayed", at: f.from, leg: 0, share: 0, next: null };
  if (end && now_s >= end.at_s) return { stage: end.at ? "stayed" : "drifting", at: end.at, leg: legIndex(f, end.at_s), share: 0, next: null };
  if (now_s >= f.arrive_s) return { stage: "arrived", at: f.legs[f.legs.length - 1]!.to, leg: f.legs.length - 1, share: 1, next: null };
  const i = legIndex(f, now_s);
  const l = f.legs[i]!;
  if (now_s < l.leave_s) {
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

/** Days, months or years from one second to another, in words ("43 days", "7 months", "2.1 years"). */
export function spanFromNow(s: number): string {
  const d = s / DAY_S;
  if (d < 1) {
    const h = Math.max(1, Math.round(s / 3600));
    return `${h} hour${h === 1 ? "" : "s"}`;
  }
  if (d < 60) return `${Math.round(d)} day${Math.round(d) === 1 ? "" : "s"}`;
  if (d < 730) return `${Math.round(d / 30.44)} months`;
  return voyageSpan(d);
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
  switch (now.stage) {
    case "waiting":
      return `Waiting at ${name(now.at)} for the window: leaves for ${name(stop.to)}${via} in ${spanFromNow(n!.at_s - now_s)}.`;
    case "stopped":
      return `At ${name(now.at)}: leaves for ${name(stop.to)}${via} in ${spanFromNow(n!.at_s - now_s)}.`;
    case "flying":
      return `On its way to ${name(stop.to)}${via}: arrives in ${spanFromNow(stop.to_s - now_s)}.`;
    case "arrived":
      return `Arrived at ${name(now.at)}.`;
    case "drifting":
    case "stayed":
      return f.ended?.words ?? "";
  }
}

export type Risk = "safe" | "some" | "high" | "deadly";

/**
 * What Cancel flight does at this second, and its risk (design section 10, "What Cancel means, by stage"). Worked out
 * from where the ship would be left: parked somewhere (it stays, safe) or between worlds on the coast (it drifts on
 * round the star with no brake, high). `pieceAt` is the kind of log piece flying at that second, when known: a torch
 * or a spiral is under thrust, and a cancel there leaves the ship on whatever path the part-burn made.
 */
export function cancelWords(f: Flight, now: FlightNow, name: (a: string) => string, pieceAt?: string): { does: string; risk: Risk } {
  switch (now.stage) {
    case "waiting":
      return { does: `Do not leave: stays in orbit round ${name(now.at)}. Nothing has been spent.`, risk: "safe" };
    case "stopped":
      return { does: `Stay at ${name(now.at)}: the rest of the trip is dropped.`, risk: "safe" };
    case "flying": {
      const to = name(now.next!.place);
      if (pieceAt === "torch" || pieceAt === "spiral")
        return { does: `The engine stops. The ship is left on whatever path the burn so far has made, short of ${to}, with no brake.`, risk: "high" };
      return { does: `No more burns: the ship drifts on round the star, passes ${to}'s orbit with no brake and does not stop there.`, risk: "high" };
    }
    default:
      return { does: "Nothing left to cancel.", risk: "safe" };
  }
}

/** The piece of the written flight flying at a second (its state kind, and course kind for a course). */
export function pieceAt(f: Flight, s: number): FlightWritten | null {
  return f.written.find((w) => w.what !== "event" && w.from_s <= s && (w.to_s === undefined || s < w.to_s)) ?? null;
}

/**
 * The log writes a cancel at `at_s` makes, worked out from the entries the flight wrote: every entry that starts
 * after it is withdrawn; the piece flying at that second is withdrawn and written again ending there; and the ship is
 * left on the path it is on: a parking orbit open-ended (it stays), a coast's own arc as an orbit round the star (it
 * drifts). A burn under way (torch, spiral) is kept whole: until the kernel's `change_flight` can leave the ship on
 * the part-burn's path, the engine finishes the burn it is in, and the words say so.
 */
export function cancelWrites(f: Flight, at_s: number): { withdraw: string[]; write: Json[]; at: string; note?: string } {
  const withdraw: string[] = [];
  const write: Json[] = [];
  let at = "";
  let note: string | undefined;
  for (const w of f.written) {
    if (w.from_s > at_s) {
      withdraw.push(w.id);
      continue;
    }
    if (w.what === "event" || w.to_s === undefined || w.to_s <= at_s) continue;
    const body = w.body as { state?: { kind?: string; around?: string; course?: { kind?: string; around?: string; elements?: Json } } };
    if (w.what === "orbit") {
      withdraw.push(w.id);
      const open = { ...(w.body as Record<string, Json>) };
      delete open.to_s;
      write.push({ ...open, why: "stayed here: the flight was cancelled" });
      at = body.state?.around ?? "";
    } else if (w.what === "course:coast" && body.state?.course?.elements) {
      withdraw.push(w.id);
      write.push({ ...(w.body as Record<string, Json>), to_s: at_s });
      write.push({ from_s: at_s, state: { kind: "orbit", around: body.state.course.around ?? "star", elements: body.state.course.elements }, mark: "planned", why: "drifting: the flight was cancelled and no more burns were made" });
    } else {
      note = "The engine finishes the burn it is in; the ship then coasts with no brake.";
    }
  }
  return { withdraw, write, at, ...(note ? { note } : {}) };
}

/** What to take off the tanks for legs arriving after `from_s` up to and including `to_s` (the last such leg's levels). */
export function fuelDue(f: Flight, from_s: number, to_s: number, name: (a: string) => string, kinds: { propellant: string; jump: string }): { kind: string; value: number; reason: string; at_s: number }[] {
  const end = f.ended && f.ended.how !== "put_back" ? f.ended.at_s : Infinity;
  const due = f.legs.filter((l) => l.to_s > from_s && l.to_s <= to_s && l.to_s <= end);
  const last = due[due.length - 1];
  if (!last) return [];
  const reason = `voyage to ${name(last.to)}`;
  const out: { kind: string; value: number; reason: string; at_s: number }[] = [];
  const tanks = f.tanks;
  if (tanks.includes("propellant") && Number.isFinite(last.propellant_left_t)) out.push({ kind: kinds.propellant, value: Math.max(0, last.propellant_left_t), reason, at_s: last.to_s });
  if (tanks.includes("jump") && Number.isFinite(last.jump_fuel_left_t)) out.push({ kind: kinds.jump, value: Math.max(0, last.jump_fuel_left_t), reason, at_s: last.to_s });
  return out;
}

/** The written-entry note for a log entry the flight wrote (`what` from the entry's own shape). */
export function writtenOf(id: string, entry: { piece: Json } | { event: Json }): FlightWritten {
  if ("event" in entry) {
    const e = entry.event as { at_s?: number };
    return { id, from_s: Number(e.at_s ?? 0), what: "event", body: entry.event };
  }
  const p = entry.piece as { from_s?: number; to_s?: number; state?: { kind?: string; course?: { kind?: string } } };
  const kind = p.state?.kind ?? "piece";
  const what = kind === "course" ? `course:${p.state?.course?.kind ?? "planned"}` : kind;
  return { id, from_s: Number(p.from_s ?? 0), ...(typeof p.to_s === "number" ? { to_s: p.to_s } : {}), what, body: entry.piece };
}

/** Where the party's ship is at a second: the flight's read when it has one, else its kept place. */
export function placeAt(party: { at: string; flight?: Flight }, now_s: number): string {
  return party.flight ? flightNow(party.flight, now_s).at : party.at;
}
