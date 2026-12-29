// "Fly it" (MS4) with a real kernel: a plan's flights, written as logs, come to the totals the plan itself was worked out
// at when the same count reads them as reads any pack's; the kernel flies every one; and the pack's own flights that the
// plan stands in for are out of the way, and back again without it.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { bundlePack, heldFiles } from "../src/pack-bundle.ts";
import { fliesOf, flownBy, flyScenario, withFlown } from "../src/scenario-flights.ts";
import { askScenario, changedScenario, countPlanned, countScenario, flightBooks, type FlightBooks, type FleetPlan, type Scenario, type ScenarioCount } from "../src/scenario.ts";
import type { PackDoc } from "../src/physics.ts";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { enterSol } from "../src/sol.ts";
import { nodeKernel } from "./node-kernel.ts";

const at = (p: string) => fileURLToPath(new URL(`../../../${p}`, import.meta.url));
const json = (p: string) => JSON.parse(readFileSync(at(p), "utf8"));
const dir = "store-packs/starship-to-mars/";
const paths = readdirSync(at(dir), { recursive: true, encoding: "utf8" }).filter((p) => p.endsWith(".json") && p !== "pack.json");
const STARSHIP = bundlePack(json(`${dir}pack.json`), (p) => json(dir + p), (d) => paths.filter((p) => p.startsWith(d))).pack as unknown as PackDoc;
const plans = (STARSHIP.provides as unknown as { other: { scenarios: Scenario[] } }).other.scenarios;

let k: ReturnType<typeof nodeKernel>;
let session: Session;
before(async () => {
  k = nodeKernel();
  session = await Session.open(k.client, gmSeat(), { id: "fly", seed: "fly" }, ["base-physics", "base-reference"].map((n) => json(`packs/${n}/pack.json`)) as never);
});
after(() => k.close());

/** Fly a plan, and count it both ways. */
async function flown(sc: Scenario, figures: Record<string, number>): Promise<{ doc: PackDoc; planned: ScenarioCount; read: ScenarioCount; answers: FleetPlan[] }> {
  const changed = changedScenario(sc, figures);
  const answers = await askScenario(session, changed, true);
  const doc = flyScenario(STARSHIP, changed, answers, figures);
  assert.ok(!("why" in doc), JSON.stringify(doc).slice(0, 300));
  const calendar = (STARSHIP.provides as { other?: { calendar?: unknown } }).other!.calendar;
  const books = flightBooks({ ...doc, provides: { other: { ...(doc.provides as { other: object }).other, calendar, crews: "crews.json", files: { catalogue: "catalogue.json" } } } });
  assert.ok(!("why" in books), JSON.stringify(books).slice(0, 200));
  return { doc, planned: countPlanned(changed, answers), read: countScenario(books as FlightBooks, changed), answers };
}

const near = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`);

for (const [i, figures] of [[0, {}], [0, { tanker: 200, cargo: 150 }], [1, { tanker: 150 }], [2, {}]] as [number, Record<string, number>][]) {
  test(`${plans[i]!.name}${Object.keys(figures).length ? ", changed," : ""} flies as many as it plans`, async () => {
    const { doc, planned, read } = await flown(plans[i]!, figures);
    for (const [s, was] of [...read.steps, ...read.home].map((s, j) => [s, [...planned.steps, ...planned.home][j]!] as const)) {
      assert.deepEqual([s.launches, s.tankers, s.stores, s.ships, s.people.length, s.crossings.length], [was.launches, was.tankers, was.stores, was.ships, was.people.length, was.crossings.length], s.id);
      near(s.poured_t, was.poured_t, 0.1, `${s.id} poured`);
      near(s.taken_up_t, was.taken_up_t, 0.1, `${s.id} taken up`);
      near(s.landed_t, was.landed_t, 0.1, `${s.id} landed`);
      near(s.boiled_t, was.boiled_t, 1, `${s.id} boiled away`);
      near(s.made_t, was.made_t, 0.1, `${s.id} made there`);
      s.crossings.forEach((c, j) => (near(c.leave_s, was.crossings[j]!.leave_s, 1, "leaves"), near(c.arrive_s, was.crossings[j]!.arrive_s, 1, "lands")));
    }
    if (plans[i]!.base) assert.deepEqual(read.at_base.map((x) => x.people), planned.at_base.map((x) => x.people), "who is at the base");
    // Each log runs forward without a gap, and nothing is sent before it is there.
    const held = heldFiles(doc)!;
    for (const row of (held("logs/index.json") as unknown as { logs: { path: string }[] }).logs) {
      const l = held(`logs/${row.path}`) as unknown as { construct: string; pieces: { from_s: number; to_s?: number; state: { kind: string } }[]; events: { at_s: number }[] };
      l.pieces.forEach((p, j) => {
        assert.ok(Number.isSafeInteger(p.from_s), l.construct);
        if (j) assert.equal(p.from_s, l.pieces[j - 1]!.to_s, `${l.construct} piece ${j}`);
        if (p.to_s !== undefined) assert.ok(p.to_s - p.from_s > 60, `${l.construct} piece ${j} (${p.state.kind}) lasts ${p.to_s - p.from_s} s`);
      });
    }
    // The kernel holds every log it is given.
    const r = await session.holdFlights({ source: "history", logs: (held("logs/index.json") as unknown as { logs: { path: string }[] }).logs.map((x) => held(`logs/${x.path}`)!), count_from: "present" });
    assert.ok(r.ok && !r.skipped.length, JSON.stringify(r).slice(0, 400));
  });
}

test("the pack's own flights step aside for the plan's, and only those", async () => {
  const { doc } = await flown(plans[0]!, { tanker: 200 });
  const out = flownBy(STARSHIP, plans[0]!);
  const [one, ...rest] = withFlown([STARSHIP, doc]);
  assert.equal(rest.length, 0);
  assert.equal((one as PackDoc).id, STARSHIP.id);
  assert.equal(withFlown([STARSHIP, doc])[0], one, "read once");
  const rows = (p: unknown) => (heldFiles(p)!("logs/index.json") as unknown as { logs: { construct: string; path: string }[] }).logs.map((r) => r.construct);
  const [own, now] = [rows(STARSHIP), rows(one)];
  assert.ok(own.filter((c) => !out.includes(c)).every((c) => now.includes(c)) && !now.some((c) => out.includes(c)));
  for (const kept of ["stm-arcadia-base", "stm-transfer-target", "stm-2033-ship-1"]) assert.ok(now.includes(kept), `${kept} stays`);
  for (const gone of ["stm-2028-ship-1", "stm-2031-ship-20", "stm-tanker-1", "stm-depot-1", "stm-booster-starbase-1", "stm-rocket-starbase-1"]) assert.ok(out.includes(gone), `${gone} steps aside`);
  const crew = heldFiles(one)!("crews.json") as unknown as { people: { id: string }[]; aboard: { person: string; on: string }[] };
  assert.ok(!crew.aboard.some((a) => out.includes(a.on)) && !crew.people.some((p) => p.id === "STM-first-1"), "the seats on its ships go with them");
  assert.ok(crew.people.some((p) => p.id === "STM-26-1") && crew.people.filter((p) => p.id.startsWith("FLY-")).length === 12);
  assert.deepEqual(withFlown([STARSHIP]), [STARSHIP]);
  assert.deepEqual(fliesOf(doc)!.figures, { tanker: 200 });
});

test("a plan that cannot be filled, or sends nobody, says why and flies nothing", async () => {
  const sc = plans[0]!;
  const answers = await askScenario(session, sc, true);
  assert.match(JSON.stringify(flyScenario(STARSHIP, sc, answers.map((a, i) => (i ? a : { ...a, why: "It boils away." })), {})), /Robots build the base: It boils away/);
  const bare = structuredClone(sc);
  delete bare.steps[0]!.plan!.flying;
  assert.match(JSON.stringify(flyScenario(STARSHIP, bare, answers, {})), /does not say where its ships go/);
});

test("on the real Solar System every ship is where the plan has it", async () => {
  const s = await Session.open(k.scratch(), gmSeat(), { id: "sol", seed: "sky" }, ["base-physics", "base-reference", "base-sol"].map((n) => json(`packs/${n}/pack.json`)) as never);
  await enterSol(s, plans[0]!.from.split("/").slice(0, 2).join("/"));
  for (const sc of [plans[0]!, plans[2]!]) {
    const { doc, planned } = await flown(sc, {});
    const held = heldFiles(doc)!;
    const logs = (held("logs/index.json") as unknown as { logs: { path: string }[] }).logs.map((x) => held(`logs/${x.path}`)!);
    const system = sc.from.split("/").slice(0, 2).join("/");
    await s.holdFlights({ source: "history", system, logs, count_from: "present" });
    const kinds = async (at_s: number) => {
      const r = await s.shipsAt({ at_s, system });
      assert.ok(r.ok, JSON.stringify(r).slice(0, 300));
      return r.ships.ships;
    };
    const out = [...planned.steps, ...planned.home].flatMap((x) => x.crossings);
    for (const c of out) {
      const going = (await kinds((c.leave_s + c.arrive_s) / 2)).filter((x) => x.kind === "course" && x.r_m.every(Number.isFinite));
      const due = out.filter((o) => o.leave_s < (c.leave_s + c.arrive_s) / 2 && (c.leave_s + c.arrive_s) / 2 < o.arrive_s).length;
      assert.ok(going.length >= due, `${sc.id}: ${going.length} on their way of ${due}`);
      assert.ok(!going.some((x) => /no way|cannot|not solved/i.test(x.words)), going.map((x) => x.words).join("; "));
    }
  }
});
