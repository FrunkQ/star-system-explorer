// The ride (travelogues TL3, design SSE4-travelogues-design.md section 3 rules 3 to 5): a postcard that shows a ship's
// route (its view record's `route`) and arrives "along the route" sweeps the date of the screen it is on from the
// route's first second to its last, stopping at the flight log's own events (launch, burn, split, fly-by, arrival),
// each captioned with the event's own words and source mark. One player shape with the Grand Zoom's (journey.ts): a
// pure function of ride time, with rests at the start and at each stop, so it pauses, steps back, obeys Go on and
// films frame by frame; the zoom moves the picture's width through journey time, the ride moves the date. A ride never
// moves the campaign's clock: the shell puts the date on the screen's ruler only, the way a card's date already
// differs from the campaign's now (question 7, Alex 13 Dec 2026). Pure: no clock, no DOM, no kernel. Presentation
// only: never read by physics, never in the state hash. Every position on the way is the kernel's (`ships_at`,
// `flight_track`); nothing here places a ship.
import { flightClipFrom } from "./postcard.ts";
import { fullApproach, type Approach, type ApproachWords, type FullApproach } from "./approach.ts";
import { routeFrom, type RouteRef } from "./bookmark.ts";
import { REDUCED_FADE_S, REDUCED_HOLD_S } from "./journey.ts";
import type { Track, TrackMark } from "./ships.ts";

export const RIDE_SCHEMA = "sse.ride/1";

/**
 * Seconds of ride time for one run between two rests, by pace, before the run's own length in dates scales it
 * (`runScale`): a stately ride takes about four seconds from one event to the next. The Grand Zoom's pace words, the
 * same three choices on the card's back.
 */
export const RIDE_RUN_S = { brisk: 2, stately: 4, slow: 8 } as const;
/** A run's time grows slowly with how long it lasts in dates: half the pace's run for an hour or less, about one and a
 * half for a year, never more than two and a half (a decade's cruise is not forty times a burn's). */
export function runScale(span_s: number): number {
  const hours = Math.max(0, span_s) / 3600;
  return Math.max(0.5, Math.min(2.5, 0.5 + 0.25 * Math.log10(1 + hours)));
}

/** One event the ride stops at: the log's own, as `flight_track` marks it. Events at the same second are one stop. */
export interface RideEvent {
  at_s: number;
  kind: string;
  words: string;
  /** The source mark the event carries (the log's citation), shown with its words. */
  mark: string;
}

/** A rest: the start (index 0, waiting for Ride), or a stop at events. `hold_s` null waits for Go on. */
export interface RideStop {
  index: number;
  t: number;
  at_s: number;
  hold_s: number | null;
  events: RideEvent[];
}

/** One run of the date between two waypoints: ride time t0 to t1 carries the date from s0 to s1. A run eases out of a
 * rest and into the next one; through a waypoint that is not a rest (stops "none") the date runs on. */
interface Run {
  t0: number;
  t1: number;
  s0: number;
  s1: number;
  ease_in: boolean;
  ease_out: boolean;
}

export interface RidePlan {
  schema: typeof RIDE_SCHEMA;
  approach: FullApproach;
  ship: string;
  from_s: number;
  to_s: number;
  stops: RideStop[];
  runs: Run[];
  total_s: number;
  reduced: boolean;
  /** Every event on the route, in date order (the back's list and the progress line's ticks). */
  events: RideEvent[];
}

export type RidePlanned = { ok: true; plan: RidePlan } | { ok: false; why: string };

/** The ride at one moment. */
export interface RideFrame {
  t: number;
  /** The date shown, seconds from the universe's present (the flight door's axis). */
  at_s: number;
  /** How far along the route's dates, 0 to 1. */
  along: number;
  stop: RideStop | null;
  moving: boolean;
  /** Whether the HUD is up; null leaves it as the viewer has it. */
  hud: boolean | null;
  words: ApproachWords;
  /** What the log says of where it rests or ends. */
  events: readonly RideEvent[];
  done: boolean;
}

/** The events of a track inside a route's dates, in order, those at one second gathered as one. */
export function routeEvents(marks: readonly Pick<TrackMark, "at_s" | "kind" | "words" | "mark">[], from_s: number, to_s: number): RideEvent[] {
  return marks
    .filter((m) => Number.isFinite(m.at_s) && m.at_s >= from_s && m.at_s <= to_s)
    .map((m) => ({ at_s: m.at_s, kind: m.kind, words: m.words, mark: m.mark }))
    .sort((a, b) => a.at_s - b.at_s);
}

/** Whether a date falls where the log has only words for the craft on its way (the kernel's `gaps`), so nothing is drawn of
 * it: a viewer is told so, or takes the craft's jump for its flight. */
export const undrawnAt = (gaps: Track["gaps"], at_s: number): boolean => !!gaps?.some(([a, b]) => at_s >= a && at_s < b);

/** The dates a route covers: its own where it names them, else the track's (the whole log as drawn). */
export function routeSpan(route: RouteRef, track: Pick<Track, "from_s" | "to_s">): { from_s: number; to_s: number } | null {
  const from_s = route.from_s ?? track.from_s;
  const to_s = route.to_s ?? track.to_s;
  return Number.isFinite(from_s) && Number.isFinite(to_s) && to_s > from_s ? { from_s, to_s } : null;
}

const holdOf = (a: FullApproach): number | null => (a.go_on === "press" ? null : a.go_on.after_s);
const paceOf = (a: FullApproach): number => (typeof a.pace === "object" ? RIDE_RUN_S.stately : a.pace === "short" ? RIDE_RUN_S.brisk / 2 : RIDE_RUN_S[a.pace]);

/**
 * Lay a ride out. Waypoints are the route's start, each distinct event second inside it, and its end. With stops at
 * each (a list of levels counts as each: a route has no levels), every waypoint but the end is a rest; with stops none
 * only the start is (the date then runs through the events without slowing). The start is always a rest, waiting for
 * Ride, as the Grand Zoom's start waits for Zoom in; `go_on` sets every other rest's hold. A pace in total seconds
 * scales the runs to fill it. Under reduced motion nothing sweeps: each run is the plain fade, the date jumping at its
 * middle, and each timed rest is held at least as long as a reduced journey's.
 */
export function ridePlan(ask: { ship: string; from_s: number; to_s: number; events: readonly RideEvent[]; approach?: Approach | null; reduced_motion?: boolean }): RidePlanned {
  if (!ask.ship) return { ok: false, why: "the route names no ship" };
  if (!(Number.isFinite(ask.from_s) && Number.isFinite(ask.to_s) && ask.to_s > ask.from_s)) return { ok: false, why: "the route has no dates to ride" };
  const a = fullApproach(ask.approach ?? null, "system");
  const reduced = !!ask.reduced_motion;
  const each = a.stops !== "none";
  const events = routeEvents(ask.events, ask.from_s, ask.to_s);
  const at = [...new Set([ask.from_s, ...events.map((e) => e.at_s), ask.to_s])].sort((x, y) => x - y);
  const hold = holdOf(a);
  const reducedHold = (h: number | null) => (h === null ? null : Math.max(h, REDUCED_HOLD_S));
  // Each run's time before a total pace scales them.
  const base = paceOf(a);
  const runT = at.slice(1).map((s, i) => (reduced ? REDUCED_FADE_S : base * runScale(s - at[i]!)));
  if (typeof a.pace === "object" && !reduced) {
    const sum = runT.reduce((x, y) => x + y, 0);
    const holds = each && hold !== null ? hold * (at.length - 2) : 0;
    const k = Math.max(0.05, (a.pace.total_s - holds) / sum);
    for (let i = 0; i < runT.length; i++) runT[i]! *= k;
  }
  const stops: RideStop[] = [];
  const runs: Run[] = [];
  let t = 0;
  for (let i = 0; i < at.length; i++) {
    const s = at[i]!;
    const last = i === at.length - 1;
    const rest = i === 0 || (each && !last);
    if (rest) {
      const h = i === 0 ? null : reduced ? reducedHold(hold) : hold;
      stops.push({ index: stops.length, t, at_s: s, hold_s: h, events: events.filter((e) => e.at_s === s) });
      t += h ?? 0;
    }
    if (last) break;
    const dt = runT[i]!;
    const nextRest = each || i + 1 === at.length - 1;
    runs.push({ t0: t, t1: t + dt, s0: s, s1: at[i + 1]!, ease_in: rest, ease_out: nextRest });
    t += dt;
  }
  return { ok: true, plan: { schema: RIDE_SCHEMA, approach: a, ship: ask.ship, from_s: ask.from_s, to_s: ask.to_s, stops, runs, total_s: t, reduced, events } };
}

/** How far through a run the date is, for how far through its time: eased out of a rest and into the next, straight
 * through a waypoint that is not one. */
function eased(u: number, ease_in: boolean, ease_out: boolean): number {
  const x = Math.max(0, Math.min(1, u));
  if (ease_in && ease_out) return x * x * (3 - 2 * x);
  if (ease_in) return 1 - Math.cos((x * Math.PI) / 2);
  if (ease_out) return Math.sin((x * Math.PI) / 2);
  return x;
}

/** The ride at ride time t: the date, the stop if at one, the HUD and the words (as the zoom's dials say them). */
export function rideAt(plan: RidePlan, t: number): RideFrame {
  const tt = Math.max(0, Math.min(plan.total_s, t));
  const stop = plan.stops.find((s) => tt >= s.t - 1e-9 && tt <= s.t + (s.hold_s ?? 0) + 1e-9) ?? null;
  let at_s = plan.to_s;
  const run = plan.runs.find((r) => tt >= r.t0 && tt < r.t1);
  if (stop) at_s = stop.at_s;
  else if (run) {
    const u = (tt - run.t0) / (run.t1 - run.t0);
    at_s = plan.reduced ? (u < 0.5 ? run.s0 : run.s1) : run.s0 + (run.s1 - run.s0) * eased(u, run.ease_in, run.ease_out);
  } else if (tt < plan.total_s) at_s = plan.from_s;
  const done = tt >= plan.total_s;
  const a = plan.approach;
  const hud: boolean | null = a.hud === "viewer" ? null : a.hud === "always" ? true : a.hud === "never" ? false : !!stop || done;
  // The end is no rest, but what the log says of it is said there.
  const said = stop ? stop.events : done ? plan.events.filter((e) => e.at_s === plan.to_s) : [];
  return { t: tt, at_s, along: (at_s - plan.from_s) / (plan.to_s - plan.from_s), stop, moving: !stop && !done, hud, words: said.length ? a.words : "none", events: said, done };
}

/** How many times faster than life the date runs at ride time t: each run's own steady figure, not the easing's. 1 at a
 * rest, and under reduced motion, where the date jumps. */
export function rideSpeed(plan: RidePlan, t: number): number {
  const run = plan.reduced || !rideAt(plan, t).moving ? undefined : plan.runs.find((r) => t >= r.t0 && t < r.t1);
  return run ? (run.s1 - run.s0) / (run.t1 - run.t0) : 1;
}

/** The log's event kinds as names (the kernel's `flight_track` marks: TV2 and the logs' own events). */
export const KIND_WORDS: Readonly<Record<string, string>> = { launch: "Launch", burn: "Burn", capture: "Capture", flyby: "Fly-by", split: "Separation", join: "Docking", entry: "Entry", landing: "Landing", stop: "Stop", turnover: "Turnover", depart: "Setting out", arrive: "Arrival" };
const capital = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/** One line for a stop's caption, as the words dial says: the event's own words with its source mark ("Flew by
 * Jupiter (recorded)"), its kind's name alone, or nothing. */
export function stopCaption(stop: { readonly events: readonly RideEvent[] }, words: ApproachWords): string {
  if (words === "none" || !stop.events.length) return "";
  if (words === "names") return [...new Set(stop.events.map((e) => KIND_WORDS[e.kind] ?? capital(e.kind)))].join(", ");
  return stop.events.map((e) => `${capital(e.words || (KIND_WORDS[e.kind] ?? e.kind))}${e.mark ? ` (${e.mark})` : ""}`).join(" · ");
}

/**
 * Which route the view in front shows (TL2, design section 5: the shutter fills the route pointer by itself): the ship
 * selected, when the chart holds a track for it, over the track's dates. Null when nothing selected has a route. The
 * pointer stays under its size (`routeFrom`); a ship id too long for it gives none.
 */
export function routeHere(selected: string | null | undefined, tracks: ReadonlyMap<string, Pick<Track, "from_s" | "to_s">>): RouteRef | null {
  if (!selected) return null;
  const tr = tracks.get(selected);
  if (!tr || !Number.isFinite(tr.from_s) || !Number.isFinite(tr.to_s) || !(tr.to_s > tr.from_s)) return null;
  return routeFrom({ ship: selected, from_s: Math.round(tr.from_s), to_s: Math.round(tr.to_s) });
}

/**
 * How a route goes when its card is sent outside the campaign (TL7, design section 4): the campaign's own flight goes
 * as a clip of its one log (made at sending, as the world clip is); a flight held from a pack (the History of
 * spaceflight) goes as the pack named as needed, never copied; a route that is neither cannot go, and says why.
 * `log` is the kernel's `flight_log` for the ship (a pack's flight is not in the record, so it has no pieces there);
 * `pack` is the pack in force whose logs the chart holds, if any.
 */
export function routeForSending(
  route: RouteRef,
  log: unknown,
  pack: { id: string; version: string } | null,
): { flight: import("./postcard.ts").FlightClip } | { pack: { id: string; version: string } } | { why: string } {
  const flight = flightClipFrom(log);
  if (flight && flight.construct === route.ship) return { flight };
  if (pack) return { pack };
  return { why: `Its route (${route.ship}) is in neither this campaign's record nor a pack, so it cannot go with the card. Take the route off, or save the card instead.` };
}

/** A carried flight's events over a route's dates (TL7): the back of a sent card lists them with no kernel to ask. */
export function flightEvents(f: Pick<import("./postcard.ts").FlightClip, "events">, from_s: number, to_s: number): RideEvent[] {
  return f.events
    .filter((e) => e.at_s >= from_s && e.at_s <= to_s)
    .map((e) => ({ at_s: e.at_s, kind: e.kind, words: "", mark: e.mark ?? "" }))
    .sort((a, b) => a.at_s - b.at_s);
}
