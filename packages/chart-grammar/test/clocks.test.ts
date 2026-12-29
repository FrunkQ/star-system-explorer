// The two clocks and what each counts from (28 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ageClock, ageWords, bornWords, dateFrom, deathWords, timeLead, universeTicks, universeWindow } from "../src/clocks.ts";
import { defaultCalendar, type Calendar } from "../src/calendar.ts";

const cal = defaultCalendar(4.57e9);

test("an age says whose it is and what it counts from", () => {
  assert.deepEqual(ageClock(4.57e9, { stars: ["Sun"] }), { name: "Star age", words: "Star age 4.57 Gyr", since: "since the Sun formed", who: "The Sun" });
  assert.equal(ageClock(5.8e9, { stars: ["Tau Ceti"] }).since, "since Tau Ceti formed");
  assert.equal(ageClock(5.8e9).since, "since its star formed");
  assert.equal(ageWords(6e9, { stars: ["A", "B"] }), "system age 6 Gyr");
  assert.equal(ageClock(6e9, { stars: ["A", "B"] }).since, "since its stars formed");
});

test("a date says what it counts from", () => {
  assert.equal(dateFrom(cal), "counted from the campaign's start");
  assert.equal(dateFrom({ ...cal, id: "pack.calendar.Imperial", label: "Imperial" } as Calendar), "Imperial calendar");
  assert.equal(dateFrom({ ...cal, id: "pack.calendar.g", label: "Gregorian (UTC days, read on TT)" } as Calendar), "Gregorian calendar");
});

test("the date leads the time bar on every scale near the calendar's start; far from it the age does", () => {
  const of = { stars: ["Sun"] };
  assert.deepEqual(timeLead(4.57e9, cal, 12e9, of), { lead: "Year 1, day 1", date: true });
  assert.deepEqual(timeLead(10e9, cal, 12e9, of), { lead: "Star age 10 Gyr", date: false });
  assert.equal(timeLead(10e9, cal, 1, of).date, true, "a window of a year steps through dates, however far");
});

test("the universe's window runs from the Big Bang to today, or to a later time looked at", () => {
  const w = universeWindow(-9.23e9, 4.57e9);
  assert.equal(w.from, -9.23e9);
  assert.ok(Math.abs(w.to - 4.57e9) < 0.01e9);
  assert.equal(universeWindow(-9.23e9, 10e9).to, 10e9);
  const t = universeTicks(w, -9.23e9, 8).filter((x) => x.major);
  assert.ok(t.some((x) => x.label === "4 Gyr" && Math.abs(x.at - (4e9 - 9.23e9)) < 1));
});

test("the line runs on to the star's death; a red star's, far past ten times the universe's age, runs off its end", () => {
  const today = 13.8e9;
  const sun = universeWindow(-9.23e9, 4.57e9, [12.4e9]);
  assert.ok(sun.to > 12.4e9 && sun.to < 13.6e9, `past its death by a little: ${sun.to}`);
  const red = universeWindow(-9.23e9, 4.57e9, [4e12]);
  assert.ok(Math.abs(red.to - red.from - 10 * today) < 0.1e9, "ten times the universe's present age");
  assert.deepEqual(universeWindow(-9.23e9, 4.57e9, [null]), universeWindow(-9.23e9, 4.57e9), "a star that never dies moves nothing");
  assert.equal(deathWords("Sun", 12.4e9, 4.57e9), "The Sun dies in 7.83 Gyr");
  assert.equal(deathWords("Sun", 12.4e9, 12.52e9), "The Sun died 120 Myr ago");
  assert.equal(deathWords("Ross", 1.51e12, 0), "Ross dies in 1.5 trillion years");
  assert.equal(bornWords("The Sun", -9.23e9, null), "The Sun formed 9.23 Gyr after the Big Bang");
  assert.equal(bornWords("Tarn", -9.23e9, 95e6), "Tarn formed 9.23 Gyr after the Big Bang, its worlds settled 95 Myr later");
});
