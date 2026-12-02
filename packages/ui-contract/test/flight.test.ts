// Flying on the clock (TV10): where a committed flight has the ship at any second, what Cancel does there, and the
// fuel drawn as the clock passes each arrival.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cancelWords, cancelWrites, flightNow, flightOf, fuelDue, legsOf, placeAt, stageWords, writtenOf, type Flight } from "../src/flight.ts";

const DAY = 86400;
const name = (a: string) => a.replace(/^.*body:/, "");
const voyage = {
  legs: [
    { from: "body:earth", to: "body:mars", home_days: 300, wait_days: 40, course: "hohmann", means: "course", propellant_left_t: 60, jump_fuel_left_t: Number.NaN, words: "Earth to Mars" },
    { from: "body:mars", to: "body:ceres", home_days: 400, wait_days: 100, course: "lambert", means: "course", propellant_left_t: 20, jump_fuel_left_t: Number.NaN, words: "Mars to Ceres" },
  ],
};
const T0 = 1_000_000;
const flight = (): Flight => flightOf("ship", legsOf(voyage, T0), ["propellant"], [{ kind: "propellant_t", value: 100 }], ["body:mars", "body:ceres"])!;

test("a flight's legs keep their own dates: wait, leave, arrive, back to back", () => {
  const f = flight();
  assert.deepEqual(
    f.legs.map((l) => [l.from_s - T0, l.leave_s - T0, l.to_s - T0]),
    [
      [0, 40 * DAY, 300 * DAY],
      [300 * DAY, 400 * DAY, 700 * DAY],
    ],
  );
  assert.deepEqual(f.stops, ["body:mars", "body:ceres"]);
  assert.equal(f.arrive_s, T0 + 700 * DAY);
  // A refuelling place reached on the way is not a stop.
  assert.deepEqual(flightOf("ship", legsOf(voyage, T0))!.stops, ["body:ceres"]);
});

test("where the ship is reads from the dates alone: waiting, flying, at a stop, arrived", () => {
  const f = flight();
  const at = (d: number) => flightNow(f, T0 + d * DAY);
  assert.deepEqual([at(10).stage, at(10).at], ["waiting", "body:earth"]);
  assert.deepEqual([at(170).stage, at(170).at], ["flying", ""]);
  assert.equal(at(170).share, 0.5);
  assert.deepEqual([at(350).stage, at(350).at], ["stopped", "body:mars"]);
  assert.deepEqual([at(800).stage, at(800).at], ["arrived", "body:ceres"]);
  // Scrubbing back gives the same answer as playing forward.
  assert.deepEqual(at(170), flightNow(f, T0 + 170 * DAY));
  assert.equal(placeAt({ at: "body:earth", flight: f }, T0 + 800 * DAY), "body:ceres");
  assert.match(stageWords(f, at(170), T0 + 170 * DAY, name), /^On its way to mars: arrives in 4 months\.$/);
  assert.match(stageWords(f, at(10), T0 + 10 * DAY, name), /^Waiting at earth for the window: leaves for mars in 30 days\.$/);
});

test("Cancel's words follow the stage: safe while parked, high between worlds", () => {
  const f = flight();
  const c = (d: number, piece?: string) => cancelWords(f, flightNow(f, T0 + d * DAY), name, piece);
  assert.equal(c(10).risk, "safe");
  assert.match(c(10).does, /stays in orbit round earth/);
  assert.equal(c(350).risk, "safe");
  assert.equal(c(170).risk, "high");
  assert.match(c(170).does, /drifts on round the star/);
  assert.match(c(170, "torch").does, /engine stops/);
});

test("a cancel mid-coast withdraws what is ahead and leaves the ship on the coast's own arc", () => {
  const f = flight();
  const el = { a_m: 1.9e11, e: 0.2, epoch_s: T0 };
  f.written = [
    writtenOf("e1", { event: { at_s: T0, kind: "stop", type: "depart" } }),
    writtenOf("p1", { piece: { from_s: T0, to_s: T0 + 40 * DAY, state: { kind: "orbit", around: "body:earth", elements: el }, mark: "planned" } }),
    writtenOf("p2", { piece: { from_s: T0 + 40 * DAY, to_s: T0 + 300 * DAY, state: { kind: "course", course: { kind: "coast", around: "star", elements: el } }, mark: "planned" } }),
    writtenOf("p3", { piece: { from_s: T0 + 300 * DAY, state: { kind: "orbit", around: "body:mars", elements: el }, mark: "planned" } }),
    writtenOf("e2", { event: { at_s: T0 + 300 * DAY, kind: "stop", type: "arrive" } }),
  ];
  const mid = cancelWrites(f, T0 + 170 * DAY);
  assert.deepEqual(mid.withdraw.sort(), ["e2", "p2", "p3"]);
  assert.equal(mid.at, "");
  assert.equal((mid.write[0] as { to_s: number }).to_s, T0 + 170 * DAY);
  assert.deepEqual((mid.write[1] as { state: unknown }).state, { kind: "orbit", around: "star", elements: el });
  // Before leaving: the parking orbit stays, open-ended, and the coast is withdrawn.
  const early = cancelWrites(f, T0 + 10 * DAY);
  assert.deepEqual(early.withdraw.sort(), ["e2", "p1", "p2", "p3"]);
  assert.equal(early.at, "body:earth");
  assert.equal((early.write[0] as { to_s?: number }).to_s, undefined);
});

test("fuel comes off at each arrival the clock passes, never at the press, and not past a cancel", () => {
  const f = flight();
  const kinds = { propellant: "propellant_t", jump: "jump_t" };
  assert.deepEqual(fuelDue(f, T0, T0 + 10 * DAY, name, kinds), []);
  assert.deepEqual(fuelDue(f, T0, T0 + 350 * DAY, name, kinds).map((w) => [w.value, w.at_s]), [[60, T0 + 300 * DAY]]);
  // A jump over both arrivals takes the last one's levels.
  assert.deepEqual(fuelDue(f, T0, T0 + 900 * DAY, name, kinds).map((w) => w.value), [20]);
  f.ended = { at_s: T0 + 350 * DAY, how: "cancelled", words: "", at: "body:mars" };
  assert.deepEqual(fuelDue(f, T0 + 300 * DAY, T0 + 900 * DAY, name, kinds), []);
  assert.deepEqual([flightNow(f, T0 + 900 * DAY).stage, flightNow(f, T0 + 900 * DAY).at], ["stayed", "body:mars"]);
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
