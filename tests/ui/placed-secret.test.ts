// What players are sent of a thing the GM has put down for themselves alone (Alex's table test, 27 Dec 2026): checked on
// the data that arrives, not on what is drawn. A sealed screen is sent finished scenes and an ordinary one its audience's
// copy of the campaign: neither is ever sent a thing its audience has not been told of, so nobody can dig it out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../../packages/ui-contract/src/session.ts";
import { gmSeat, sharedTableSeat } from "../../packages/ui-contract/src/seat.ts";
import { GmHost, PlayerReplica, SealedHost, SealedReplica, memoryRoom, type Manifest, type Wire } from "../../packages/ui-contract/src/p2p.ts";
import { addSeat, defaultPlan, startIntents } from "../../packages/ui-contract/src/seats.ts";
import { enterFacts, type AuthoredFacts } from "../../packages/ui-contract/src/data-views.ts";
import { groundworkIntent } from "../../packages/ui-contract/src/groundworks.ts";
import { whoLanded } from "../../packages/views/surface/src/built-here.ts";
import { inStep as abreast } from "../../packages/ui-contract/test/in-step.ts";
import { nodeKernel } from "../../packages/ui-contract/test/node-kernel.ts";

const root = new URL("../../", import.meta.url);
const json = (p: string) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const packs = [json("packs/base-physics/pack.json"), json("packages/shell/src/documents/kestrel.player-data.pack.json")];
const facts: AuthoredFacts = json("packages/shell/src/documents/kestrel.player-facts.json");
const universe = { id: "kestrel", seed: "kestrel reach campaign" };
const SYS = "u:kestrel/sys:1";
const TARN = `${SYS}/body:3`;
const SECRET = "Wreck of the Sallow Hand";

/** What a message says in plain text, its copies' packed parts too (canonical CBOR as hex: its texts are UTF-8 as they are). */
function plainly(m: Wire): string {
  return JSON.stringify(m, (_, v) => (typeof v === "string" && v.length > 16 && v.length % 2 === 0 && /^[0-9a-f]+$/.test(v) ? Buffer.from(v, "hex").toString("utf8") : v));
}

async function until(f: () => boolean, what: string) {
  for (let i = 0; i < 1500; i++) {
    if (f()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.fail(`timed out waiting for ${what}`);
}

test("a thing only the GM knows of is in nothing a player's screen is sent, until one press shows it", async () => {
  const ks: ReturnType<typeof nodeKernel>[] = [];
  const kernel = () => (ks.push(nodeKernel()), ks.at(-1)!);
  try {
    const gk = kernel();
    const gm = await Session.open(gk.client, gmSeat(), universe, packs, gk.scratch);
    const version = await gm.kernelVersion();
    const plan = addSeat(defaultPlan(), { label: "Bridge", names: true, sealed: true }, (b) => b);
    const seat = plan.seats.at(-1)!;
    const shared = memoryRoom();
    const host = new GmHost(gm, shared.hub("gm"), { run: "r", kernel: version, app: "a", universe, packs, opening_hash: await gm.stateHash(), clock_yr: 0, seats: plan.seats });
    assert.equal(await enterFacts(gm, facts), null);
    for (const i of startIntents(plan, "u:kestrel", 0)) assert.equal((await gm.send(i)).status, "applied");
    assert.equal((await gm.send({ kind: "set_known", address: TARN, audience: "everyone", landmark: "known", scope: "this", at_yr: 0 })).status, "applied");
    assert.equal((await gm.send({ kind: "set_known", address: TARN, audience: seat.audience, landmark: "known", scope: "this", at_yr: 0 })).status, "applied");

    // "Known to" has a row for the table and one for the role made on the Switchboard.
    gm.setRoles(plan);
    const rows = await gm.knownTo(TARN);
    assert.deepEqual(rows.ok && rows.value.audiences.map((a) => [a.audience, a.label, a.landmark]), [["everyone", "The table", "known"], [seat.audience, "Bridge", "known"]]);

    const room = memoryRoom();
    new SealedHost(gm, host, room.hub("gm"), { seat, scope: SYS, app: "a", clock_yr: 0, data_views: [] });
    const device = room.hub("tablet");
    const heard: string[] = [];
    device.onMessage((m: Wire) => heard.push(JSON.stringify(m)));
    const sealed = new SealedReplica(device, seat.id, { app: "a", now: () => 0 });
    sealed.join();
    const phone = shared.hub("table");
    const sent: string[] = [];
    phone.onMessage((m: Wire) => sent.push(plainly(m)));
    const table = new PlayerReplica(phone, (m: Manifest) => {
      const k = kernel();
      return Session.open(k.client, sharedTableSeat(), m.universe, m.packs, k.scratch);
    }, { kernel: version, app: "a", now: () => 0 });
    table.join();
    await until(() => sealed.status.state === "live" && table.status.state === "live", "both screens");

    const made = await gm.createFrom({ design: { id: "wreck", kind: "wreck", label: "Wreck" }, under: TARN, name: SECRET, known: "gm_only", at_s: 0 });
    assert.ok(made.ok, JSON.stringify(made));
    const it = made.result.address;
    const inStep = async (what: string) => {
      await abreast(host, "table", table, what);
      await new Promise((r) => setTimeout(r, 200));
    };
    // The pit dug for it, by the game master's own hand.
    const pit = { world: TARN, id: "ground-1", name: "Sallow pit", kind: "mine pit", made_for: it, shape: { line: [[10, 20]] as [number, number][], half_width_m: 30, side_m: 20, change: { by_m: -12 } } };
    assert.equal((await gm.send(groundworkIntent(`${TARN}/groundwork:ground-1`, pit, 0))).status, "applied");
    const ground = async (who: string) => {
      const r = await table.session!.groundworksOn({ world: TARN, audience: who });
      return r.ok ? r.works : [];
    };
    await inStep("the table in step");
    for (const who of ["everyone", "gm"]) assert.deepEqual(await ground(who), [], `a player's screen asking as ${who} has the ground as it was`);
    const mine = await gm.groundworksOn({ world: TARN });
    assert.ok(mine.ok && mine.works[0]!.made_for === it, JSON.stringify(mine));
    /** Everything the ordinary screen's own kernel tells it when it asks. */
    const told = async () => {
      const s = table.session!;
      const reads = await Promise.all([s.scene("u:kestrel", { audience: "everyone" }), s.scene(SYS, { audience: "everyone" }), s.scene(it, { audience: "everyone" }), s.scene(SYS, { audience: "everyone", data_view: "survey" })]);
      return JSON.stringify(reads.map((r) => (r.ok ? r.scene.subjects : [])));
    };
    const names = (text: string) => text.includes(SECRET) || text.includes(it);
    assert.ok((await told()).includes("Tarn"), "the world it lies on is known");
    assert.ok(!names(await told()), "an ordinary screen reads of it");
    assert.ok(!names(heard.join("\n")), "a sealed screen was sent it");
    assert.ok(!names(sent.join("\n")) && !/Sallow/i.test(sent.join("\n")), "an ordinary screen was sent it");
    assert.ok(sent.join("\n").includes("Tarn"), "what it was sent can be read here at all");
    // Renamed while hidden, with the place dug for it: a new name is told to those who know the thing, so to nobody yet.
    const RENAMED = "Bride of Ormsk";
    const den = `${TARN}/feature:@sallow-den`;
    assert.equal((await gm.send({ kind: "write", op: "make_thing", ask: { address: den, level: "place", facts: { "feature.kind": "wreck", "place.lat": 0.1, "place.lon": 0.2 }, known: it } })).status, "applied");
    for (const address of [it, den]) assert.equal((await gm.send({ kind: "rename", address, layer: "common", text: RENAMED, at_yr: 0 })).status, "applied");
    await inStep("the table in step after the renaming");
    const called = async (address: string) => {
      const r = await table.session!.readNames(address);
      return r.ok ? JSON.stringify(r.value.names) : "";
    };
    assert.ok(!(await told()).includes(RENAMED) && !heard.join("\n").includes(RENAMED) && !sent.join("\n").includes(RENAMED), "a hidden thing's new name reached a player");
    for (const address of [it, den]) assert.ok(!(await called(address)).includes(RENAMED), "or its names did");
    const all = await table.session!.scene(SYS, { audience: "gm" });
    assert.ok(!all.ok || !names(JSON.stringify(all.scene)), "asking as the GM gets a player nowhere");

    assert.equal((await gm.send({ kind: "set_known", address: it, audience: "everyone", landmark: "known", scope: "this", at_yr: 0 })).status, "applied");
    await inStep("the table in step after the reveal");
    assert.ok(names(await told()), "one press shows the table");
    assert.equal((await told()).split(RENAMED).length > 2, true, "it and its place go by the new name");
    const dug = await ground("everyone");
    assert.deepEqual(dug.map((g) => [g.name, g.made_for]), [["Sallow pit", undefined]], "and the pit dug for it");
    assert.ok(!names(heard.join("\n")) && !heard.join("\n").includes(RENAMED), "and only the table");
    assert.equal((await gm.send({ kind: "set_known", address: it, audience: seat.audience, landmark: "known", scope: "this", at_yr: 0 })).status, "applied");
    await until(() => names(heard.join("\n")), "the sealed screen shown it");
  } finally {
    for (const k of ks) await k.close();
  }
});

test("a landing's mark goes with the ship that landed, and with a secret one where several alike wait overhead", async () => {
  const secret = "u:k/ship:2";
  const session = { knownTo: async (a: string) => ({ ok: true, value: { address: a, audiences: [{ audience: "everyone", label: "The table", landmark: a === secret ? "gm_only" : "known", field: null, inherited: false }] } }) } as never;
  const design = { id: "kittiwake", made: { build: { parts: [1], seed: 2 } } };
  const above = [{ construct: "u:k/ship:0", design: "other" }, { construct: "u:k/ship:1", design: "kittiwake" }, { construct: secret, build: { seed: 2, parts: [1] } }];
  assert.equal(await whoLanded(session, "u:k/ship:9", null, above), "u:k/ship:9", "the party's own");
  assert.equal(await whoLanded(session, undefined, design, above.slice(0, 2)), "u:k/ship:1");
  assert.equal(await whoLanded(session, undefined, design, above), secret);
  assert.equal(await whoLanded(session, undefined, design, above.slice(0, 1)), undefined, "a design with no ship in the record");
  assert.equal(await whoLanded(session, undefined, null, above), undefined, "a stock lander");
});
