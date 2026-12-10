// One axis (RW17 part 2, TP2): every screen date is a universe second, a star's age is read from its birth second, a
// real-sky system's days and the date its door opens on come from its anchor (J2000.0 as an offset from the universe's
// present), and the device's UTC clock lands on the universe's TT second.
import { test } from "node:test";
import assert from "node:assert/strict";
import { anchorOf, epochSecond, lookAtSecond, motionWord, seenSecond, skyCalendar, taiMinusUtc, universeSecondOf } from "../src/sky-clock.ts";
import { PRESENT_S } from "../src/present.ts";
import { clockStarting, lookAt, type SessionClock } from "../src/clock.ts";
import { birthDigits } from "../src/session.ts";
import { fromPackCalendar } from "../../chart-grammar/src/calendar.ts";
import { yearsToSeconds } from "../src/intent.ts";
import type { OrbitPlaced } from "../src/orbits.ts";

const J2000 = PRESENT_S;
const TT = (y: number, mo: number, d: number, h: number, mi: number, s: number) => BigInt((Date.UTC(y, mo - 1, d, h, mi, s) - Date.UTC(2000, 0, 1, 12, 0, 0)) / 1000);

test("the device's clock reads onto TT: J2000.0 is 11:58:55.816 UTC, and 2024's eclipse lands on its TD second", () => {
  // TT ran 32.184 + 32 s ahead of UTC at J2000.0.
  assert.equal(universeSecondOf(Date.UTC(2000, 0, 1, 11, 58, 55, 816), J2000), J2000);
  // Greatest eclipse 8 April 2024, 18:18:29 TD; TT minus UTC was 69.184 s (37 leap seconds).
  assert.equal(taiMinusUtc(Date.UTC(2024, 3, 8)), 37);
  assert.equal(universeSecondOf(Date.UTC(2024, 3, 8, 18, 18, 29) - 69_184, J2000), J2000 + TT(2024, 4, 8, 18, 18, 29));
  // Across a leap second the universe clock does not jump: 2016's last UTC second and 2017's first are two seconds apart.
  const before = universeSecondOf(Date.UTC(2016, 11, 31, 23, 59, 59), J2000);
  const after = universeSecondOf(Date.UTC(2017, 0, 1, 0, 0, 0), J2000);
  assert.equal(after - before, 2n);
  // Before J2000 it rounds down, not towards zero.
  assert.equal(universeSecondOf(Date.UTC(2000, 0, 1, 11, 58, 55, 316), J2000), J2000 - 1n);
});

test("the date in view is the clock's own second; a workspace with no clock reads the present", () => {
  const birth = PRESENT_S - yearsToSeconds(4.567e9);
  const time = lookAt(clockStarting(PRESENT_S), PRESENT_S + 840_000_000n);
  assert.equal(seenSecond({ time }), PRESENT_S + 840_000_000n);
  assert.equal(epochSecond({ time }), PRESENT_S);
  assert.equal(seenSecond({}), PRESENT_S);
  // Looking at a second moves the clock there exactly, and leaves the campaign's now.
  let put: SessionClock | null = null;
  lookAtSecond({ time, birth_s: birth, setClock: (c) => (put = c), setTime: () => assert.fail("years not used") }, PRESENT_S + 5n);
  assert.equal(put!.view_s, PRESENT_S + 5n);
  assert.equal(put!.now_s, PRESENT_S);
});

test("a real-sky system's calendar starts at midnight of J2000's day, read from its anchor, counted from the present", () => {
  const cal = skyCalendar(J2000);
  assert.equal(cal.epoch_s, -43_200);
  assert.equal(cal.epoch_year, 2000);
  // As the ruler reads it: the epoch a universe second, exact, and in years the star's age there.
  const birth = PRESENT_S - 144_000_000_000_000_000n;
  const yr = 31_557_600;
  assert.equal(fromPackCalendar(cal, birth).epoch_s, PRESENT_S - 43_200n);
  assert.ok(Math.abs(fromPackCalendar(cal, birth).epoch_yr - (144_000_000_000_000_000 - 43_200) / yr) < 1e-6);
  assert.equal(fromPackCalendar(cal).epoch_yr, -43_200 / yr);
});

test("the anchor and the birth second are read exactly", () => {
  assert.equal(anchorOf({ "u:x/sys:sol": { "system.age": 1 }, "u:x/sys:sol/sun": { "time.j2000_from_present_s": 0 } }), J2000);
  assert.equal(anchorOf({ "u:x/sys:sol/sun": { "time.j2000_from_present_s": -3_600 } }), J2000 - 3_600n);
  assert.equal(anchorOf({ "u:x/sys:a": { "system.age": 1 } }), null);
  // Past 2^53 a double cannot hold it: the reply's own digits are read.
  const text = `{"type":"system_resolved","spec":{"age_myr":4567},"birth_s":290330000000000123,"surfaces":[]}`;
  assert.equal(birthDigits(text), 290_330_000_000_000_123n);
  assert.equal(birthDigits(`{"facts":{"a":{"system.birth_s":5}},"birth_s":-7}`), -7n);
  assert.equal(birthDigits(`{"type":"system_resolved"}`), undefined);
});

test("the chart says where the bodies came from only when one names a motion model", () => {
  const at = (motion?: "measured" | "plausible") => [{ at_s: 0, r_m: [0, 0, 0] as [number, number, number], phase_deg: 0, ...(motion ? { motion } : {}) }];
  const model = { model: "vsop87a.emb" };
  const b = (o: Partial<OrbitPlaced>): OrbitPlaced => ({ address: "a", placed: true, ...o });
  assert.equal(motionWord([b({ at: at() })]), null);
  assert.equal(motionWord([b({ motion: { ...model, unused: "no anchor" }, at: at() })]), null);
  assert.equal(motionWord([b({ motion: model, at: at("measured") })])?.word, "measured");
  assert.equal(motionWord([b({ motion: model, at: at("plausible") })])?.word, "plausible");
  assert.equal(motionWord([b({ motion: model, at: at("measured") }), b({ motion: model, at: at("plausible") })])?.word, "mixed");
});

test("the ruler's dates count leap days: J2000's calendar reads 8 April 2024 at the 2024 eclipse, and far dates stay right", async () => {
  const { dateParts, dateWords } = await import("../../chart-grammar/src/calendar.ts");
  const yr = 31_557_600;
  const birth = PRESENT_S - 144_131_731_200_000_000n;
  const cal = fromPackCalendar(skyCalendar(J2000), birth);
  const at = (s: bigint) => Number(s - birth) / yr;
  // Greatest eclipse, 18:18:29 TT (dates count on TT), read from the universe second: exact to the minute.
  const p = dateParts(J2000 + TT(2024, 4, 8, 18, 18, 29), cal);
  assert.equal(`${p.mday} ${p.month} ${p.year} ${p.hh}:${p.mm}`, "8 April 2024 18:18");
  // From the screen's years (the star's age) it carries about 30 s, so the minute is good to one.
  const q = dateParts(at(J2000 + TT(2024, 4, 8, 18, 18, 29)), cal);
  assert.ok(Math.abs(q.hh * 60 + q.mm - (18 * 60 + 18)) <= 1, `${q.hh}:${q.mm}`);
  assert.equal(dateWords(at(J2000 + TT(2000, 1, 1, 12, 0, 0)), cal), "1 January 2000");
  assert.equal(dateWords(at(J2000 + TT(2024, 2, 29, 6, 0, 0)), cal), "29 February 2024");
  assert.equal(dateWords(at(J2000 + TT(2100, 3, 1, 0, 0, 30)), cal), "1 March 2100");
  assert.equal(dateWords(at(J2000 + TT(1999, 12, 31, 12, 0, 0)), cal), "31 December 1999");
});

test("the campaign's now travels to players as a record write, exact past 2^53", async () => {
  // The kernel turns it into set_campaign_now at that exact second (crates/sse-trigger/src/intent_tests.rs).
  const { checkIntent, intentSeconds } = await import("../src/intent.ts");
  const at = "435494880000000123";
  const i = { kind: "write" as const, op: "set_campaign_now" as const, ask: { at_s: at } };
  assert.equal(checkIntent(i), null);
  assert.equal(intentSeconds(i), 435_494_880_000_000_123n, "dated at that exact second");
  assert.ok(checkIntent({ ...i, ask: { at_s: 4.35e17 } }));
});

test("a world with a spin model carries its axes into the scene the drawing reads; others do not", async () => {
  const { axesFrom, withPhases } = await import("../src/orbits.ts");
  const ax: [[number, number, number], [number, number, number]] = [[0.2, -0.98, 0], [0, 0.398, 0.917]];
  const b = (address: string, axes?: typeof ax): OrbitPlaced => ({ address, placed: true, at: [{ at_s: 0, r_m: [1, 0, 0], phase_deg: 0, ...(axes ? { axes } : {}) }] });
  const m = axesFrom([b("earth", ax), b("mars")]);
  assert.deepEqual([...m.keys()], ["earth"]);
  const scene = { subjects: [{ address: "earth", label: "Earth", orbit: { a_au: 1, phase_deg: 0 } }, { address: "mars", label: "Mars", orbit: { a_au: 1.5, phase_deg: 0 } }] } as unknown as import("../src/scene.ts").SystemScene;
  const t = withPhases(scene, new Map([["earth", 0], ["mars", 0]]), null, null, null, m);
  assert.deepEqual(t.subjects[0]!.orbit!.axes, ax);
  assert.equal(t.subjects[1]!.orbit!.axes, undefined);
});
