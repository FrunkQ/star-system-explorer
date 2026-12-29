// The two clocks on the screen, and what each counts from (Alex, 28 Dec 2026: "dates are arbitrary, the birth of a star
// is not, and separate. The UI needs to provide that context"). A date is a convention: it counts from wherever its
// calendar says. A star's age counts from a real event, its birth, and two stars' ages have nothing to do with each
// other. A bare "4.57 Gyr" beside a date read as one more date, so every screen that shows a system's age says it
// through `ageClock`, and the time bar and the clock say what their date counts from through `dateFrom`.
// Times above a system count from the Big Bang and say so where they are drawn. Pure functions, no DOM.
import { formatYears, ticks, type Tick } from "./ruler.ts";
import { YEAR_S, timeWords, type Calendar, type RulerWindow } from "./calendar.ts";
import { PRESENT_S, sayNumber, STAR_KINDS_SHOWN } from "../../ui-contract/src/index.ts";

/** Whose age it is: the stars the scene draws (their names), where the screen has them. */
export interface AgeOf {
  stars: readonly string[];
}

/** The stars of a scene, for `ageClock`. */
export const starsOf = (scene: { subjects: readonly { kind: string; label: string }[] }): AgeOf => ({ stars: scene.subjects.filter((s) => STAR_KINDS_SHOWN.includes(s.kind)).map((s) => s.label) });

export interface ClockWords {
  /** "Star age", or "System age" where several stars share it. */
  name: string;
  /** "Star age 4.57 Gyr". */
  words: string;
  /** What it counts from: "since the Sun formed". */
  since: string;
  /** Whose: "The Sun", "Its star", "Its stars". */
  who: string;
}

/** A star's name inside a sentence: "the Sun", "Tau Ceti". */
const starName = (label: string): string => (label === "Sun" ? "the Sun" : label);
const upper = (s: string): string => s[0]!.toUpperCase() + s.slice(1);

/** A system's age in words: whose clock it is, how much, and what it counts from. */
export function ageClock(yr: number, of: AgeOf = { stars: [""] }): ClockWords {
  const one = of.stars.length === 1;
  const name = one ? "Star age" : "System age";
  const star = one && of.stars[0] && of.stars[0] !== "Star" ? starName(of.stars[0]) : "its star";
  const who = of.stars.length > 1 ? "its stars" : star;
  return { name, words: `${name} ${formatYears(yr)}`, since: `since ${who} formed`, who: upper(who) };
}

/** The same inside a sentence: "star age 4.57 Gyr". */
export const ageWords = (yr: number, of?: AgeOf): string => {
  const w = ageClock(yr, of).words;
  return w[0]!.toLowerCase() + w.slice(1);
};

/** What a calendar's dates count from, or whose dates they are: "days from the campaign's start", "Imperial calendar". */
export function dateFrom(c: Calendar): string {
  if (c.id === "sse.calendar.standard") return "counted from the campaign's start";
  // How the calendar is reckoned ("read on TT") is its own note, not part of its name here.
  const name = c.label.replace(/\s*\([^)]*\)\s*$/, "") || c.label;
  return /calendar|stardate/i.test(name) ? name : `${name} calendar`;
}

/** How far from its calendar's start a time still leads as a date, years: the ruler's own bound for deep time. */
const DATED_YR = 10_000;

/**
 * Which clock leads the time bar (Alex, 28 Dec 2026: "current human scale time by default"): the date, on any window,
 * for a time within 10,000 years of the calendar's start, or on a window narrow enough to step through dates; past
 * that a date is a number of millions of years and the age leads. `date` says which.
 */
export function timeLead(yr: number, c: Calendar, span_yr: number, of?: AgeOf, at_s?: bigint): { lead: string; date: boolean } {
  const date = span_yr <= DATED_YR || Math.abs(yr - c.epoch_yr) <= DATED_YR;
  return { lead: date ? timeWords(yr, c, Math.min(span_yr, DATED_YR), at_s) : ageClock(yr, of).words, date };
}

/** The universe's age in words, `yr` years after the Big Bang. */
export const universeWords = (yr: number): string => `Universe age ${formatYears(yr)}`;

/** How many times the universe's present age the line may run to: past it a star's death is said in words, off the end. */
const LINE_MOST = 10;

/**
 * The ruler's widest window, on its own years (the star's age, so the Big Bang falls below 0): from the Big Bang to the
 * universe's present, to the latest time looked at, or a little past the last star's death, whichever is latest. A small
 * red star lives for trillions of years, on a line where the universe so far would be a hair: the line then stops at ten
 * times the universe's present age, and the star's life runs off its end.
 */
export function universeWindow(bigBang: number, latest: number, deaths: readonly (number | null)[] = []): RulerWindow {
  const today = Number(PRESENT_S) / YEAR_S;
  const last = Math.max(0, ...deaths.map((d) => (d === null ? 0 : d - bigBang)));
  return { from: bigBang, to: Math.max(bigBang + today, latest, bigBang + Math.min(last * 1.04, today * LINE_MOST)) };
}

/** A life in words: past a thousand billion years, in trillions. */
const longYears = (yr: number): string => (yr >= 1e12 ? `${sayNumber(yr / 1e12, 2)} trillion years` : formatYears(yr));

/** A star's death in words from the time looked at: "Sun dies in 7.8 Gyr", "Sirius B died 120 Myr ago". */
export function deathWords(label: string, at_yr: number, now: number): string {
  const d = at_yr - now;
  const who = upper(starName(label));
  return d >= 0 ? `${who} dies in ${longYears(d)}` : `${who} died ${longYears(-d)} ago`;
}

/** The start of the line in words: when the star formed, and how long its worlds took to settle where that is known. */
export function bornWords(who: string, bigBang: number, settled_yr: number | null | undefined): string {
  return `${who} formed ${formatYears(-bigBang)} after the Big Bang${settled_yr ? `, its worlds settled ${formatYears(settled_yr)} later` : ""}`;
}

/** Its ticks: round ages of the universe, placed on the ruler's years. */
export function universeTicks(w: RulerWindow, bigBang: number, count: number): Tick[] {
  return ticks(w.from - bigBang, w.to - bigBang, count).map((t) => ({ ...t, at: t.at + bigBang }));
}
