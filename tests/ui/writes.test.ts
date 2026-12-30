// The one door for writes (writes.ts). Every write to the shared universe is applied as an intent, so it is logged and
// players' screens replay it: after the GM moves the home galaxy and keeps a look-ahead (both once sent straight to the
// kernel, unlogged: 6 Dec 2026, the player was told to reload at the next change and every later joiner too), a player
// in the room and a player joining late are both in step with the GM, by state hash.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../../packages/ui-contract/src/session.ts";
import { gmSeat, tableSeat } from "../../packages/ui-contract/src/seat.ts";
import { GmHost, PlayerReplica, memoryRoom, type Manifest } from "../../packages/ui-contract/src/p2p.ts";
import { SHARED_WRITE_OPS, WRITE_WHEN_APPLIED, doorFor } from "../../packages/ui-contract/src/writes.ts";
import { checkIntent } from "../../packages/ui-contract/src/intent.ts";
import { inStep } from "../../packages/ui-contract/test/in-step.ts";
import { nodeKernel } from "../../packages/ui-contract/test/node-kernel.ts";

const root = new URL("../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const packs = [JSON.parse(text("packs/base-physics/pack.json")), JSON.parse(text("packs/base-time/pack.json")), JSON.parse(text("packages/shell/src/documents/kestrel.player-data.pack.json"))];
const universe = { id: "kestrel", seed: "k" };
async function until(f: () => boolean, what: string, ms = 30000) {
  for (let i = 0; i < ms / 20; i++) {
    if (f()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.fail(`timed out waiting for ${what}`);
}

test("the door: shared writes, local writes, previews and the opening are each named once", () => {
  assert.equal(doorFor({ op: "set_home" }), "shared");
  assert.equal(doorFor({ op: "import_sector", apply: false }), "read", "a preview reads");
  assert.equal(doorFor({ op: "import_sector", apply: true }), "shared");
  assert.equal(doorFor({ op: "branch", label: "x" }), "local");
  assert.equal(doorFor({ op: "import_chronicle" }), "opening");
  assert.equal(doorFor({ op: "resolved_system" }), "read");
  assert.match(String(checkIntent({ kind: "write", op: "resolved_system" as never, ask: {} })), /not a write/);
  assert.match(String(checkIntent({ kind: "write", op: "roll_profile", ask: { program: "p", body: "b" } })), /preview/);
  // The session sends no shared write straight to the kernel: each goes through its write intent (#write).
  const src = text("packages/ui-contract/src/session.ts");
  // (An op that writes only when applied is built as a request and handed to #readOrWrite, which picks the door.)
  for (const op of SHARED_WRITE_OPS) {
    const raw = WRITE_WHEN_APPLIED.includes(op) ? new RegExp(`#call\\(\\{ op: "${op}"`) : new RegExp(`\\{ op: "${op}"`);
    assert.ok(!raw.test(src), `session.ts sends ${op} as a raw request; send it with this.#write("${op}", ...)`);
  }
});

test("writes once sent round the log reach players: set_home and a kept look-ahead, late joiners too", async () => {
  const ks: ReturnType<typeof nodeKernel>[] = [];
  const kernel = () => {
    const k = nodeKernel();
    ks.push(k);
    return k;
  };
  try {
    const room = memoryRoom();
    const gk = kernel();
    const gm = await Session.open(gk.client, gmSeat(), universe, packs, gk.scratch);
    const version = await gm.kernelVersion();
    const host = new GmHost(gm, room.hub("gm"), { run: "r", kernel: version, app: "a", universe, packs, opening_hash: await gm.stateHash(), clock_yr: 0 });
    assert.ok((await gm.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") })).ok);
    const open = async (m: Manifest) => {
      const k = kernel();
      return Session.open(k.client, tableSeat(), m.universe, m.packs, k.scratch);
    };
    const player = (id: string) => {
      const p = new PlayerReplica(room.hub(id), open, { kernel: version, app: "a", now: () => 0 });
      const seen: string[] = [];
      p.onStatus = (s) => seen.push(s.state);
      p.join();
      return { p, seen };
    };
    const a = player("p1");
    await until(() => a.p.status.state === "live", "the player to join");

    const h0 = await gm.stateHash();
    assert.ok((await gm.setHome("u:kestrel/cell:0.0.0/halo:0")).ok);
    const sys = await gm.resolvedSystem("u:kestrel/sys:@sn-sol");
    assert.ok(sys.ok && sys.result.spec);
    const la = await gm.lookAhead(sys.result.spec, 9000);
    assert.ok(la.ok, JSON.stringify(la).slice(0, 300));
    const kept = await gm.commitLookAhead(la.result.branch, la.result.snapshots.at(-1)!.age_myr, true);
    assert.ok(kept.ok, JSON.stringify(kept));
    assert.notEqual(await gm.stateHash(), h0, "the writes moved the GM's universe");
    assert.deepEqual(host.manifest().log.map((e) => (e.intent.kind === "write" ? e.intent.op : e.intent.kind)), ["adopt", "set_home", "look_ahead", "commit_look_ahead"]);
    // They are on the players' copies, with a change after them.
    assert.equal((await gm.send({ kind: "set_value", address: "u:kestrel/sys:@sn-sol", field: "name", value: "Tarnished", at_yr: 0 })).status, "applied");
    const same = async (p: PlayerReplica) => {
      const [theirs, ours] = [await p.session!.scene("u:kestrel"), await gm.scene("u:kestrel", { audience: "everyone" })];
      assert.ok(theirs.ok && ours.ok);
      assert.deepEqual(theirs.scene, ours.scene);
      assert.match(JSON.stringify(theirs.scene), /Tarnished/);
    };
    await inStep(host, "p1", a.p, "the player in step");
    await same(a.p);
    assert.deepEqual([...new Set(a.seen)], ["live"], `never out of step: ${a.seen.join(", ")}`);
    const late = player("p2");
    await until(() => late.p.status.state !== "joining", "the late joiner");
    await inStep(host, "p2", late.p, "the late joiner in step");
    await same(late.p);
    assert.equal(await late.p.session!.stateHash(), await a.p.session!.stateHash(), "two screens of one audience hold the same");
  } finally {
    for (const k of ks) await k.close();
  }
});
