// The session's clock, `sse.clock/1` (time scales design section 9, package TP3).
//
// One object holds every time the screens keep: the campaign's now, the time being looked at, where the campaign's
// calendar starts, how fast time is passing and how play is paced. Every date in it is a whole number of seconds
// (`bigint`), never years in a double (design section 5): a double of years resolves only about 30 s at a star's
// age, so a jump of exactly 14 days could land a minute out.
//
// The axis (TP3's first part): seconds since the viewed system's star was born, the axis the screens have always
// counted their years on. The universe second a screen draws is the system's birth second plus this (`universeSecond`,
// the same mapping as sky-clock.ts `drawnSecond`). TP2 puts every system on the one universe axis; this object's
// fields keep their meaning and only the anchor moves.
//
// Years are a display only: `clockYears` reads them, and nothing writes the clock in years except the hand-overs
// still marked TP3 (the ruler, the Play desk's clock and the players' copy), each through `fromYears`.
import { YEAR_S, yearsToSeconds } from "./intent.ts";

export const CLOCK_SCHEMA = "sse.clock/1";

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

/** The universe second drawn for a clock date: the viewed system's birth second plus the date. */
export function universeSecond(birth_s: bigint | null | undefined, s: bigint): bigint {
  return (birth_s ?? 0n) + s;
}

/** Look at another time; the campaign's now stays. */
export function lookAt(c: SessionClock, view_s: bigint): SessionClock {
  return { ...c, view_s };
}

/** Move the campaign's now to a date ("Make this now"); what is being looked at stays. */
export function makeNow(c: SessionClock, now_s: bigint): SessionClock {
  return { ...c, now_s };
}

/** Move the campaign's now by a span and look at it there (a step, a jump or a tick of Run on the Play desk's clock). */
export function stepBy(c: SessionClock, span_s: bigint): SessionClock {
  const now_s = c.now_s + span_s;
  return { ...c, now_s, view_s: now_s };
}

/** Seconds of campaign time elapsed since the calendar's start. */
export const clockElapsed = (c: SessionClock): bigint => c.now_s - c.epoch_s;

/**
 * Re-anchor on another system's present (the chart switched systems): the calendar starts there, the time elapsed in
 * the campaign is kept, and the view comes to the campaign's now.
 */
export function shiftTo(c: SessionClock, present_s: bigint): SessionClock {
  const now_s = present_s + clockElapsed(c);
  return { ...c, epoch_s: present_s, now_s, view_s: now_s };
}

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

/**
 * The clock from a save. A save from before TP3 has no clock: its times were kept as years, and the caller hands
 * those over (`old`, in years, read where the save's year fields are counted) to be taken to the nearest second once.
 * A reopened clock is stopped: play is never kept.
 */
export function clockFromSave(saved: unknown, old: { view: number; now: number; epoch: number }): SessionClock {
  const k = saved as Partial<ClockSaved> | undefined;
  if (k && k.schema === CLOCK_SCHEMA && [k.now_s, k.view_s, k.epoch_s].every((x) => typeof x === "string" && DIGITS.test(x))) {
    const pace = PACES.includes(k.pace as Pace) ? (k.pace as Pace) : "free";
    return { schema: CLOCK_SCHEMA, now_s: BigInt(k.now_s!), view_s: BigInt(k.view_s!), epoch_s: BigInt(k.epoch_s!), rate: 0, pace };
  }
  return { schema: CLOCK_SCHEMA, view_s: fromYears(old.view), now_s: fromYears(old.now), epoch_s: fromYears(old.epoch), rate: 0, pace: "free" };
}

/**
 * What to tell the kernel when the campaign's now moved by `moved_s` (TP3b). The kernel keeps its own campaign now on
 * the universe axis and ages every system by its latest setting less its first (`sse-kernel/src/clock.rs`), so the
 * screens never send their own axis: they move the kernel's now by the same span. A kernel that has never been set
 * starts at the universe's present (`present_s`, base-cosmology), written first, so the span counts from there.
 */
export function campaignWrites(kernel_now_s: bigint | undefined, present_s: bigint, moved_s: bigint): bigint[] {
  if (moved_s === 0n) return [];
  return kernel_now_s === undefined ? [present_s, present_s + moved_s] : [kernel_now_s + moved_s];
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
