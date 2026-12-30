// A mission plan made by hand (MS5) with a real kernel: a copy of a pack's plan changes nothing it was not asked to,
// a trip home keeps its ships however the list is moved, dates move what they say they move, and a plan made from
// blank is worked out, saved where the screen finds it, and flown.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  addPart, askScenario, canChange, canFly, countPlanned, draftFaults, fliesOf, flyScenario, heldFiles, keptPlan, lookUp, packScenarios, pencilOf, planKind, planTells, planText, setField, withFlown,
  type Changed, type Draft, type Json, type MadeDoc, type PackDoc, type PlanHere, type Scenario,
} from "../src/index.ts";
import { movePart, removePart } from "../src/making.ts";
import { gmSeat } from "../src/seat.ts";
import { Session } from "../src/session.ts";
import { nodeKernel } from "./node-kernel.ts";

const json = (p: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../${p}`, import.meta.url)), "utf8"));
const PLANS = json("store-packs/starship-to-mars/pack.json").provides.other.scenarios as Scenario[];
const [EARTH, MARS, MOON] = ["u:sol/sys:sun/body:earth", "u:sol/sys:sun/body:mars", "u:sol/sys:sun/body:earth/body:moon"];
const here: PlanHere = {
  worlds: [{ value: EARTH, word: "Earth", radius_m: 6.371e6 }, { value: MARS, word: "Mars", radius_m: 3.39e6 }, { value: MOON, word: "Moon", radius_m: 1.737e6, moon: true }],
  ships: [{ value: "design:a.ship", word: "A ship" }],
  at_s: 0,
};
const K = planKind(() => here);
const doc = (sc: unknown) => structuredClone(sc) as MadeDoc;
/** What the desk does with a change. */
const did = (d: Draft, r: Changed): Draft => {
  assert.ok(r.ok, r.ok ? "" : r.why);
  return { ...r.draft, doc: K.settle!(r.draft.doc, d.doc) };
};
const set = (d: Draft, part: string | null, field: string, value: Json | undefined) => did(d, setField(K, d, part, field, value));
const kept = (d: Draft) => keptPlan(d.doc) as unknown as Scenario;
const read = (d: Draft, part: string, field: string) => {
  const on = lookUp(K, d, part)!;
  const r = on.sheet.find((x) => x.at === field)!;
  return r.read ? r.read(on.value, on.within) : undefined;
};
const broken = (d: Draft) => draftFaults(K, d, K.holds!([])).filter((f) => f.level === "broken").map((f) => f.words);
const yours = (...plans: Scenario[]) => ({ format: "sse.pack/2", id: "campaign.yours", version: "0.0.7", kind: ["universe"], licence: "CC-BY-4.0", provides: { other: { scenarios: plans } } }) as unknown as PackDoc;

let k: ReturnType<typeof nodeKernel>;
let session: Session;
before(async () => {
  k = nodeKernel();
  session = await Session.open(k.client, gmSeat(), { id: "plan", seed: "plan" }, ["base-physics", "base-reference"].map((n) => json(`packs/${n}/pack.json`)) as never);
});
after(() => k.close());

const ids = (sc: Scenario) => [...sc.steps, ...(sc.home ?? [])].flatMap((s) => s.plan!.fleets.map((f) => delete f.id));

for (const sc of PLANS)
  test(`${sc.name}: a copy opened and kept is the same plan, and comes to the same launches`, async () => {
    const d = pencilOf(K, doc(sc));
    assert.deepEqual(broken(d), []);
    const mine = kept(d);
    const [a, b] = [countPlanned(sc, await askScenario(session, sc)), countPlanned(mine, await askScenario(session, mine))];
    assert.deepEqual(b, a);
    // Only the fleets' ids, how a trip home names one, and the pack's own sliders are different.
    for (const h of mine.home ?? []) {
      const c = h.plan!.flying!.came!;
      c.fleet = mine.steps.find((s) => s.id === c.step)!.plan!.fleets.findIndex((f) => f.id === c.fleet);
    }
    ids(mine);
    const { figures: _, ...was } = structuredClone(sc);
    assert.deepEqual(mine, was);
  });

test("a trip home keeps its ships when the list is moved, and says when they are gone", () => {
  let d = pencilOf(K, doc(PLANS[0]));
  const step = d.parts[1]!;
  const home = d.parts.at(-1)!.id;
  const came = read(d, home, "came");
  assert.equal(came, "people-2031/ships-2");
  d = did(d, movePart(K, d, `${step.id}/${step.items[1]}`, -1));
  assert.equal(kept(d).steps[1]!.plan!.fleets[0]!.id, "ships-2");
  assert.equal(read(d, home, "came"), came);
  assert.ok(!draftFaults(K, d, K.holds!([])).length);
  d = did(d, removePart(K, d, `${step.id}/${step.items[1]}`));
  assert.deepEqual(draftFaults(K, d, K.holds!([])).map((f) => [f.level, f.words, f.part]), [["warned", "The ships it brought home are gone from the plan", home]]);
});

test("dates: a step's first day moves everything in it, a ship's own moves it and the tankers' last day", () => {
  let d = pencilOf(K, doc(PLANS[0]));
  const { id, items } = d.parts[0]!;
  const f = `${id}/${items[0]}`;
  assert.deepEqual([read(d, id, "starts"), read(d, f, "leaves"), read(d, f, "lands")], ["2028-08-10", "2028-12-08", "2029-07-16"]);
  const was = kept(d).steps[0]!.plan!;
  d = set(d, f, "leaves", "2028-12-18");
  let p = kept(d).steps[0]!.plan!;
  assert.deepEqual([p.fleets[0]!.ship.leaves_day, p.stores!.to_day, p.fleets[0]!.lands_day], [was.fleets[0]!.ship.leaves_day! + 10, was.stores!.to_day + 10, was.fleets[0]!.lands_day]);
  d = set(d, id, "starts", "2028-08-20");
  assert.deepEqual([read(d, f, "leaves"), read(d, f, "lands")], ["2028-12-28", "2029-07-26"]);
  p = kept(d).steps[0]!.plan!;
  assert.equal(p.starts_s, was.starts_s + 10 * 86400, "at the same time of day");
});

test("a landing is a push or a fuel, the one written last; stores come and go with their count", () => {
  let d = pencilOf(K, doc(PLANS[0]));
  const { id, items } = d.parts[0]!;
  const f = `${id}/${items[0]}`;
  const land = () => kept(d).steps[0]!.plan!.fleets[0]!.ship.landing;
  d = set(d, f, "ship.landing.push_km_s", 1.2);
  assert.deepEqual(land(), { push_km_s: 1.2, spare: 0.1 });
  d = set(d, f, "ship.landing.fuel_t", 60);
  assert.deepEqual(land(), { fuel_t: 60, load_t: 100, spare: 0.1 });
  d = set(d, f, "ship.landing.fuel_t", undefined);
  assert.equal(land(), undefined);
  d = set(d, id, "stores", 0);
  assert.equal(kept(d).steps[0]!.plan!.stores, undefined);
  d = set(d, id, "stores", 2);
  assert.equal(kept(d).steps[0]!.plan!.stores!.count, 2);
});

test("a plan made from blank: what stops it is said, then it is worked out, found by the screen and flown", async () => {
  let d = pencilOf(K, { ...K.blank(), id: "plan-1" });
  assert.deepEqual(broken(d), ["It needs a name", "Choose where it leaves from", "Choose where it goes"]);
  assert.ok(planTells(d.doc), "it is worked out before it has a name");
  d = set(d, null, "name", "Our Moon run");
  d = set(d, null, "from", EARTH);
  d = set(d, null, "to", MOON);
  assert.deepEqual(broken(d), []);
  assert.ok(kept(d).steps[0]!.plan!.flying!.circles, "a moon: once round before landing");
  const step = d.parts[0]!.id;
  d = set(d, step, "stores", 1);
  let r = addPart(K, d, { inside: step });
  d = did(d, r);
  const crew = (r as { part: string }).part;
  d = set(d, crew, "name", "Crew");
  d = set(d, crew, "people", 4);
  r = addPart(K, d, { kind: "step" });
  d = did(d, r);
  r = addPart(K, d, { kind: "home" });
  d = did(d, r);
  assert.deepEqual(draftFaults(K, d, K.holds!([])).map((f) => f.words), ["Choose which ships come home"]);
  d = set(d, (r as { part: string }).part, "came", "step-1/ships-2");
  const sc = JSON.parse(JSON.stringify({ ...kept(d), id: "plan-1" })) as Scenario;
  assert.deepEqual([sc.steps.map((s) => s.id), sc.home!.map((s) => s.id)], [["step-1", "step-2"], ["step-3"]]);
  assert.ok(!JSON.stringify(sc).includes('"kind"'), "nothing of the draft's own is saved");

  const pack = yours(sc);
  const { found, problems } = packScenarios([pack]);
  assert.deepEqual(problems, []);
  const got = found[0]!.scenarios[0]!;
  assert.ok(canChange(got) && canFly(got), "it has sliders and can be flown");
  assert.ok(got.figures!.every((f) => f.least < f.most && f.least > 0));

  const answers = await askScenario(session, got, true);
  assert.deepEqual(answers.map((a) => a.why ?? ""), ["", "", ""]);
  const count = countPlanned(got, answers);
  assert.equal(count.all.people.length, 4);
  assert.ok(count.all.tankers > 0 && count.all.launches === count.all.tankers + count.all.stores + 3);

  const flown = flyScenario(pack, got, answers, {}, got) as PackDoc;
  assert.ok(!("why" in flown), JSON.stringify(flown).slice(0, 200));
  assert.equal(fliesOf(flown)!.plan, planText(got));
  assert.equal((flown as unknown as { requires?: unknown }).requires, undefined, "it does not hang on this version of yours");
  assert.deepEqual(withFlown([pack, flown]), [pack, flown], "yours has no flights to stand in for, so both are read");
  // With a pack that has flights of its own, the two are read as one and none of that pack's are lost.
  const other = { id: "fan.has-flights", provides: { other: { crews: "crews.json", dates: { count_from: "present" }, contents: { "crews.json": { people: [{ id: "P1" }], aboard: [] }, "logs/index.json": { logs: [{ construct: "theirs", path: "theirs.json" }] } } } } };
  const [one, ...rest] = withFlown([other, pack, flown]);
  assert.deepEqual(rest, [pack]);
  const both = (heldFiles(one)!("logs/index.json") as unknown as { logs: { construct: string }[] }).logs;
  assert.deepEqual([both[0]!.construct, both.length], ["theirs", 1 + (heldFiles(flown)!("logs/index.json") as unknown as { logs: unknown[] }).logs.length]);
  const held = heldFiles(flown)!;
  const logs = (held("logs/index.json") as unknown as { logs: { path: string }[] }).logs.map((x) => held(`logs/${x.path}`)!);
  assert.equal(logs.filter((l) => /-ship-/.test(String((l as { construct?: unknown }).construct))).length, 3, "the crew's ship is the one that comes home");
  const h = await session.holdFlights({ source: "history", logs, count_from: "present" });
  assert.ok(h.ok && !h.skipped.length, JSON.stringify(h).slice(0, 300));
});

test("another world takes its own orbits, and the places typed stay", () => {
  let d = pencilOf(K, { ...K.blank(), id: "plan-1", from: EARTH, to: MARS });
  d = set(d, d.parts[0]!.id, "plan.flying.lands.lat_deg", 40);
  assert.equal(kept(d).steps[0]!.plan!.flying!.circles, undefined);
  d = set(d, null, "from", MOON);
  const f = kept(d).steps[0]!.plan!.flying!;
  assert.deepEqual([f.orbit.a_m, f.lands.lat_deg], [2_037_000, 40]);
});

test("a pack's plan opened where the Solar System has an address of its own goes between that Earth and Mars", () => {
  const there: PlanHere = { ...here, worlds: here.worlds.map((w) => ({ ...w, value: w.value.replace("u:sol/", "u:campaign-7/") })) };
  const T = planKind(() => there);
  const d = pencilOf(T, doc(PLANS[0]));
  assert.deepEqual([d.doc.from, d.doc.to], [EARTH, MARS].map((a) => a.replace("u:sol/", "u:campaign-7/")));
  // The same worlds, so nothing of the road is made again; and a world this system lacks is left as written.
  const flying = (x: unknown) => (x as Scenario).steps.map((s) => s.plan!.flying);
  assert.deepEqual(flying(d.doc), flying(pencilOf(K, doc(PLANS[0])).doc));
  assert.equal(pencilOf(planKind(() => ({ ...there, worlds: [] })), doc(PLANS[0])).doc.to, MARS);
});
