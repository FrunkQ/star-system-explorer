// Mission scenarios (MS1): the count over a pack's flights. A made-up pack checks each rule with its trap beside it; the
// Starship to Mars pack is held to totals worked out apart from this code, by the script that wrote its flights
// (scripts/starship-to-mars/build_timeline.py --facts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { bundlePack } from "../src/pack-bundle.ts";
import { GREGORIAN, formatDate } from "../src/calendar.ts";
import { apart, canChange, changedScenario, checkScenario, countPlanned, countScenario, fitFigure, packFigure, packScenarios, planWarnings, scenarioSummary, worldHere, type Scenario } from "../src/scenario.ts";
import type { OrbitPlaced } from "../src/orbits.ts";

const HOME = "u:k/sys:1/body:3";
const FAR = "u:k/sys:1/body:4";
const plan: Scenario = {
  schema: "sse.scenario/1", id: "hop", name: "A hop to Hollow", answer: "{launches} launches for {people} people", about: "Made up.",
  from: HOME, to: FAR, steps: [{ id: "go", name: "Go", about: "One ship goes." }], home: [{ id: "back", name: "Back", about: "It comes home." }], base: "camp",
};
const stop = (at_s: number, type: string, more: object = {}) => ({ at_s, kind: "stop", mark: "estimated", type, journey_id: "go", ...more });
// One ship (Wren), which leaves two tonnes in orbit, filled by one tanker (Tern) from one store (Barrel), thrown up by one booster (Oxen).
const logs = {
  wren: [
    { at_s: 1, kind: "launch" }, stop(1, "load", { tonnes: 12, resource_key: "cargo" }), stop(15, "unload", { tonnes: 2, resource_key: "cargo" }),
    stop(20, "refuel", { fuel_kg: 90_000, from_construct_id: "barrel" }), stop(30, "depart"), stop(80, "arrive"),
    stop(81, "unload", { tonnes: 10, resource_key: "cargo" }),
    stop(85, "refuel", { fuel_kg: 50_000, from_construct_id: "camp", journey_id: "back" }),
    { at_s: 90, kind: "launch" }, stop(90, "depart", { journey_id: "back" }), stop(130, "arrive", { journey_id: "back" }),
  ],
  tern: [{ at_s: 5, kind: "launch" }, stop(6, "unload", { tonnes: 100, resource_key: "methane-oxygen" })],
  barrel: [{ at_s: 2, kind: "launch" }, stop(6, "load", { tonnes: 100, resource_key: "methane-oxygen" }), stop(19, "vent", { tonnes: 4 }), stop(20, "unload", { tonnes: 90, resource_key: "methane-oxygen" })],
  oxen: [{ at_s: 1, kind: "launch" }, { at_s: 2, kind: "launch" }, { at_s: 5, kind: "launch" }, stop(3, "refuel", { fuel_kg: 3_000_000 })],
  camp: [stop(85, "unload", { tonnes: 50, resource_key: "methane-oxygen", journey_id: "back" })],
};
const row = (day: string, purpose: string, step: string | null, construct: string) => [day, purpose, step, construct];
const made = {
  id: "made.up", provides: { other: {
    about: { label: "Made up" }, scenarios: [plan], calendar: GREGORIAN, crews: "crews.json", files: { catalogue: "catalogue.json" },
    contents: {
      "catalogue.json": { launch_columns: ["date_utc", "purpose", "step", "construct"], launches: [row("2028 Feb 29", "store", "go", "barrel"), row("2028 Mar  1", "tanker", "go", "tern"), row("2028 Mar 10", "crew", "go", "wren"), row("2027 Jan 1", "test", null, "wren")] },
      "crews.json": { people: [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }], aboard: [{ person: "a", from_s: 25, to_s: 82, on: "wren" }, { person: "b", from_s: 25, to_s: 82, on: "wren" }, { person: "c", from_s: 0, to_s: 10, on: "wren" }, { person: "a", from_s: 82, to_s: 88, on: "camp" }, { person: "b", from_s: 82, to_s: null, on: "camp" }, { person: "a", from_s: 88, to_s: 130, on: "wren" }] },
      "logs/index.json": { logs: Object.keys(logs).map((c) => ({ construct: c, path: `${c}.json` })) },
      ...Object.fromEntries(Object.entries(logs).map(([c, events]) => [`logs/${c}.json`, { construct: c, name: c, events, pieces: [] }])),
    },
  } },
};

test("one side of each transfer is counted, launches by their rows, and people as the ship leaves", () => {
  const { found, problems } = packScenarios([made]);
  assert.deepEqual(problems, []);
  const c = countScenario(found[0]!.books, plan);
  // Seven `launch` events in the logs, three launches in the plan: the booster's, the way home's and the test's are not.
  assert.deepEqual([c.all.launches, c.all.tankers, c.all.stores, c.all.ships], [3, 1, 1, 1]);
  assert.deepEqual([c.all.poured_t, c.all.taken_up_t, c.all.boiled_t, c.all.landed_t, c.all.made_t], [90, 100, 4, 10, 0]);
  assert.deepEqual(c.all.people, ["a", "b"], "who left before it departed did not go");
  assert.equal(c.home[0]!.made_t, 50);
  assert.deepEqual(c.home[0]!.people, ["a"]);
  assert.deepEqual([c.first_landing_s, c.first_people_s], [80, 80]);
  assert.deepEqual(c.at_base, [{ from_s: 82, people: 2 }, { from_s: 88, people: 1 }]);
  assert.deepEqual([c.all.first_launch_s!, c.all.last_launch_s!].map((t) => formatDate(GREGORIAN, t)), ["29 February 2028", "10 March 2028"]);
});

test("a record that is not well formed is left out and says why; a pack with no flights says so", () => {
  assert.deepEqual(checkScenario(plan), []);
  assert.match(checkScenario({ ...plan, answer: "193 launches" }).join(), /\{launches\}/);
  assert.match(checkScenario({ ...plan, steps: [] }).join(), /at least one step/);
  assert.match(checkScenario({ ...plan, home: [{ id: "x" }] }).join(), /home 1: name is missing/);
  const other = made.provides.other;
  const bad = packScenarios([{ ...made, provides: { other: { ...other, scenarios: [{ ...plan, name: "" }] } } }]);
  assert.equal(bad.found.length, 0);
  assert.match(bad.problems[0]!, /name is missing/);
  const { contents: _, ...none } = other;
  assert.match(packScenarios([{ ...made, provides: { other: none } }]).problems[0]!, /no flights/);
});

test("the distance between two worlds, found in the open system by their names", () => {
  const at = (...r: [number, number, number][]) => r.map((sys_m, i) => ({ at_s: i, r_m: [9, 9, 9] as [number, number, number], sys_m, phase_deg: 0 }));
  const here = ["u:mine/sys:9/star:earth", "u:mine/sys:9/body:earth", "u:mine/sys:9/body:mars"];
  const [earth, mars] = ["u:sol/sys:sun/body:earth", "u:sol/sys:sun/body:mars"].map((w) => worldHere(here, w)!);
  assert.deepEqual([earth, mars, worldHere(here, "u:sol/sys:sun/body:ceres")], [here[1], here[2], undefined]);
  const bodies: OrbitPlaced[] = [{ address: earth!, placed: true, at: at([3, 0, 0], [0, 0, 0]) }, { address: mars!, placed: true, at: at([0, 4, 0], [0, 0, 7]) }, { address: "lost", placed: false }];
  assert.deepEqual(apart(bodies, earth!, mars!), [5, 7]);
  assert.deepEqual(apart(bodies, earth!, "lost"), [null, null]);
});

test("the Starship to Mars plans come out at the totals its own script works out", () => {
  const dir = fileURLToPath(new URL("../../../store-packs/starship-to-mars/", import.meta.url));
  const json = (p: string) => JSON.parse(readFileSync(dir + p, "utf8"));
  const { pack } = bundlePack(json("pack.json"), (p) => json(p), (d) => readdirSync(dir + d).map((f) => d + f));
  const { found, problems } = packScenarios([pack]);
  assert.deepEqual(problems, []);
  const [first, growing] = found[0]!.scenarios.map((s) => countScenario(found[0]!.books, s));
  const totals = (c: typeof first) => [c!.all.launches, c!.all.tankers, c!.all.stores, c!.all.ships, c!.all.people.length, ...[c!.all.poured_t, c!.all.boiled_t, c!.all.landed_t].map(Math.round)];
  assert.deepEqual(totals(first), [193, 158, 10, 25, 12, 14430, 744, 2460]);
  assert.deepEqual(totals(growing), [334, 266, 21, 47, 60, 33012, 1573, 6480]);
});

const starshipScenarios = (): Scenario[] => JSON.parse(readFileSync(new URL("../../../store-packs/starship-to-mars/pack.json", import.meta.url), "utf8")).provides.other.scenarios;

test("a changed figure moves every number it names, in step, and never the pack's own", () => {
  const [sc] = starshipScenarios();
  const was = JSON.stringify(sc);
  assert.ok(canChange(sc!));
  const f = sc!.figures!.find((x) => x.id === "landing")!;
  assert.equal(packFigure(sc!, f), 58);
  const out = changedScenario(sc!, { landing: 116, "ships-2028": 8 });
  assert.equal(out.steps[0]!.plan!.fleets[0]!.ship.landing!.fuel_t, 116);
  assert.equal(out.steps[1]!.plan!.fleets[1]!.ship.landing!.fuel_t, 80, "the crew ship's 40 t doubles with it");
  assert.equal(out.steps[0]!.plan!.fleets[0]!.ship.count, 8);
  assert.equal(JSON.stringify(sc), was);
  const boil = sc!.figures!.find((x) => x.id === "boil")!;
  assert.deepEqual([fitFigure(boil, 0.1234), fitFigure(boil, -1), fitFigure(boil, 99)], [0.12, 0.01, 3]);
});

test("a figure that names no number of the plan, or has no known mark, is refused", () => {
  const [sc] = starshipScenarios();
  const wrong = (over: object) => checkScenario({ ...sc, figures: [{ ...sc!.figures![0], ...over }] });
  assert.deepEqual(checkScenario(sc), []);
  assert.match(wrong({ moves: ["machines-2028.fleets.0.ship.nothing"] }).join(), /no number above zero/);
  assert.match(wrong({ moves: ["machines-2028.fleets.0.constructor.length"] }).join(), /no number above zero/);
  assert.match(wrong({ mark: "sure" }).join(), /mark is one of/);
  assert.match(wrong({ least: 5, most: 5 }).join(), /least first/);
});

test("a plan worked out is counted as its flights are, people home and all", () => {
  const [sc] = starshipScenarios();
  const answer = (n: number, tankers: number, stores: number, poured_t: number, landed_t: number, fleets: number) =>
    ({ ships: Array.from({ length: fleets }, () => ({ need_t: 1700, push_t: 0, fix_t: 0, landing_t: 0, too_much: true })), poured_t, landed_t, ship_launches: n, tankers, stores, taken_up_t: 0, boiled_t: 0, fullest_t: 0 });
  const answers = [answer(5, 33, 3, 2860, 500, 1), answer(20, 125, 7, 11360, 1960, 2), answer(1, 0, 0, 796.5, 20, 1)];
  const c = countPlanned(sc!, answers);
  assert.deepEqual([c.all.launches, c.all.ships, c.all.people.length, c.all.landed_t], [193, 25, 12, 2460]);
  assert.deepEqual(c.at_base.map((p) => p.people), [12, 4]);
  assert.deepEqual([c.home[0]!.made_t, c.home[0]!.launches], [796.5, 0]);
  // The same days as the pack's own flights, which the script wrote from the same schedule.
  const files = (f: string) => JSON.parse(readFileSync(new URL(`../../../store-packs/starship-to-mars/logs/${f}.json`, import.meta.url), "utf8"));
  const left = files("stm-2028-ship-5").events.find((e: { type?: string }) => e.type === "depart").at_s;
  assert.ok(Math.abs(c.steps[0]!.crossings[4]!.leave_s - left) < 60, "to the minute");
  assert.equal(planWarnings(sc!, answers, (t) => `${t} t`).length, 4, "every fleet's tanks are too small here");
  assert.equal(scenarioSummary(sc!, c, GREGORIAN, () => "Mars").answer, "193 launches to put the first 12 people on Mars");
});
