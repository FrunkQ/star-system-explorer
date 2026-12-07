// How long something takes, in words (FL1): one wording for every span the flight screens show, a course's time, a
// wait for a window, light delay, a stay, how long the stores last, the crew's age on a voyage. Before this there
// were seven formatters, and 800 days read "2.2 years" on one screen and "800 days" on the next.
import { sayNumber } from "./figures.ts";
import { constant } from "./sheet.ts";

const DAY_S = constant("day");
const YEAR_D = 365.25;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * A span of seconds in words: seconds, minutes, hours, days up to two years, then years to a tenth, whole years from a
 * hundred ("40 seconds", "12 min", "5 hours", "1 day", "259 days", "2.2 years", "340 years"). Never for a negative span.
 */
export function spanWords(s: number): string {
  if (!Number.isFinite(s)) return "never";
  const a = Math.max(0, s);
  if (a < 90) return plural(Math.round(a), "second");
  if (a < 90 * 60) return `${Math.round(a / 60)} min`;
  const d = a / DAY_S;
  if (d < 2) return plural(Math.max(1, Math.round(a / 3600)), "hour");
  if (d < 2 * YEAR_D) return plural(Math.round(d), "day");
  const y = d / YEAR_D;
  return `${sayNumber(y, 0, { decimals: y >= 100 ? 0 : 1 })} years`;
}

/** A span of days in words (the planner's legs and the stores count in days). */
export const daySpanWords = (days: number): string => spanWords(days * DAY_S);

/** A date counted from now: "now" within an hour, else "in 43 days" or "3 days ago". */
export function whenWords(at_s: number, now_s: number): string {
  const ds = at_s - now_s;
  if (Math.abs(ds) < 3600) return "now";
  return ds < 0 ? `${spanWords(-ds)} ago` : `in ${spanWords(ds)}`;
}
