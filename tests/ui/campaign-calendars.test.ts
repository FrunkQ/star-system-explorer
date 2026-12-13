// The campaign's own calendars (track TP, for V3 imports and the GM): the GM writes them as a write intent, the
// kernel shows the campaign's ahead of a pack's, and a ratio calendar (V3's RATIO_LINEAR, a stardate) reads as a
// number in both formatters.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkCalendar, formatDate } from "../../packages/ui-contract/src/calendar.ts";
import { dateWords, fromPackCalendar } from "../../packages/chart-grammar/src/calendar.ts";
import { Session, type PackCalendar } from "../../packages/ui-contract/src/session.ts";
import { gmSeat, tableSeat } from "../../packages/ui-contract/src/seat.ts";
import { PRESENT_S } from "../../packages/ui-contract/src/present.ts";
import { nodeKernel } from "../../packages/ui-contract/test/node-kernel.ts";

const YEAR = 365.25 * 86_400;
const stardate: PackCalendar = { name: "Stardate", epoch_s: 0, epoch_year: 41000, day_s: 86_400, year_days: 365.25, ratio: { units_per_year: 1000, digits: 1 }, format: "Stardate {value}" };
const shire: PackCalendar = { name: "Shire", epoch_s: 0, epoch_year: 1420, day_s: 86_400, year_days: 360, format: "{day} of {year}" };

test("a ratio calendar counts a number: a year is units_per_year of it, from epoch_year at its epoch", () => {
  assert.deepEqual(checkCalendar(stardate), []);
  assert.equal(formatDate(stardate, 0), "Stardate 41000.0");
  assert.equal(formatDate(stardate, YEAR / 2), "Stardate 41500.0");
  assert.equal(formatDate(stardate, -YEAR), "Stardate 40000.0");
  assert.deepEqual(checkCalendar({ ...stardate, ratio: { units_per_year: 0 } }), ["ratio needs a positive units_per_year"]);
  // The ruler's formatter, from the kernel's shape, reads the same number at the same universe second.
  const ruler = fromPackCalendar(stardate);
  assert.equal(dateWords(PRESENT_S + BigInt(Math.round(YEAR / 4)), ruler), "Stardate 41250.0");
});

test("the GM writes the campaign's calendars; they show ahead of a pack's, and an empty list gives the pack's back", async () => {
  const base = JSON.parse(readFileSync(new URL("../../packs/base-physics/pack.json", import.meta.url), "utf8"));
  const imperial = JSON.parse(readFileSync(new URL("../fixtures/packs/imperial-calendar.json", import.meta.url), "utf8"));
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "cal", seed: "cal" }, [base, imperial]);
    const before = await s.calendar();
    assert.ok(before.ok && before.calendar && !before.source, JSON.stringify(before));
    const set = await s.setCalendars([shire, stardate], "Stardate");
    assert.ok(set.ok, JSON.stringify(set));
    assert.equal(set.source, "campaign");
    assert.equal(set.shown, "Stardate");
    assert.deepEqual(set.calendars?.map((c) => c.name), ["Shire", "Stardate"]);
    const read = await s.calendar();
    assert.ok(read.ok && read.calendar?.name === "Stardate" && read.source === "campaign", JSON.stringify(read));
    const bad = await s.setCalendars([shire, shire]);
    assert.ok(!bad.ok && /two calendars/.test(bad.message), JSON.stringify(bad));
    const cleared = await s.setCalendars([]);
    assert.ok(cleared.ok && !cleared.source && cleared.calendar?.name === before.calendar!.name, JSON.stringify(cleared));
  } finally {
    await k.close();
  }
});

test("only the game master sets the campaign's calendars", async () => {
  const base = JSON.parse(readFileSync(new URL("../../packs/base-physics/pack.json", import.meta.url), "utf8"));
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, tableSeat(), { id: "cal", seed: "cal" }, [base]);
    const r = await s.setCalendars([shire]);
    assert.ok(!r.ok && r.code === "not_gm", JSON.stringify(r));
  } finally {
    await k.close();
  }
});
