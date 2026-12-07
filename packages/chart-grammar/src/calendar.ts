// Human time on the ruler (U11): a campaign calendar, dates in words, ticks
// that switch from billions of years to hours as the ruler zooms, and the
// zoom window itself. Pure functions, no DOM. Times are the ruler's years (the
// viewed star's age), or universe seconds as bigints (exact); a calendar counts days and years
// from its own epoch, so "Year 1, day 1" is where the campaign's calendar
// starts, not the Big Bang. Presentation only: the kernel's time is seconds,
// and positions at a time come from the kernel.
import { formatYears, niceStep, type Tick } from "./ruler.ts";
import { PRESENT_S, clockYears, constant, sayNumber } from "../../ui-contract/src/index.ts";

/** Seconds in the workspace's year (the Julian year, as the kernel's YEAR_S). */
export const YEAR_S = constant("yr_julian");
export const DAY_S = constant("day");

export interface Calendar {
  id: string;
  label: string;
  /** Where day 1 of the first year falls, on the ruler's years (the viewed star's age). */
  epoch_yr: number;
  /**
   * The same as a universe second (the session clock's axis, TP2), when known: a date given in seconds is then counted
   * from it exactly, so a jump of 14 days lands on the same minute at any age.
   */
  epoch_s?: bigint;
  /** The number of the epoch's year (a pack's, e.g. 1105 for the Imperial calendar); 1 by default. */
  epoch_year?: number;
  /** Length of a day and of a year (in days), in this calendar. */
  day_s: number;
  year_days: number;
  /** Optional months, in order; their days should sum to year_days (the remainder runs into the last). */
  months?: { name: string; days: number }[];
  /** Optional long years: a year whose number divides by `every` has a day more (added to month `leap_month`, from 0), except those dividing by `except_every` unless they divide by `but_every` (the Gregorian rule is 4, 100, 400). */
  leap?: { every: number; except_every?: number; but_every?: number };
  leap_month?: number;
  /** A calendar that counts a number, not days (a stardate): `units_per_year` units a year from `epoch_year` at the epoch, to `digits` places by `{value}`. */
  ratio?: { units_per_year: number; digits?: number };
  /**
   * Optional date format. Placeholders: {year}, {day} (day of the year, from
   * 1), {day:03} (zero-padded to 3), {month}, {mday} or {d} (day of the
   * month), {hh}, {mm}. Default "Year {year}, day {day}" or "{mday} {month}, year {year}".
   */
  format?: string;
}

/** The calendar used when no pack gives one: Earth days and Julian years, counted from the campaign's start. */
export function defaultCalendar(epoch_yr: number): Calendar {
  return { id: "sse.calendar.standard", label: "Standard (days and years from the campaign's start)", epoch_yr, day_s: DAY_S, year_days: 365.25 };
}

/**
 * The default calendar from the campaign's start, a universe second (TP2). The ruler's years are the viewed star's age,
 * so its epoch in years is read against the star's birth second.
 */
export function defaultCalendarAt(epoch_s: bigint, birth_s: bigint | null = null): Calendar {
  return { ...defaultCalendar(clockYears(epoch_s - (birth_s ?? PRESENT_S))), epoch_s };
}

/**
 * A pack's calendar as the kernel serves it (`provides.other.calendar`), for the ruler. Its epoch counts seconds from
 * the universe's present (as every pack date does, TP2); the ruler's years are the viewed star's age, read against its
 * birth second (`birth_s`; the present when not known).
 */
export function fromPackCalendar(pc: { name: string; epoch_s: number; epoch_year?: number; day_s: number; year_days: number; months?: { name: string; days: number }[]; leap?: Calendar["leap"]; leap_month?: number; ratio?: Calendar["ratio"]; format: string }, birth_s: bigint | null = null): Calendar {
  const exact = PRESENT_S + BigInt(Math.round(pc.epoch_s));
  return { id: `pack.calendar.${pc.name}`, label: pc.name, epoch_yr: clockYears(exact - (birth_s ?? PRESENT_S)), epoch_s: exact, ...(pc.epoch_year !== undefined ? { epoch_year: pc.epoch_year } : {}), day_s: pc.day_s, year_days: pc.year_days, ...(pc.months?.length ? { months: pc.months } : {}), ...(pc.leap ? { leap: pc.leap, leap_month: pc.leap_month ?? 1 } : {}), ...(pc.ratio ? { ratio: pc.ratio } : {}), format: pc.format };
}

/** Problems with a calendar document, as sentences; empty when usable. */
export function checkCalendar(c: unknown): string[] {
  const d = c as Partial<Calendar> | null;
  if (!d || typeof d !== "object") return ["not a calendar"];
  const out: string[] = [];
  if (!Number.isFinite(d.epoch_yr)) out.push("epoch_yr must be a number of years");
  if (!(Number(d.day_s) > 0)) out.push("day_s must be positive");
  if (!(Number(d.year_days) >= 1)) out.push("year_days must be at least 1");
  if (d.months !== undefined) {
    if (!Array.isArray(d.months) || !d.months.length || d.months.some((m) => !m || typeof m.name !== "string" || !(m.days > 0))) out.push("months must each have a name and a positive number of days");
  }
  return out;
}

const dayYr = (c: Calendar) => c.day_s / YEAR_S;
const yearYr = (c: Calendar) => (c.day_s * c.year_days) / YEAR_S;

export interface DateParts {
  /** Calendar year: 1 is the epoch's year; years before it are 0, -1, ... */
  year: number;
  /** Day of the year, from 1. */
  day: number;
  month?: string;
  mday?: number;
  hh: number;
  mm: number;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;
/** Whether calendar year `year` (its own number) is long under the calendar's leap rule. */
function isLong(c: Calendar, year: number): boolean {
  const l = c.leap;
  if (!l || !(l.every > 0)) return false;
  const div = (n: number | undefined) => n !== undefined && n > 0 && mod(year, n) === 0;
  return div(l.every) && !(div(l.except_every) && !div(l.but_every));
}

/**
 * Whole days since the epoch as a year offset and a day index within it, under the leap rule: whole cycles of the rule
 * (400 years for the Gregorian) are taken off first, so a date far from the epoch costs no more than one near it.
 */
function yearAndDay(c: Calendar, days: number): { years: number; dayIndex: number } {
  const base = c.epoch_year ?? 1;
  const cycle = c.leap!.but_every ?? c.leap!.except_every ?? c.leap!.every;
  let cycleDays = 0;
  for (let k = 0; k < cycle; k++) cycleDays += c.year_days + (isLong(c, base + k) ? 1 : 0);
  const cycles = Math.floor(days / cycleDays);
  let left = days - cycles * cycleDays;
  let years = cycles * cycle;
  for (;;) {
    const len = c.year_days + (isLong(c, base + years) ? 1 : 0);
    if (left < len) break;
    left -= len;
    years++;
  }
  return { years, dayIndex: left };
}

/**
 * Whole minutes from the calendar's start. A time in whole seconds (`bigint`, the session clock's axis) is counted
 * exactly from `epoch_s`; a time in years carries about 30 s at 14 Gyr, so rounding it to the minute is honest and
 * stops 11:59 for noon.
 */
function minutesFrom(at: number | bigint, c: Calendar): number {
  if (typeof at === "bigint") {
    const from = c.epoch_s ?? BigInt(Math.round(c.epoch_yr * YEAR_S));
    const d = at - from;
    // To the nearest minute, as a time in years is: the ruler and the clock read the same minute.
    const m = d >= 0n ? (d + 30n) / 60n : -((-d + 29n) / 60n);
    return Number(m);
  }
  return Math.round(((at - c.epoch_yr) * YEAR_S) / 60);
}

/** A time as calendar parts: years (good to about 30 s at 14 Gyr), or whole seconds on the session clock's axis (exact). */
export function dateParts(at: number | bigint, c: Calendar): DateParts {
  const totalMin = minutesFrom(at, c);
  const perDay = c.day_s / 60;
  const dayPos = totalMin / perDay;
  let years: number, dayIndex: number, minutes: number;
  if (c.leap && Number.isInteger(c.year_days)) {
    const whole = Math.floor(dayPos + 1e-9);
    ({ years, dayIndex } = yearAndDay(c, whole));
    minutes = Math.min(Math.max(0, Math.round((dayPos - whole) * perDay)), Math.floor(perDay) - 1);
  } else {
    years = Math.floor(dayPos / c.year_days + 1e-12);
    const intoYear = dayPos - years * c.year_days;
    dayIndex = Math.min(Math.floor(intoYear + 1e-9), Math.ceil(c.year_days) - 1);
    minutes = Math.min(Math.max(0, Math.round((intoYear - dayIndex) * perDay)), Math.floor(perDay) - 1);
  }
  const year = years + (c.epoch_year ?? 1);
  const p: DateParts = { year, day: dayIndex + 1, hh: Math.floor(minutes / 60), mm: minutes % 60 };
  if (c.months?.length) {
    const long = isLong(c, year);
    let left = dayIndex;
    for (let i = 0; i < c.months.length; i++) {
      const m = c.months[i]!;
      const days = m.days + (long && i === (c.leap_month ?? 1) ? 1 : 0);
      if (left < days || i === c.months.length - 1) {
        p.month = m.name;
        p.mday = left + 1;
        break;
      }
      left -= days;
    }
  }
  return p;
}

/** A date in words, in the calendar's format. With `time`, the hour too. */
export function dateWords(at: number | bigint, c: Calendar, time = false): string {
  const p = dateParts(at, c);
  const fmt = c.format ?? (p.month ? "{mday} {month}, year {year}" : "Year {year}, day {day}");
  const pad = (n: number, w: number) => String(n).padStart(w, "0");
  const s = fmt.replace(/\{(\w+)(?::0(\d))?\}/g, (_, k: string, w?: string) => {
    if (k === "value" && c.ratio) return sayNumber((c.epoch_year ?? 1) + ((minutesFrom(at, c) * 60) / (c.day_s * c.year_days)) * c.ratio.units_per_year, 3, { decimals: c.ratio.digits ?? 0, ungrouped: true });
    const v = k === "year" ? p.year : k === "day" ? p.day : k === "mday" || k === "d" ? (p.mday ?? p.day) : k === "month" ? (p.month ?? "") : k === "hh" ? p.hh : k === "mm" ? p.mm : `{${k}}`;
    return typeof v === "number" && w ? pad(v, Number(w)) : String(v);
  });
  return time && !/\{hh\}/.test(fmt) ? `${s}, ${pad(p.hh, 2)}:${pad(p.mm, 2)}` : s;
}

/**
 * The ruler's readout for a time, choosing the right register for the span
 * on screen: deep time ("4.61 Gyr") when the window spans more than 10,000
 * years, a date otherwise, with the hour when the window is under 30 days.
 */
export function timeWords(yr: number, c: Calendar, span_yr: number, at_s?: bigint): string {
  if (span_yr > 10_000) return formatYears(yr);
  // A date read from whole seconds when the caller has them (TP3): exact at any age.
  return dateWords(at_s ?? yr, c, span_yr < 30 * dayYr(c));
}

/** A length of time in plain words: "3 days", "6 hours", "2.5 years", "40 Myr". */
export function spanWords(yr: number, c: Calendar = defaultCalendar(0)): string {
  const a = Math.abs(yr);
  const n = (v: number, one: string, many: string) => {
    const r = v >= 10 ? Math.round(v) : Math.round(v * 10) / 10;
    return `${sayNumber(r, 0, { upTo: 1 })} ${r === 1 ? one : many}`;
  };
  if (a >= 1e4) return formatYears(yr);
  if (a >= yearYr(c) * 0.999) return n(a / yearYr(c), "year", "years");
  if (a >= dayYr(c) * 0.999) return n(a / dayYr(c), "day", "days");
  if (a * YEAR_S >= 3600 * 0.999) return n((a * YEAR_S) / 3600, "hour", "hours");
  return n((a * YEAR_S) / 60, "minute", "minutes");
}

/** Steps for stepping and playing, from an hour to a million years, in years of the workspace. */
export function steps(c: Calendar): { id: string; label: string; yr: number }[] {
  const d = dayYr(c);
  const y = yearYr(c);
  const month = c.months?.length ? y / c.months.length : y / 12;
  return [
    { id: "hour", label: "hour", yr: (3600 / c.day_s) * d },
    { id: "day", label: "day", yr: d },
    { id: "week", label: "week", yr: 7 * d },
    { id: "month", label: "month", yr: month },
    { id: "year", label: "year", yr: y },
    { id: "century", label: "century", yr: 100 * y },
    { id: "kyr", label: "1,000 years", yr: 1e3 },
    { id: "myr", label: "million years", yr: 1e6 },
  ];
}

/**
 * Ticks for a window of the ruler. Over 10,000 years: the deep-time ticks.
 * Under that, calendar units: years, months (or a twelfth of the year),
 * weeks, days, hours, labelled as dates.
 */
export function calendarTicks(from: number, to: number, c: Calendar, count = 10): Tick[] {
  const span = to - from;
  if (span > 10_000 || span <= 0) {
    const step = niceStep(span || 1, count);
    const out: Tick[] = [];
    for (let i = Math.ceil(from / step); i * step <= to + step * 1e-9; i++) {
      const at = i * step;
      out.push(i % 2 === 0 ? { at, major: true, label: formatYears(at) } : { at, major: false });
    }
    return out;
  }
  const d = dayYr(c);
  const y = yearYr(c);
  const units = [
    { yr: (3600 / c.day_s) * d, label: (t: number) => { const p = dateParts(t, c); return `${String(p.hh).padStart(2, "0")}:${String(p.mm).padStart(2, "0")}`; } },
    { yr: (6 * 3600 / c.day_s) * d, label: (t: number) => { const p = dateParts(t, c); return `${String(p.hh).padStart(2, "0")}:00`; } },
    { yr: d, label: (t: number) => dateWords(t, c) },
    { yr: 7 * d, label: (t: number) => dateWords(t, c) },
    { yr: y / 12, label: (t: number) => dateWords(t, c) },
    { yr: y, label: (t: number) => `Year ${dateParts(t, c).year}` },
    ...[10, 100, 1000].map((k) => ({ yr: k * y, label: (t: number) => `Year ${sayNumber(dateParts(t, c).year, 0, { decimals: 0 })}` })),
  ];
  const unit = units.find((u) => span / u.yr <= count) ?? units[units.length - 1]!;
  // Ticks sit on the calendar's grid (counted from its epoch), so "day 3" is a real day boundary.
  const first = Math.ceil((from - c.epoch_yr) / unit.yr - 1e-9);
  const out: Tick[] = [];
  for (let i = first; c.epoch_yr + i * unit.yr <= to + unit.yr * 1e-9 && out.length < 400; i++) {
    const at = c.epoch_yr + i * unit.yr;
    out.push(i % 2 === 0 ? { at, major: true, label: unit.label(at) } : { at, major: false });
  }
  return out;
}

export interface RulerWindow {
  from: number;
  to: number;
}

/**
 * Zoom the window by `factor` (under 1 zooms in) about `about`, kept inside
 * `bounds` and no narrower than `min_span` (an hour by default; f64 years at
 * billions carry about 30 s, so an hour is the finest honest window).
 */
export function zoom(w: RulerWindow, factor: number, about: number, bounds: RulerWindow, min_span = 1 / (24 * 365.25)): RulerWindow {
  const full = bounds.to - bounds.from;
  const span = Math.min(full, Math.max(min_span, (w.to - w.from) * factor));
  const f = (about - w.from) / Math.max(1e-300, w.to - w.from);
  let from = about - f * span;
  from = Math.min(Math.max(bounds.from, from), bounds.to - span);
  return { from, to: from + span };
}

/** A window of `span` centred on `at`, inside `bounds`. */
export function around(at: number, span: number, bounds: RulerWindow): RulerWindow {
  return zoom({ from: at - span / 2, to: at + span / 2 }, 1, at, bounds, span);
}

/**
 * A window part way (k from 0 to 1) between two windows, for the ruler's
 * glide. The span changes on a log scale (a glide from 14 Gyr to a day reads
 * as a steady zoom, not a jump at the end), about the point that sits at the
 * same place in both windows; a pan with no zoom moves linearly.
 */
export function between(a: RulerWindow, b: RulerWindow, k: number): RulerWindow {
  const sa = a.to - a.from;
  const sb = b.to - b.from;
  if (k <= 0) return a;
  if (k >= 1) return b;
  if (Math.abs(sa - sb) <= Math.max(sa, sb) * 1e-9) {
    const from = a.from + (b.from - a.from) * k;
    return { from, to: from + sa };
  }
  const span = Math.exp(Math.log(sa) + (Math.log(sb) - Math.log(sa)) * k);
  const f = (b.from - a.from) / (sa - sb);
  const p = a.from + f * sa;
  const from = p - f * span;
  return { from, to: from + span };
}
