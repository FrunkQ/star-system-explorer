// The one epoch (RW17 part 2; time design section 4, TP2).
//
// Every screen date is a universe second: whole seconds from the origin, the session clock's own axis (clock.ts).
// A system the kernel holds reports the universe second it was born (`birth_s`); a star's age at a date is the date
// less that, read for display only. Plain numbers of seconds (pack dates, calendar epochs) count from the universe's
// present (present.ts), so they stay exact doubles.
// A real-sky system (base-sol) carries `time.j2000_from_present` on its star: how far J2000.0 TT lies from the
// universe's present (0 for a universe whose home is the real Sol). Its calendar and the date its door opens on are
// read from that fact, never typed again.
import leapDoc from "./leap-seconds.json" with { type: "json" };
import type { PackCalendar } from "./session.ts";
import type { OrbitPlaced } from "./orbits.ts";
import type { Workspace } from "./view.ts";
import { GREGORIAN } from "./calendar.ts";
import { ageYears, lookAt } from "./clock.ts";
import { PRESENT_S, sincePresent } from "./present.ts";

/** The fact on a real-sky system's star that anchors it in universe time (kernel `motion::ANCHOR_FIELD`). */
export const ANCHOR_FIELD = "time.j2000_from_present";

type Clocked = Pick<Workspace, "time" | "birth_s" | "setClock" | "setTime">;

/** The universe second in view: the session clock's `view_s` (a workspace with no clock: the universe's present). */
export function seenSecond(ws: Pick<Clocked, "time">): bigint {
  return ws.time?.view_s ?? PRESENT_S;
}

/**
 * A universe second as the kernel's weather counts days: from the universe's origin, not from the campaign's start. The
 * one sum every view asks by (FE3), so the storm seen from orbit is the storm on the ground.
 */
export const weatherDay = (at_s: bigint | number): number => Number(at_s) / GREGORIAN.day_s;

/** The universe second the campaign's calendar starts (day 1 of year 1). */
export function epochSecond(ws: Pick<Clocked, "time">): bigint {
  return ws.time?.epoch_s ?? PRESENT_S;
}

/** The campaign's now as seconds from the universe's present: the flight door's axis (present.ts). */
export function nowFromPresent(ws: Pick<Clocked, "time">): number {
  return sincePresent(ws.time?.now_s ?? PRESENT_S);
}

/** The date in view as seconds from the universe's present: the flight door's axis. */
export const seenFromPresent = (ws: Pick<Clocked, "time">): number => sincePresent(seenSecond(ws));

/** Look at a universe second: the clock moves there exactly, the campaign's now stays. */
export function lookAtSecond(ws: Pick<Clocked, "time" | "birth_s" | "setClock" | "setTime">, at_s: bigint): void {
  if (ws.time && ws.setClock) ws.setClock(lookAt(ws.time, at_s));
  else ws.setTime(ageYears(at_s, ws.birth_s ?? PRESENT_S));
}

/** A real-sky system's J2000.0 as a universe second, exact, from its facts as `resolved_system` gives them. */
export function anchorOf(facts: Record<string, Record<string, unknown>>): bigint | null {
  for (const row of Object.values(facts)) {
    const v = row[ANCHOR_FIELD];
    if (typeof v === "bigint") return PRESENT_S + v;
    if (typeof v === "number" && Number.isSafeInteger(v)) return PRESENT_S + BigInt(v);
    if (typeof v === "string" && /^-?\d+$/.test(v)) return PRESENT_S + BigInt(v);
  }
  return null;
}

/** Seconds in a day, as the calendar counts them. */
const DAY = BigInt(GREGORIAN.day_s);

/**
 * The everyday calendar for a real-sky system: Gregorian days from midnight starting J2000.0's day, counted on the
 * universe clock (TT), so its epoch is the anchor less half a day. The same days the Sol today pack's calendar counts.
 */
export function skyCalendar(j2000_s: bigint): PackCalendar {
  return { ...GREGORIAN, name: "Gregorian (read on TT)", epoch_s: Number(j2000_s - PRESENT_S - DAY / 2n) } as PackCalendar;
}

/** Unix milliseconds of 12:00 on 1 January 2000 UTC; J2000.0 is that moment on TT, which ran 64.184 s ahead. */
const NOON_2000_UNIX_MS = 946_728_000_000n;

/** TAI minus UTC, in seconds, at a moment of the device's clock (Unix ms), from the cited list. */
export function taiMinusUtc(unix_ms: number): number {
  let s = leapDoc.steps[0]!.tai_utc_s;
  for (const st of leapDoc.steps) if (unix_ms >= st.from_unix_ms) s = st.tai_utc_s;
  return s;
}

/**
 * A moment of the device's clock (UTC, Unix milliseconds) as a universe second (TT, whole, rounded down), for a
 * system whose J2000.0 is `j2000_s`. Counted in integers from J2000.0; only the device's own milliseconds enter.
 */
export function universeSecondOf(unix_ms: number, j2000_s: bigint): bigint {
  const ms = BigInt(Math.trunc(unix_ms)) + BigInt(taiMinusUtc(unix_ms) * 1000 + leapDoc.tt_minus_tai_ms) - NOON_2000_UNIX_MS;
  const whole = ms >= 0n ? ms / 1000n : -((-ms + 999n) / 1000n);
  return j2000_s + whole;
}

/** What the chart says about where the bodies were placed from (RW17): only when a body names a motion model. */
export function motionWord(bodies: readonly OrbitPlaced[]): { word: "measured" | "plausible" | "mixed"; text: string } | null {
  const named = bodies.filter((b) => b.motion && !b.motion.unused);
  if (!named.length) return null;
  const says = new Set(named.map((b) => b.at?.[0]?.motion ?? "plausible"));
  if (says.size === 1 && says.has("measured")) return { word: "measured", text: "As measured: the bodies follow their published motion series at this date." };
  if (says.size === 1) return { word: "plausible", text: "Plausible: this date is outside the published motion series, so the bodies follow orbits fitted at the series' edge." };
  return { word: "mixed", text: "Partly measured: some bodies follow their published motion series at this date; the rest follow orbits fitted at the series' edge." };
}
