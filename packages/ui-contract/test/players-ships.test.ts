// One game master and two players at the same table who know different things (P3D1). What the game master does to a
// ship is seen on every player's own machine: put in orbit, docked, let go, turning, burning. The crew have never been
// shown the station; the spies have. Nothing a screen draws from (its scene, where its ships are, where its worlds are,
// what the system is) says to the crew that there is something they have not been shown.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat, tableSeat, type Seat } from "../src/seat.ts";
import { enterFacts, type AuthoredFacts } from "../src/data-views.ts";
import { GmHost, PlayerReplica, memoryRoom, type Manifest } from "../src/p2p.ts";
import { systemFromPlayer } from "../src/player-system.ts";
import { orbitBodies } from "../src/orbits.ts";
import type { PackDoc } from "../src/physics.ts";
import type { Json } from "../src/json.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);
const json = (p: string) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const universe = { id: "kestrel", seed: "kestrel reach campaign" };
const V3 = readFileSync(new URL("tests/fixtures/v3/synthetic-sol.json", root), "utf8");
/** The campaign's worlds, with an Earth for the ships to go round. */
async function sky(gm: Session) {
  const a = await gm.adopt({ import_v3: V3 });
  assert.ok(a.ok, JSON.stringify(a).slice(0, 400));
  const SYS = a.result.systems[0]!;
  const r = await gm.resolvedSystem(SYS);
  assert.ok(r.ok);
  const named = (n: string) => Object.entries(r.result.facts).find(([, f]) => f["name"] === n || f["v3.name"] === n)?.[0];
  const [EARTH, star] = [named("Earth"), named("Sun")];
  assert.ok(EARTH && star, Object.values(r.result.facts).map((f) => f["name"] ?? f["v3.name"]).join());
    const MARS = `${SYS}/body:mars`;
  const mars = { name: "Mars", parent: star, "body.kind": "planetary-body", "body.mass": 6.417e23, "body.radius": 3.39e6, "orbit.semi_major_axis": 2.279e11, "orbit.eccentricity": 0.0934 };
  assert.equal(await enterFacts(gm, { scope: SYS, at_yr: 0, facts: Object.entries(mars).map(([field, value]) => ({ address: MARS, field, value })) } as unknown as AuthoredFacts), null);
  return { SYS, EARTH, MARS, FERRY: `${SYS}/construct:ferry`, LURK: `${SYS}/construct:lurk` };
}
/** What only those aboard could say of the ferry: known as it is from outside, none of these reach a player. */
const INSIDE: [string, Json][] = [
  ["misc.fuel_left", 0.6251],
  ["construct.crew_max", 7351],
  ["misc.cargo", "ninety crates of silk"],
  ["misc.orders", "run dark for the ring"],
];

test("two players who know different things each see the game master's ships as they know them, and no hint of the rest", async () => {
  const ks: ReturnType<typeof nodeKernel>[] = [];
  const kernel = () => {
    const k = nodeKernel();
    ks.push(k);
    return k;
  };
  try {
    const packs: PackDoc[] = ["packs/base-physics/pack.json", "packs/base-nav/pack.json", "packages/shell/src/documents/kestrel.player-data.pack.json"].map(json);
    const room = memoryRoom();
    const gk = kernel();
    const gm = await Session.open(gk.client, gmSeat(), universe, packs, gk.scratch);
    const version = await gm.kernelVersion();
    const host = new GmHost(gm, room.hub("gm"), { run: "r", kernel: version, app: "a", universe, packs, opening_hash: await gm.stateHash(), clock_yr: 0 });
    const join = (id: string) => {
      const seat: Seat = { ...tableSeat(), id, label: id, audience: id };
      const open = async (m: Manifest) => {
        const k = kernel();
        return Session.open(k.client, seat, m.universe, m.packs, k.scratch);
      };
      const p = new PlayerReplica(room.hub(id), open, { kernel: version, app: "a", now: () => 0, offlineAfterMs: 6000 });
      p.join();
      return p;
    };
    const both = { crew: join("crew"), spies: join("spies") };
    const caughtUp = async () => {
      const at = (p: PlayerReplica) => p.status.state === "live" && (p.status as { seq: number }).seq === host.state().seq;
      for (let i = 0; i < 4000; i++) {
        if (at(both.crew) && at(both.spies)) return;
        await new Promise((r) => setTimeout(r, 10));
      }
      assert.fail(`not caught up: ${JSON.stringify([both.crew.status, both.spies.status])}`);
    };

    const { SYS, EARTH, MARS, FERRY, LURK } = await sky(gm);
    assert.equal(
      await enterFacts(gm, {
        scope: SYS,
        at_yr: 0,
        facts: [
          { address: FERRY, field: "name", value: "Ferry" },
          { address: FERRY, field: "construct.mass", value: 1.1e5 },
          { address: FERRY, field: "construct.design", value: { design: "kittiwake" } },
          { address: FERRY, field: "construct.state", value: { state: "landing", from: "cruise", since_s: 0, s: 40 } },
          ...INSIDE.map(([field, value]) => ({ address: FERRY, field, value })),
          { address: LURK, field: "name", value: "Lurking Station" },
          { address: LURK, field: "construct.mass", value: 4e6 },
        ],
      } as unknown as AuthoredFacts),
      null,
    );
    const t = 0;
    for (const construct of [LURK, FERRY]) {
      const w = await gm.logFlight({ construct, at_s: t, piece: { from_s: t, mark: "authored", state: { kind: "orbit", around: EARTH, elements: { a_m: 7.1e6, e: 0, epoch_s: t } } } as unknown as Json });
      assert.ok(w.ok, JSON.stringify(w));
    }
    const knows = async (audience: string, address: string, landmark: string) => {
      const r = await gm.send({ kind: "set_known", address, audience, landmark, scope: "this", at_yr: 0, at_s: "0" } as Parameters<typeof gm.send>[0]);
      assert.equal(r.status, "applied", JSON.stringify(r));
    };
    for (const who of ["crew", "spies"]) for (const what of [EARTH, FERRY]) await knows(who, what, "known");
    await knows("crew", LURK, "gm_only");
    await knows("spies", LURK, "known");
    await caughtUp();

    /** Everything one player's picture is drawn from, as its page asks for it. */
    const picture = async (p: PlayerReplica, at_s: number) => {
      const s = p.session!;
      const [scene, ships, system] = await Promise.all([s.scene(SYS), s.shipsAt({ at_s, system: SYS }), s.resolvedSystem(SYS)]);
      assert.ok(scene.ok && ships.ok && system.ok, JSON.stringify([scene, ships, system]).slice(0, 800));
      const chart = systemFromPlayer(scene.scene)!;
      const now = (await s.campaignNow()) as { ok: boolean; at_s?: bigint | string };
      const at = BigInt(now.at_s ?? 0n);
      const orbits = await s.orbitsAt(SYS, [at], orbitBodies(chart, at));
      return { ships: ships.ships.ships, count: ships.ships, all: JSON.stringify([scene.scene, ships.ships, system.result, chart, orbits], (_, v) => (typeof v === "bigint" ? String(v) : v)) };
    };
    const HINTS = /lurk/i;
    const ferry = (r: Awaited<ReturnType<typeof picture>>) => r.ships.find((s) => s.construct === FERRY) as unknown as Record<string, any>;

    // In orbit: the crew see one ship, the spies two.
    let [crew, spies] = [await picture(both.crew, t + 10), await picture(both.spies, t + 10)];
    assert.equal(crew.ships.length, 1);
    assert.equal(spies.ships.length, 2);
    assert.doesNotMatch(crew.all, HINTS);

    // What the ferry looks like is told; what is inside it is not.
    for (const r of [crew, spies]) {
      assert.match(r.all, /kittiwake/);
      assert.match(r.all, /"state":"landing"/);
      for (const [, v] of INSIDE) assert.ok(!r.all.includes(JSON.stringify(v)), `kept back: ${JSON.stringify(v)}`);
    }

    // Docked at the station: the spies see it held there; the crew see a ship on that orbit.
    const berth = { at_m: [76, 0, 14], x: [0, 0, 1], y: [0, 1, 0], out: [0, 0, 1] };
    const docked = await gm.attachCraft({ address: FERRY, on: LURK, place: "outside", port: "lock", own_port: "tail", berth, system: SYS, at_s: t + 100 } as unknown as Parameters<typeof gm.attachCraft>[0]);
    assert.ok(docked.ok, JSON.stringify(docked));
    await caughtUp();
    [crew, spies] = [await picture(both.crew, t + 200), await picture(both.spies, t + 200)];
    assert.equal(ferry(spies).held.on, LURK);
    assert.equal(ferry(crew).held, undefined);
    assert.equal(ferry(crew).kind, "orbit");
    assert.equal(ferry(crew).with, EARTH);
    assert.ok(ferry(crew).near, "it is drawn beside its world as any ship is");
    assert.deepEqual(ferry(crew).r_m, ferry(spies).r_m, "both see it in the same place");
    assert.doesNotMatch(crew.all, HINTS);

    // Let go, then a burn: both see the engines lit, on their own machines.
    assert.ok((await gm.detachCraft({ address: FERRY, system: SYS, at_s: t + 300 } as unknown as Parameters<typeof gm.detachCraft>[0])).ok);
    await caughtUp();
    [crew, spies] = [await picture(both.crew, t + 400), await picture(both.spies, t + 400)];
    assert.equal(ferry(spies).held, undefined);
    assert.equal(ferry(crew).kind, ferry(spies).kind);
    assert.doesNotMatch(crew.all, HINTS);

    // Off to Mars under steady thrust: both see it burn, as it burns. Only the spies know of Mars, so only they hear of it.
    await knows("spies", MARS, "known");
    await knows("crew", MARS, "gm_only");
    const course = { from: "Earth", to: "Mars", course: "torch", wait_days: 0.01, home_days: 6, means: "course" };
    const off = await gm.commitFlight({ construct: FERRY, legs: [{ from_s: t + 600, to_s: t + 600 + 6 * 86400, mark: "planned", state: { kind: "course", course: { kind: "planned", course } } }] as unknown as Json[], accel_g: 1, at_s: t + 600, system: SYS });
    assert.ok(off.ok, JSON.stringify(off));
    await caughtUp();
    const away = t + 600 + 3600;
    [crew, spies] = [await picture(both.crew, away), await picture(both.spies, away)];
    assert.ok(ferry(spies).burn, JSON.stringify(ferry(spies)));
    assert.deepEqual(ferry(crew).burn, ferry(spies).burn);
    assert.deepEqual(ferry(crew).r_m, ferry(spies).r_m);
    assert.match(JSON.stringify(ferry(spies)), /Mars/);
    assert.ok(!crew.all.includes(MARS) && !/mars/i.test(crew.all), JSON.stringify(ferry(crew)));

    // Hidden, the ship leaves the crew's screens and their counts.
    await knows("crew", FERRY, "gm_only");
    await caughtUp();
    crew = await picture(both.crew, t + 500);
    assert.deepEqual([crew.ships.length, crew.count.elsewhere.length, crew.count.held_elsewhere ?? 0], [0, 0, 0]);
    assert.doesNotMatch(crew.all, /lurk|ferry|kittiwake/i);
  } finally {
    for (const k of ks) await k.close();
  }
});

test("a campaign whose data views tell no design still shows a known ship as a mark, and says no more", async () => {
  const ks: ReturnType<typeof nodeKernel>[] = [];
  try {
    const views = json("packages/shell/src/documents/kestrel.player-data.pack.json");
    const plain = JSON.parse(JSON.stringify(views).replaceAll('"construct.design":"scanned",', "").replaceAll('"construct.state":"scanned",', ""));
    assert.notDeepEqual(plain, views);
    const packs: PackDoc[] = [json("packs/base-physics/pack.json"), json("packs/base-nav/pack.json"), plain];
    const open = (seat: Seat) => {
      const k = nodeKernel();
      ks.push(k);
      return Session.open(k.client, seat, universe, packs, k.scratch);
    };
    const [gm, player] = [await open(gmSeat()), await open({ ...tableSeat(), id: "crew", label: "crew", audience: "crew" })];
    const { SYS, EARTH, FERRY } = await sky(gm);
    const facts = [
      { address: FERRY, field: "name", value: "Ferry" },
      { address: FERRY, field: "construct.mass", value: 1.1e5 },
      { address: FERRY, field: "construct.design", value: { design: "kittiwake" } },
    ];
    assert.equal(await enterFacts(gm, { scope: SYS, at_yr: 0, facts } as unknown as AuthoredFacts), null);
    assert.ok((await gm.logFlight({ construct: FERRY, at_s: 0, piece: { from_s: 0, mark: "authored", state: { kind: "orbit", around: EARTH, elements: { a_m: 7.1e6, e: 0, epoch_s: 0 } } } as unknown as Json })).ok);
    for (const address of [EARTH, FERRY]) assert.equal((await gm.send({ kind: "set_known", address, audience: "crew", landmark: "known", scope: "this", at_yr: 0, at_s: "0" } as Parameters<typeof gm.send>[0])).status, "applied");
    const kept = await gm.exportChronicle();
    assert.ok(kept.ok && (await player.importChronicle(kept.export)).ok);
    const [scene, ships] = [await player.scene(SYS), await player.shipsAt({ at_s: 10, system: SYS })];
    assert.ok(scene.ok && ships.ok, JSON.stringify([ships, scene]).slice(0, 900));
    assert.equal(ships.ships.ships[0]?.construct, FERRY);
    assert.ok(ships.ships.ships[0]?.near, "it has its place");
    const all = JSON.stringify([scene.scene, ships.ships], (_, v) => (typeof v === "bigint" ? String(v) : v));
    assert.doesNotMatch(all, /kittiwake|construct\.design/);
  } finally {
    for (const k of ks) await k.close();
  }
});
