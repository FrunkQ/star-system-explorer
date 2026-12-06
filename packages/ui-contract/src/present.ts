// The universe's present, the one zero point every date on the screens is read against (time design section 4,
// ruling 12A.1). Stated once, in base-cosmology's `present_s`, and read from there; never typed. For a universe whose
// home is the real Sol it is J2000.0 TT, so the Solar System's calendar, the Sol today pack's dates and every
// generated system's present all meet here.
import cosmology from "../../../packs/base-cosmology/pack.json" with { type: "json" };
import { presentSecond } from "./clock.ts";

const present = presentSecond([cosmology]);
if (present === null) throw new Error("base-cosmology states no present_s");

/** The universe's present: whole seconds from the origin (base-cosmology `present_s`). */
export const PRESENT_S: bigint = present;

/** Seconds from the universe's present to a date, as a plain number: exact while under 2^53 s (285 million years). */
export const sincePresent = (at_s: bigint): number => Number(at_s - PRESENT_S);

/** The date a number of seconds from the universe's present names (a calendar's epoch, a pack's dates). */
export const fromPresent = (s: number | bigint): bigint => PRESENT_S + (typeof s === "bigint" ? s : BigInt(Math.round(s)));

/**
 * The flight and navigation door (TP2). The screens' flight code counts plain numbers of seconds from the universe's
 * present (exact doubles); the kernel counts universe seconds (whole i64 from the origin). These ops cross between the
 * two here, in one place: a request's dates go out as exact universe seconds, and a reply's come back as seconds from
 * the present. A fixture keeps its own clock and is passed as it is.
 */
export const FLIGHT_OPS: ReadonlySet<string> = new Set([
  "plan_route", "log_flight", "flight_log", "solve_flight", "can_fly", "places_for", "commit_flight", "change_flight",
  "flight_now", "flight_figures", "ships_at", "flight_track", "ship_at_world", "jump_map", "window_view", "plan_voyage",
]);

/** The date fields of a flight request (a log's pieces, events, stops and elements included); durations are never here. */
const DATE_KEYS: ReadonlySet<string> = new Set(["at_s", "from_s", "to_s", "epoch_s", "arrive_s", "depart_s", "planned_at_s", "where_at", "when_s", "t0_s"]);

const TWO_53 = 2 ** 53;

function mapDates(v: unknown, out: boolean, key: string): unknown {
  if (Array.isArray(v)) return v.map((x) => mapDates(x, out, key));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mapDates(x, out, k)]));
  if (out) return typeof v === "number" && DATE_KEYS.has(key) && Number.isFinite(v) ? fromPresent(v) : v;
  if (typeof v === "bigint") return sincePresent(v);
  // A date the kernel keeps as a double (a planner's departure): read as a difference, to the double's grain there.
  return typeof v === "number" && key.endsWith("_s") && Math.abs(v) >= TWO_53 ? v - Number(PRESENT_S) : v;
}

/** Does this request cross the flight door (a flight op that names no fixture)? */
export function crossesFlightDoor(request: unknown): boolean {
  const r = request as { op?: unknown; fixture?: unknown } | null;
  return typeof r?.op === "string" && FLIGHT_OPS.has(r.op) && r.fixture === undefined;
}

/** A flight request's dates, seconds from the present, as universe seconds. */
export const flightRequestOut = (request: unknown): unknown => mapDates(request, true, "");

/** A flight reply's dates (exact bigints, or doubles past 2^53) as seconds from the present. */
export const flightReplyIn = (reply: unknown): unknown => mapDates(reply, false, "");
