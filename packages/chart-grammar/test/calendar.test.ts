// U11: the calendar and the zooming ruler's arithmetic.
import { test } from "node:test";
import assert from "node:assert/strict";
import { YEAR_S, around, calendarTicks, checkCalendar, dateParts, dateWords, defaultCalendar, spanWords, stepCount, steps, stepWords, timeWords, zoom, type Calendar } from "../src/calendar.ts";

const EPOCH = 4.61e9;
const cal = defaultCalendar(EPOCH);
const day = 86400 / YEAR_S;

test("dates count from the campaign's start, to the hour, even 4.6 billion years in", () => {
  assert.equal(dateWords(EPOCH, cal), "Year 1, day 1");
  assert.equal(dateWords(EPOCH + 2 * day + 0.5 * day, cal, true), "Year 1, day 3, 12:00");
  assert.equal(dateWords(EPOCH + 365.25 * day, cal), "Year 2, day 1");
  assert.equal(dateParts(EPOCH - day, cal).year, 0, "the day before the start is in year 0");
  assert.equal(dateWords(EPOCH + 40 * day + (14 / 24) * day, cal, true), "Year 1, day 41, 14:00");
});

test("a step can be any number of a unit, said in the unit's own words (issue 1282)", () => {
  const of = (id: string) => steps(cal).find((s) => s.id === id)!;
  assert.equal(stepWords(of("day"), 1), "one day");
  assert.equal(stepWords(of("month"), 6), "6 months");
  assert.equal(stepWords(of("century"), 2), "2 centuries");
  assert.equal(stepWords(of("kyr"), 1), "1,000 years");
  assert.equal(stepWords(of("kyr"), 3), "3,000 years");
  assert.equal(stepWords(of("myr"), 1), "one million years");
  assert.equal(stepWords(of("myr"), 2), "2 million years");
  assert.equal(stepWords(of("month"), 1.5), "1.5 months");
  // An empty box, nothing, or less than nothing steps by one: never a dead or a backwards button.
  assert.deepEqual([null, undefined, NaN, 0, -3, 6, 0.5].map(stepCount), [1, 1, 1, 1, 1, 6, 0.5]);
});

test("a pack calendar with months and a Traveller-style format", () => {
  const imperial: Calendar = { id: "t", label: "Imperial", epoch_yr: EPOCH, day_s: 86400, year_days: 365, format: "{day:03}-{year}" };
  assert.deepEqual(checkCalendar(imperial), []);
  assert.equal(dateWords(EPOCH + 4 * imperial.day_s / YEAR_S, imperial), "005-1");
  const months: Calendar = { id: "m", label: "Tarn", epoch_yr: EPOCH, day_s: 100_000, year_days: 300, months: [{ name: "Thaw", days: 100 }, { name: "Bloom", days: 100 }, { name: "Ice", days: 100 }] };
  assert.equal(dateWords(EPOCH + 150 * months.day_s / YEAR_S, months), "51 Bloom, year 1");
  assert.ok(checkCalendar({ epoch_yr: 0, day_s: 0, year_days: 1 }).length);
});

test("the readout and ticks change register with the window", () => {
  assert.equal(timeWords(EPOCH, cal, 1e9), "4.61 Gyr");
  assert.equal(timeWords(EPOCH + 3 * day, cal, 5 * day), "Year 1, day 4, 00:00");
  assert.equal(timeWords(EPOCH + 3 * day, cal, 400 * day), "Year 1, day 4");
  const deep = calendarTicks(0, 1e10, cal);
  assert.ok(deep.some((t) => t.label === "4 Gyr"));
  const days = calendarTicks(EPOCH, EPOCH + 8 * day, cal);
  assert.ok(days.length >= 8 && days.length <= 10, `${days.length} day ticks`);
  assert.equal(days[0]!.label, "Year 1, day 1");
  const hours = calendarTicks(EPOCH, EPOCH + 0.3 * day, cal);
  assert.ok(hours.some((t) => t.label === "06:00"));
  assert.equal(spanWords(3 * day), "3 days");
  assert.equal(spanWords(6 / 24 * day), "6 hours");
  assert.equal(spanWords(2.5), "2.5 years");
  assert.ok(steps(cal).find((s) => s.id === "day")!.yr === day);
});

test("zoom keeps the point under the pointer, stays inside the span, and stops at an hour", () => {
  const b = { from: 0, to: 1e10 };
  const w = zoom(b, 0.5, 5e9, b);
  assert.deepEqual(w, { from: 2.5e9, to: 7.5e9 });
  const edge = zoom(b, 0.5, 0, b);
  assert.equal(edge.from, 0);
  let z = b;
  for (let i = 0; i < 200; i++) z = zoom(z, 0.1, EPOCH, b);
  assert.ok(Math.abs((z.to - z.from) - 1 / (24 * 365.25)) < 3e-6, "no narrower than an hour");
  assert.ok(z.from <= EPOCH && EPOCH <= z.to);
  const a = around(EPOCH, 10 * day, b);
  assert.ok(Math.abs(a.to - a.from - 10 * day) < 1e-6 && a.from < EPOCH && a.to > EPOCH);
  assert.deepEqual(zoom(b, 10, 5e9, b), b, "never wider than the whole span");
});

test("the ruler's glide: log-scale zoom about the shared point, linear pan", async () => {
  const { between } = await import("../src/calendar.ts");
  const a = { from: 0, to: 1e10 };
  const b = { from: 4.6e9 - 0.5, to: 4.6e9 + 0.5 };
  assert.deepEqual(between(a, b, 0), a);
  assert.deepEqual(between(a, b, 1), b);
  const m = between(a, b, 0.5);
  assert.ok(Math.abs(m.to - m.from - 1e5) / 1e5 < 1e-6, `half way in log span: ${m.to - m.from}`);
  assert.ok(m.from < 4.6e9 && m.to > 4.6e9, "the shared point stays in view");
  const p = between({ from: 0, to: 10 }, { from: 10, to: 20 }, 0.25);
  assert.deepEqual(p, { from: 2.5, to: 12.5 });
});

test("a pack's calendar: Imperial dates count from its epoch year", async () => {
  const { fromPackCalendar } = await import("../src/calendar.ts");
  const c = fromPackCalendar({ name: "Imperial calendar", epoch_s: 0, epoch_year: 1105, day_s: 86400, year_days: 365, format: "{day:03}-{year}" });
  assert.equal(dateWords(0, c), "001-1105");
  assert.equal(dateWords((400 * 86400) / YEAR_S, c), "036-1106");
  const m = fromPackCalendar({ name: "Months", epoch_s: 0, day_s: 86400, year_days: 60, months: [{ name: "Thaw", days: 30 }, { name: "Frost", days: 30 }], format: "{d} {month} {year}" });
  assert.equal(dateWords((45 * 86400) / YEAR_S, m), "16 Frost 1");
});

// A typed date (thread "Add a typed date to the clock"): read loosely in the ruler's calendar, back to whole seconds.
import { dateSecond, fromPackCalendar, readDate } from "../src/calendar.ts";
import { GREGORIAN, skyCalendar, universeSecondOf } from "../../ui-contract/src/index.ts";

const J2000 = 435494880000000000n;
const BIRTH = J2000 - 145_000_000_000_000_000n;
const sky = fromPackCalendar(skyCalendar(J2000) as never, BIRTH);
const said = (text: string, c: Calendar = sky, near?: bigint) => {
  const r = readDate(text, c, near);
  return "s" in r ? dateWords(r.s, c, true) : r.why;
};

test("a typed date reads back as itself, before 1970 too, on the real sky's calendar", () => {
  assert.equal(said("24 Dec 1968 16:40"), "24 December 1968, 16:40");
  for (const t of ["December 24, 1968 16:40", "Dec 24 1968 4:40 pm", "1968-12-24T16:40Z", "1968-12-24 16:40 UTC", "24/12/1968 16:40", "24th of December 1968 16:40"]) assert.equal(said(t), "24 December 1968, 16:40", t);
  assert.equal(said("12/24/1968"), "24 December 1968, 00:00", "the second number cannot be a month, so it is the day");
  assert.equal(said("Dec 1968"), "1 December 1968, 00:00");
  assert.equal(said("1968"), "1 January 1968, 00:00");
  assert.equal(said("29 Feb 2000"), "29 February 2000, 00:00");
  assert.equal(said("1 March 1900"), "1 March 1900, 00:00", "1900 is not long");
  assert.equal(said("44 BC"), "1 January -43, 00:00", "years before 1 are counted astronomically");
  assert.match(said("30 Feb 1968"), /not a date/);
  assert.match(said("next tuesday"), /Could not read/);
  // On the universe axis (a universe second, TP2) it is the device's own UTC mapping, less TT's lead (a few tens of seconds, read as TT).
  const r = readDate("24 Dec 1968 16:40", sky);
  const utc = universeSecondOf(Date.UTC(1968, 11, 24, 16, 40), J2000);
  assert.ok("s" in r && utc - r.s >= 0n && utc - r.s < 60n, `TT lead ${"s" in r ? utc - r.s : "?"} s`);
});

test("what is not typed comes from the time in view; an age is deep time", () => {
  const near = (readDate("10 Dec 2026 08:00", sky) as { s: bigint }).s;
  assert.equal(said("16:40", sky, near), "10 December 2026, 16:40");
  assert.equal(said("24 Dec", sky, near), "24 December 2026, 00:00");
  const age = readDate("4.6 Gyr", sky);
  assert.ok("s" in age && age.s === BigInt(Math.round(4.6e9 * YEAR_S)));
  assert.ok("s" in readDate("4,600 Myr", sky));
});

test("a pack calendar's own words; dateSecond inverts dateParts", () => {
  const imperial: Calendar = { id: "t", label: "Imperial", epoch_yr: EPOCH, epoch_s: BigInt(Math.round(EPOCH * YEAR_S)), epoch_year: 1105, day_s: 86400, year_days: 365, format: "{day:03}-{year}" };
  assert.equal(said("Year 1107, day 45 06:30", imperial), "045-1107, 06:30");
  const tarn: Calendar = { id: "m", label: "Tarn", epoch_yr: EPOCH, epoch_s: 0n, day_s: 100_000, year_days: 300, months: [{ name: "Thaw", days: 100 }, { name: "Bloom", days: 100 }, { name: "Ice", days: 100 }] };
  assert.equal(said("51 Bloom 3", tarn), "51 Bloom, year 3, 00:00");
  assert.equal(said("3 Bloom 51", tarn), "3 Bloom, year 51, 00:00");
  for (const s of [0n, 86_399n * 1000n, -5_000_000_000n, 3_155_760_000n]) {
    const p = dateParts(s, { ...GREGORIAN, id: "g", label: "g", epoch_yr: 0, epoch_s: 0n } as unknown as Calendar);
    const back = dateSecond({ year: p.year, month: GREGORIAN.months!.findIndex((m) => m.name === p.month), mday: p.mday!, hh: p.hh, mm: p.mm }, { ...GREGORIAN, id: "g", label: "g", epoch_yr: 0, epoch_s: 0n } as unknown as Calendar);
    assert.equal(back, BigInt(Math.round(Number(s) / 60)) * 60n, `${s}`);
  }
});
