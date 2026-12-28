// What players are sent of a thing the GM has put down for themselves alone (Alex's table test, 27 Dec 2026): checked on
// the data that arrives, not on what is drawn. A sealed screen's wire never holds it; an ordinary screen, which runs the
// campaign for itself from the GM's record, is told nothing of it by its own kernel, whatever it reads.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../../packages/ui-contract/src/session.ts";
import { gmSeat, sharedTableSeat } from "../../packages/ui-contract/src/seat.ts";
import { GmHost, PlayerReplica, SealedHost, SealedReplica, memoryRoom, type Manifest, type Wire } from "../../packages/ui-contract/src/p2p.ts";
import { addSeat, defaultPlan, startIntents } from "../../packages/ui-contract/src/seats.ts";
import { enterFacts, type AuthoredFacts } from "../../packages/ui-contract/src/data-views.ts";
import { nodeKernel } from "../../packages/ui-contract/test/node-kernel.ts";

const root = new URL("../../", import.meta.url);
const json = (p: string) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const packs = [json("packs/base-physics/pack.json"), json("packages/shell/src/documents/kestrel.player-data.pack.json")];
const facts: AuthoredFacts = json("packages/shell/src/documents/kestrel.player-facts.json");
const universe = { id: "kestrel", seed: "kestrel reach campaign" };
const SYS = "u:kestrel/sys:1";
const TARN = `${SYS}/body:3`;
const SECRET = "Wreck of the Sallow Hand";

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

    const room = memoryRoom();
    new SealedHost(gm, host, room.hub("gm"), { seat, scope: SYS, app: "a", clock_yr: 0, data_views: [] });
    const device = room.hub("tablet");
    const heard: string[] = [];
    device.onMessage((m: Wire) => heard.push(JSON.stringify(m)));
    const sealed = new SealedReplica(device, seat.id, { app: "a", now: () => 0 });
    sealed.join();
    const table = new PlayerReplica(shared.hub("table"), (m: Manifest) => {
      const k = kernel();
      return Session.open(k.client, sharedTableSeat(), m.universe, m.packs, k.scratch);
    }, { kernel: version, app: "a", now: () => 0 });
    table.join();
    await until(() => sealed.status.state === "live" && table.status.state === "live", "both screens");

    const made = await gm.createFrom({ design: { id: "wreck", kind: "wreck", label: "Wreck" }, under: TARN, name: SECRET, known: "gm_only", at_s: 0 });
    assert.ok(made.ok, JSON.stringify(made));
    const it = made.result.address;
    const inStep = async (what: string) => {
      const h = await gm.stateHash();
      await until(() => table.status.state === "live" && (table.status as { state_hash: string }).state_hash === h, what);
      await new Promise((r) => setTimeout(r, 200));
    };
    await inStep("the table in step");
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
    const all = await table.session!.scene(SYS, { audience: "gm" });
    assert.ok(!all.ok || !names(JSON.stringify(all.scene)), "asking as the GM gets a player nowhere");

    assert.equal((await gm.send({ kind: "set_known", address: it, audience: "everyone", landmark: "known", scope: "this", at_yr: 0 })).status, "applied");
    await inStep("the table in step after the reveal");
    assert.ok(names(await told()), "one press shows the table");
    assert.ok(!names(heard.join("\n")), "and only the table");
    assert.equal((await gm.send({ kind: "set_known", address: it, audience: seat.audience, landmark: "known", scope: "this", at_yr: 0 })).status, "applied");
    await until(() => names(heard.join("\n")), "the sealed screen shown it");
  } finally {
    for (const k of ks) await k.close();
  }
});
