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
  "plan_route", "log_flight", "flight_log", "solve_flight", "can_fly", "places_for", "commit_flight", "change_flight", "plan_dive",
  "flight_now", "flight_figures", "ships_at", "flight_track", "ship_at_world", "jump_map", "window_view", "plan_voyage",
  "mount_construct", "release_construct", "line_construct", "point_construct", "transfer_propellant", "craft_limits", "destroy_craft", "amend_break", "doors_of", "ask_door",
]);

/**
 * Fields that are always dates (universe seconds at the kernel) wherever they sit in a flight request: an orbit's
 * epoch, a course's departure and arrival, a stop's planned time, a computer offer's leaving time and its "be there by".
 */
const ALWAYS_DATES: ReadonlySet<string> = new Set(["epoch_s", "arrive_s", "depart_s", "planned_at_s", "where_at", "when_s", "t0_s", "leaves_s", "by_s"]);
/**
 * Fields that are dates only at the top of a request, of its log `piece`, of its log `event` and of each committed
 * flight leg (`commit_flight`'s `legs`, pieces as `plan_voyage` gives them). Deeper down the same
 * names count from a departure (a course's burns, hazards and slingshot pass, a computer strip's spans), so they are
 * left as they are (the kernel's own types say which: a log's dates are whole i64, a course's offsets are doubles).
 */
const SCOPED_DATES: ReadonlySet<string> = new Set(["at_s", "from_s", "to_s", "through_s"]);
const DATED_PARTS: ReadonlySet<string> = new Set(["piece", "event", "legs"]);

const TWO_53 = 2 ** 53;

/** `v` sits under `key`; `top` says its object is the request itself or one of its dated parts. */
function mapOut(v: unknown, key: string, top: boolean): unknown {
  if (Array.isArray(v)) return v.map((x) => mapOut(x, key, top));
  if (v && typeof v === "object") {
    const dated = top && DATED_PARTS.has(key);
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mapOut(x, k, dated)]));
  }
  if (typeof v !== "number" || !Number.isFinite(v)) return v;
  return ALWAYS_DATES.has(key) || (top && SCOPED_DATES.has(key)) ? fromPresent(v) : v;
}

function mapIn(v: unknown): unknown {
  // A bare date in a list (a track's `gaps`).
  if (typeof v === "bigint") return sincePresent(v);
  if (Array.isArray(v)) return v.map(mapIn);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mapInAt(x, k)]));
  return v;
}

function mapInAt(v: unknown, key: string): unknown {
  // A date the kernel keeps as a double (a planner's departure): read as a difference, to the double's grain there.
  // An offset from a departure is far below 2^53 and is left alone.
  if (typeof v === "number") return key.endsWith("_s") && Math.abs(v) >= TWO_53 ? v - Number(PRESENT_S) : v;
  return mapIn(v);
}

/** Does this request cross the flight door (a flight op that names no fixture)? */
export function crossesFlightDoor(request: unknown): boolean {
  const r = request as { op?: unknown; fixture?: unknown } | null;
  return typeof r?.op === "string" && FLIGHT_OPS.has(r.op) && r.fixture === undefined;
}

/** A flight request's dates, seconds from the present, as universe seconds. */
export const flightRequestOut = (request: unknown): unknown =>
  Object.fromEntries(Object.entries(request as Record<string, unknown>).map(([k, x]) => [k, mapOut(x, k, true)]));

/**
 * A flight write carried by an intent (`send_intent` with a `write` intent, the one intent system) crosses the same
 * flight door as the op sent bare: the intent stays in the screen's terms (seconds from the present, as it is logged
 * and replayed) and its ask and date leave as universe seconds. A player's screen carries the same intent inside
 * `replay`, and it crosses there too: left alone, its flights were dated from the Big Bang on every player's machine,
 * so a ship on its way was drawn as one long arrived. Null for any other request.
 */
export function flightIntentOut(request: unknown): unknown {
  const r = request as { op?: unknown; request?: unknown; intent?: { kind?: unknown; op?: unknown; ask?: unknown } } | null;
  if (r?.op === "replay") {
    const carried = flightIntentOut(r.request);
    return carried ? { ...r, request: carried } : null;
  }
  const i = r?.intent;
  if (r?.op !== "send_intent" || i?.kind !== "write" || typeof i.op !== "string" || typeof i.ask !== "object" || i.ask === null) return null;
  const bare = { op: i.op, ...(i.ask as Record<string, unknown>) };
  if (!crossesFlightDoor(bare)) return null;
  const { op: _op, ...ask } = flightRequestOut(bare) as Record<string, unknown>;
  return { ...r, intent: { ...i, ask }, ...(ask.at_s !== undefined ? { at_s: ask.at_s } : {}) };
}

/** A flight reply's dates (exact bigints, or doubles past 2^53) as seconds from the present. */
export const flightReplyIn = (reply: unknown): unknown => mapIn(reply);
