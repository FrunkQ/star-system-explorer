// The session's clock, `sse.clock/2` (time scales design section 9, package TP3).
//
// One object holds every time the screens keep: the campaign's now, the time being looked at, where the campaign's
// calendar starts, how fast time is passing and how play is paced. Every date in it is a whole number of seconds
// (`bigint`), never years in a double (design section 5): a double of years resolves only about 30 s at a star's
// age, so a jump of exactly 14 days could land a minute out.
//
// The axis is the one universe axis (TP2, TP3c): whole seconds from the origin, the same seconds the kernel keeps.
// A star's age at a date is the date less the star's birth second (`ageYears`), read for display only; nothing is
// re-anchored when the chart moves to another system, because a date is a date.
//
// Years are a display only: `clockYears` reads a span in them, and `ageYears` a star's age.
import { YEAR_S, yearsToSeconds } from "./intent.ts";

// /2 (TP2): its seconds are universe seconds from the origin; /1 counted from the viewed star's birth, so a /1 save is not read.
export const CLOCK_SCHEMA = "sse.clock/2";

/** How play is paced (design section 9): run at the set rate, ease down for a coming mark, or stop at the next one. */
export type Pace = "free" | "catch" | "stop-at";
export const PACES: readonly Pace[] = ["free", "catch", "stop-at"];

export interface SessionClock {
  schema: typeof CLOCK_SCHEMA;
  /** The campaign's now: the date in the story, which players' screens follow. Viewing another time never moves it. */
  now_s: bigint;
  /** The time being looked at (the ruler's stroke); equals `now_s` unless the GM is looking elsewhere. */
  view_s: bigint;
  /** Where the campaign's calendar starts (day 1 of year 1): its present when the campaign opened. */
  epoch_s: bigint;
  /** Universe seconds per second of play; 0 is stopped. Presentation: the physics never slows down. */
  rate: number;
  pace: Pace;
}

/**
 * The campaign's clock as players' screens are told it: its now, where its calendar starts, and how fast it is running
 * (0 stopped). One small fact: each screen's own kernel says where everything is at that date. Seconds are digits.
 */
export interface TableClock {
  now_s: string;
  epoch_s: string;
  rate: number;
}

/** What to tell the table: its now, and its rate only while it is the campaign that runs, not the GM looking ahead. */
export function tableClock(c: SessionClock): TableClock {
  return { now_s: String(c.now_s), epoch_s: String(c.epoch_s), rate: c.view_s === c.now_s ? c.rate : 0 };
}

/** A told clock as a session clock, looked at where the campaign is; null when it cannot be read. */
export function clockTold(t: TableClock | null | undefined): SessionClock | null {
  if (!t || !/^-?\d+$/.test(t.now_s) || !/^-?\d+$/.test(t.epoch_s)) return null;
  const now_s = BigInt(t.now_s);
  return { schema: CLOCK_SCHEMA, now_s, view_s: now_s, epoch_s: BigInt(t.epoch_s), rate: Number.isFinite(t.rate) && t.rate > 0 ? t.rate : 0, pace: "free" };
}

/** A clock stopped at one date: the campaign opened there, is there, and is looked at there. */
export function clockStarting(s: bigint, pace: Pace = "free"): SessionClock {
  return { schema: CLOCK_SCHEMA, now_s: s, view_s: s, epoch_s: s, rate: 0, pace };
}

/** A date given in years (the ruler's hand-over, an old save), to the nearest whole second. */
export const fromYears = (yr: number): bigint => yearsToSeconds(yr);

/** Seconds as years, for display: whole years exactly, the rest to well under a second at any age. */
export function clockYears(s: bigint): number {
  const whole = s / YEAR_S;
  return Number(whole) + Number(s - whole * YEAR_S) / Number(YEAR_S);
}

/** A star's age at a date, in years, for display and for the year-reading views: the date less its birth second. */
export function ageYears(at_s: bigint, birth_s: bigint): number {
  return clockYears(at_s - birth_s);
}

/** The date a star reaches an age given in years (a ruler stroke, a bookmark): its birth second plus the age. */
export function atAge(birth_s: bigint, yr: number): bigint {
  return birth_s + fromYears(yr);
}

/** Look at another time; the campaign's now stays. */
export function lookAt(c: SessionClock, view_s: bigint): SessionClock {
  return { ...c, view_s };
}

/**
 * Planning ahead on the Play desk (one render engine design 17.5): the shuttle's three rates, slowest first, universe
 * seconds a second: about a day, a month and a year. A year a second is the most, and there is no way back past now.
 */
export const AHEAD_RATES: readonly [bigint, bigint, bigint] = [86_400n, 30n * 86_400n, YEAR_S];

/** Where a wind ahead has got to: from the time looked at, at the notch's rate for so many milliseconds. A time looked at
 * before the campaign's now starts from now: Play only looks ahead. */
export function lookAhead(c: Pick<SessionClock, "now_s" | "view_s">, notch: number, ms: number): bigint {
  const from = c.view_s > c.now_s ? c.view_s : c.now_s;
  const rate = notch > 0 ? AHEAD_RATES[Math.min(3, Math.round(notch)) - 1]! : 0n;
  return from + (rate * BigInt(Math.max(0, Math.round(ms)))) / 1000n;
}

/** Move the campaign's now to a date ("Make this now"); what is being looked at stays. */
export function makeNow(c: SessionClock, now_s: bigint): SessionClock {
  return { ...c, now_s };
}

/**
 * The same for a date handed over as the star's age in years. A year count is only good to a few seconds at these ages,
 * so when it is the date being looked at, that date's own second is taken: a second out, and a thing done now has not
 * happened yet at the date shown.
 */
export function makeNowAt(c: SessionClock, birth_s: bigint, yr: number): SessionClock {
  return makeNow(c, ageYears(c.view_s, birth_s) === yr ? c.view_s : atAge(birth_s, yr));
}

/** Move the campaign's now by a span and look at it there (a step, a jump or a tick of Run on the Play desk's clock). */
export function stepBy(c: SessionClock, span_s: bigint): SessionClock {
  const now_s = c.now_s + span_s;
  return { ...c, now_s, view_s: now_s };
}

/** Seconds of campaign time elapsed since the calendar's start. */
export const clockElapsed = (c: SessionClock): bigint => c.now_s - c.epoch_s;

/** A kept look-ahead moved the system on: the campaign opens again at that date. */
export function reopenAt(c: SessionClock, s: bigint): SessionClock {
  return { ...c, now_s: s, view_s: s, epoch_s: s };
}

export function clockRate(c: SessionClock, rate: number): SessionClock {
  return { ...c, rate: Number.isFinite(rate) && rate > 0 ? rate : 0 };
}

export function clockPace(c: SessionClock, pace: Pace): SessionClock {
  return { ...c, pace };
}

/** The clock as a save keeps it: seconds written as digits, so no JSON reader rounds them (TP4b). */
export interface ClockSaved {
  schema: typeof CLOCK_SCHEMA;
  now_s: string;
  view_s: string;
  epoch_s: string;
  pace: Pace;
}

export function clockSaved(c: SessionClock): ClockSaved {
  return { schema: CLOCK_SCHEMA, now_s: String(c.now_s), view_s: String(c.view_s), epoch_s: String(c.epoch_s), pace: c.pace };
}

const DIGITS = /^-?\d+$/;

/** The clock from a save, or null when it holds none (a fresh clock is given then). A reopened clock is stopped. */
export function clockFromSave(saved: unknown): SessionClock | null {
  const k = saved as Partial<ClockSaved> | undefined;
  if (!k || k.schema !== CLOCK_SCHEMA || ![k.now_s, k.view_s, k.epoch_s].every((x) => typeof x === "string" && DIGITS.test(x))) return null;
  const pace = PACES.includes(k.pace as Pace) ? (k.pace as Pace) : "free";
  return { schema: CLOCK_SCHEMA, now_s: BigInt(k.now_s!), view_s: BigInt(k.view_s!), epoch_s: BigInt(k.epoch_s!), rate: 0, pace };
}

/**
 * The universe's present to the second, as the stack's cosmology states it (`present_s`, ruling 12A.1): read, never
 * typed. A JSON reader holds it as a double; the stated number is a whole multiple of the double's step there, so it
 * reads exactly, and anything that is not a whole number is refused.
 */
export function presentSecond(packs: readonly unknown[]): bigint | null {
  for (const p of [...packs].reverse()) {
    const v = (p as { provides?: { other?: { cosmology?: { params?: { present_s?: unknown } } } } })?.provides?.other?.cosmology?.params?.present_s;
    if (typeof v === "bigint") return v;
    if (typeof v === "number" && Number.isInteger(v)) return BigInt(v);
    if (typeof v === "string" && DIGITS.test(v)) return BigInt(v);
  }
  return null;
}
