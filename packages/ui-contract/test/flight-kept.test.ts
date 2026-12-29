// A ship made the party's again is taken up as its flight log has it (P3D1), against the real kernel: waiting, under
// way, arrived, or drifting after a flight was broken off, it is where it was left and on the flight it was on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { enterFacts, type AuthoredFacts } from "../src/data-views.ts";
import { flightInLog, whereShipIs } from "../src/flight-kept.ts";
import { flyParty } from "../src/flight.ts";
import { shipDesignsHere } from "../src/ship-design.ts";
import type { PackDoc } from "../src/physics.ts";
import type { Json } from "../src/json.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);
const json = (p: string) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const DAY = 86400;

test("a ship taken up by the party keeps the flight its log has it on", async () => {
  const k = nodeKernel();
  try {
    const packs: PackDoc[] = ["packs/base-physics/pack.json", "packs/base-nav/pack.json", "packs/base-manifest/pack.json"].map(json);
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "kestrel reach campaign" }, packs, k.scratch);
    const a = await s.adopt({ import_v3: readFileSync(new URL("tests/fixtures/v3/synthetic-sol.json", root), "utf8") });
    assert.ok(a.ok);
    const SYS = a.result.systems[0]!;
    const all = await s.resolvedSystem(SYS);
    assert.ok(all.ok);
    const named = (n: string) => Object.entries(all.result.facts).find(([, f]) => f["name"] === n || f["v3.name"] === n)![0];
    const EARTH = named("Earth");
    const MARS = `${SYS}/body:mars`;
    const put = async (address: string, facts: Record<string, unknown>) => assert.equal(await enterFacts(s, { scope: SYS, at_yr: 0, facts: Object.entries(facts).map(([field, value]) => ({ address, field, value })) } as unknown as AuthoredFacts), null);
    await put(MARS, { name: "Mars", parent: named("Sun"), "body.kind": "planetary-body", "body.mass": 6.417e23, "body.radius": 3.39e6, "orbit.semi_major_axis": 2.279e11, "orbit.eccentricity": 0.0934 });
    const SHIP = `${EARTH}/construct:kite`;
    const t0 = 0;
    // No log: it is at the place its address says.
    assert.deepEqual(await whereShipIs(s, SHIP, SYS, t0), { at: EARTH });
    const leg = (from: string, to: string, from_s: number, days: number) => ({ from_s, to_s: from_s + days * DAY, mark: "planned", state: { kind: "course", course: { kind: "planned", course: { from, to, course: "torch", wait_days: 2, home_days: days, means: "course" } } }, tanks: { "fuel.propellant": from === EARTH ? 40000 : 30000 } }) as Json;
    const flown = await flyParty(s, { party: { ship: SHIP, name: "Kite", nav: { accel_g: 1 } }, legs: [leg(EARTH, MARS, t0, 12), leg(MARS, EARTH, t0 + 12 * DAY, 12)], where: { system: SYS }, at_s: t0, stops: [MARS, EARTH] });
    assert.ok(flown.ok, JSON.stringify(flown));
    const as = ({ legs, ...f }: NonNullable<ReturnType<typeof flightInLog>>) => ({ ...f, legs: legs.map(({ from, to, from_s, leave_s, to_s, course, tanks }) => ({ from, to, from_s, leave_s, to_s, course, tanks })) });
    const at = async (days: number) => {
      const w = await whereShipIs(s, SHIP, SYS, t0 + days * DAY);
      if (w.flight) assert.deepEqual(as(w.flight), as(flown.flight), `the flight as it was committed, ${days} days on`);
      return [w.at, !!w.flight];
    };
    assert.deepEqual(await at(1), [EARTH, true], "waiting to leave");
    assert.deepEqual(await at(6), ["", true], "under way");
    assert.deepEqual(await at(13), [MARS, true], "at its stop, to go on");
    assert.deepEqual(await at(30), [EARTH, false], "home, the flight done");
    // Broken off on the way: it drifts, on no flight.
    const c = await s.changeFlight!({ construct: SHIP, change: "cancel", when_s: t0 + 6 * DAY, at_s: t0 + 6 * DAY, system: SYS } as never);
    assert.ok(c.ok, JSON.stringify(c));
    assert.deepEqual(await at(7), ["", false], "it drifts");
  } finally {
    await k.close();
  }
});

test("the app's own ship is one a ship can be built to, and the kernel sums it", async () => {
  const k = nodeKernel();
  try {
    const packs: PackDoc[] = ["packs/base-physics/pack.json", "packs/base-nav/pack.json"].map(json);
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "kestrel reach campaign" }, packs, k.scratch);
    const r = await s.shipSums({ design: "kittiwake", aboard: {} } as never);
    assert.ok(r.ok, JSON.stringify(r).slice(0, 300));
    const rec = r.sums.record as unknown as { accel_g: number; exhaust_km_s: number; dry_t: number };
    assert.ok(rec.accel_g > 1 && rec.exhaust_km_s === 9.8 && rec.dry_t > 40, JSON.stringify(rec));
    // Off a page there is no parts file to read, and the list is the campaign's and its packs' alone.
    assert.deepEqual(await shipDesignsHere(s), []);
  } finally {
    await k.close();
  }
});
