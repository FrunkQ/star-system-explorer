// Flying on the clock (TV10, FL1): the legs a plan is committed as, the flight a commit_flight reply describes, where
// that flight has the ship at any second, and the one "now" every flight screen reads.
import { test } from "node:test";
import assert from "node:assert/strict";
import { campaignSecond, cancelFlying, flightClock, flightNow, flightOf, placeAt, stageWords, tanksLeft, voyageEnd_s, voyageLegs, type Flight } from "../src/flight.ts";
import { PRESENT_S } from "../src/index.ts";

const DAY = 86400;
const name = (a: string) => a.replace(/^.*body:/, "");
const voyage = {
  legs: [
    { from: "body:earth", to: "body:mars", home_days: 300, wait_days: 40, course: "hohmann", means: "course", propellant_left_t: 60, jump_fuel_left_t: Number.NaN, words: "Earth to Mars" },
    { from: "body:mars", to: "body:ceres", home_days: 400, wait_days: 100, course: "lambert", means: "course", propellant_left_t: 20, jump_fuel_left_t: Number.NaN, words: "Mars to Ceres" },
  ],
};
const T0 = 1_000_000;
// What the kernel's commit_flight answers for that plan: each leg's own dates (wait, leave, arrive) and what it leaves in the tanks.
const reply = {
  flight_id: "f1",
  depart_s: T0,
  arrive_s: T0 + 700 * DAY,
  legs: [
    { from: "body:earth", to: "body:mars", from_s: T0, leave_s: T0 + 40 * DAY, to_s: T0 + 300 * DAY, course: "hohmann", tanks: { propellant_t: 60 } },
    { from: "body:mars", to: "body:ceres", from_s: T0 + 300 * DAY, leave_s: T0 + 400 * DAY, to_s: T0 + 700 * DAY, course: "lambert", tanks: { propellant_t: 20 } },
  ],
};
const flight = (): Flight => flightOf(reply, "ship", ["body:mars", "body:ceres"])!;

test("a plan is committed as one dated piece per leg, back to back, each with what it leaves in the tanks", () => {
  const legs = voyageLegs({ voyage }, T0, ["propellant"]) as { from_s: number; to_s: number; state: { kind: string }; tanks: Record<string, number> }[];
  assert.deepEqual(legs.map((l) => [l.from_s - T0, l.to_s - T0]), [[0, 300 * DAY], [300 * DAY, 700 * DAY]]);
  assert.deepEqual(legs.map((l) => l.state.kind), ["course", "course"]);
  // A tank the ship does not have, or a figure the plan does not give, is left out: the kernel keeps only real levels.
  assert.deepEqual(legs.map((l) => l.tanks), [{ "fuel.propellant": 60000 }, { "fuel.propellant": 20000 }]);
  assert.deepEqual(tanksLeft(voyage.legs[0]!, ["jump"]), {});
  assert.equal(voyageEnd_s({ depart_s: T0, voyage }), T0 + 700 * DAY);
  // Between the stars, the same door: a jump is a between-stars piece, never a course.
  const jump = voyageLegs({ voyage: { legs: [{ ...voyage.legs[0]!, means: "jump", jump_fuel_left_t: 3 }] } }, T0, ["jump"]) as { state: { kind: string }; tanks: Record<string, number> }[];
  assert.equal(jump[0]!.state.kind, "between_stars");
  assert.equal(Object.values(jump[0]!.tanks)[0], 3000);
});

test("the flight is what the kernel answered: its legs keep their own dates", () => {
  const f = flight();
  assert.deepEqual(
    f.legs.map((l) => [l.from_s - T0, l.leave_s - T0, l.to_s - T0]),
    [
      [0, 40 * DAY, 300 * DAY],
      [300 * DAY, 400 * DAY, 700 * DAY],
    ],
  );
  assert.equal(f.id, "f1");
  assert.deepEqual(f.stops, ["body:mars", "body:ceres"]);
  assert.equal(f.arrive_s, T0 + 700 * DAY);
  // No stops named: the last place is the one stop (a refuelling place reached on the way is not one).
  assert.deepEqual(flightOf(reply, "ship")!.stops, ["body:ceres"]);
  assert.equal(flightOf({ ok: true }, "ship"), null, "a refused commit is no flight");
});

test("where the ship is reads from the dates alone: waiting, flying, at a stop, arrived", () => {
  const f = flight();
  const at = (d: number) => flightNow(f, T0 + d * DAY);
  assert.deepEqual([at(10).stage, at(10).at], ["waiting", "body:earth"]);
  assert.deepEqual([at(170).stage, at(170).at], ["flying", ""]);
  assert.equal(at(170).share, 0.5);
  // At its leaving second nothing is flown yet, as the kernel's cancel says: still waiting; a second on, flying.
  const leave = f.legs[0]!.leave_s;
  assert.deepEqual([flightNow(f, leave).stage, flightNow(f, leave + 1).stage], ["waiting", "flying"]);
  assert.match(stageWords(f, flightNow(f, leave), leave, name), /^Leaving earth now for mars: arrives in 260 days\.$/);
  assert.deepEqual([at(350).stage, at(350).at], ["stopped", "body:mars"]);
  assert.deepEqual([at(800).stage, at(800).at], ["arrived", "body:ceres"]);
  // Scrubbing back gives the same answer as playing forward.
  assert.deepEqual(at(170), flightNow(f, T0 + 170 * DAY));
  assert.equal(placeAt({ at: "body:earth", flight: f }, T0 + 800 * DAY), "body:ceres");
  assert.match(stageWords(f, at(170), T0 + 170 * DAY, name), /^On its way to mars: arrives in 130 days\.$/);
  assert.match(stageWords(f, at(10), T0 + 10 * DAY, name), /^Waiting at earth for the window: leaves for mars in 30 days\.$/);
  // Cancelled at Mars: it stays there.
  f.ended = { at_s: T0 + 350 * DAY, how: "cancelled", words: "", at: "body:mars" };
  assert.deepEqual([flightNow(f, T0 + 900 * DAY).stage, flightNow(f, T0 + 900 * DAY).at], ["stayed", "body:mars"]);
});

test("a flight that leaves a drift says so, and put back it drifts again", () => {
  const f = flightOf({ ...reply, legs: [{ ...reply.legs[0]!, from: "" }] }, "ship")!;
  const words = (t: number) => stageWords(f, flightNow(f, t), t, name);
  assert.match(words(T0), /^Drifting until its burn: leaves for mars in /);
  assert.match(words(T0 + 40 * DAY), /^Leaving its drift now for mars: arrives in /);
  const back: Flight = { ...f, ended: { at_s: T0 + DAY, how: "put_back", words: "back", at: "" } };
  assert.equal(flightNow(back, T0 + 2 * DAY).stage, "drifting");
});

test("one now: every flight screen reads the campaign's second from the same place", () => {
  // The campaign's now is a universe second (TP2); the flight ops count from the universe's present.
  const ws = { time: { now_s: PRESENT_S + 3_150_000_000n } };
  assert.equal(campaignSecond(ws), PRESENT_S + 3_150_000_000n);
  assert.equal(flightClock(ws), 3_150_000_000);
  assert.equal(campaignSecond({ time: { now_s: 1 } }), null, "a clock that is not a second is no clock");
  assert.equal(flightClock({ time: null }), null);
});

test("the ship's log closes a flight before the next one leaves at the same second", async () => {
  const { flightLines } = await import("../src/constructs.ts");
  const log = {
    events: [
      { at_s: 200, kind: "stop", type: "depart", place_id: "mars" },
      { at_s: 0, kind: "stop", type: "depart", place_id: "earth" },
      { at_s: 200, kind: "stop", type: "arrive", place_id: "mars" },
      { at_s: 500, kind: "stop", type: "arrive", place_id: "ceres" },
    ],
  };
  const lines = flightLines(log, (s) => s, (a) => a).map((l) => l.text);
  assert.ok(lines[0]!.startsWith("Flew earth to mars"), lines.join(" | "));
  assert.ok(lines[1]!.startsWith("Flew mars to ceres"), lines.join(" | "));
});

test("cancelling a jump that cannot be stopped keeps the ship on its way, without the plan after it", async () => {
  const leg = (from: string, to: string, a: number, b: number) => ({ from, to, from_s: a, leave_s: a, to_s: b, course: "jump" });
  const flight = { id: "flight:1", ship: "s", from: "A", stops: ["B", "C"], depart_s: 0, arrive_s: 30, legs: [leg("A", "B", 0, 10), leg("B", "C", 20, 30)] };
  const door = { changeFlight: async () => ({ ok: true as const, result: { does: "cannot be stopped now", risk: "some", runs_on_to_s: 10 } }) };
  const r = await cancelFlying(door, { party: { name: "Wren", at: "", flight }, where: null, now_s: 5, name: (a) => a });
  assert.ok(r.ok);
  assert.equal(r.words, "Wren cannot be stopped now.");
  assert.deepEqual(r.party.flight!.stops, ["B"]);
  assert.equal(r.party.flight!.ended, undefined);
  assert.equal(flightNow(r.party.flight!, 5).stage, "flying");
  assert.equal(flightNow(r.party.flight!, 11).at, "B");
});

test("a tank that boiled away some of what it held says how much", async () => {
  const { flightLines } = await import("../src/constructs.ts");
  const log = { events: [{ at_s: 0, kind: "stop", type: "vent", tonnes: 60, resource_key: "methane-oxygen", writer: "pack" }] };
  assert.equal(flightLines(log, (s) => s, (a) => a)[0]!.text, "Lost 60 t of methane oxygen to boiling");
});
