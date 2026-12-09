// A change's state hash reaches the screen with the change (watchHash), not from a later ask that waits behind queued
// reads. Before, the GM's screen asked for the hash after every change; with a sweep's reads queued, the ask came
// seconds late, and an Undo straight after an edit (which puts back the earlier state, so the earlier hash) looked like
// no change at all on the screen (CI's editing test, line 190).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { sceneFromResolved } from "../src/make.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const packs = [JSON.parse(text("packs/base-physics/pack.json")), JSON.parse(text("packs/base-time/pack.json"))];

test("each change's own state hash reaches a watcher as the change lands, without asking again", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const a = await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") });
    assert.ok(a.ok);
    const sys = a.result.systems[0]!;
    const r = await s.resolvedSystem(sys);
    assert.ok(r.ok);
    const world = sceneFromResolved(r.result).subjects.find((b) => b.label === "Earth");
    assert.ok(world);
    const before = await s.stateHash();
    const seen: string[] = [];
    const off = s.watchHash((h) => seen.push(h));
    const sma = r.result.facts[world.address]?.["orbit.semi_major_axis"];
    assert.equal(typeof sma, "number");
    const edit = await s.send({ kind: "set_value", address: world.address, field: "orbit.semi_major_axis", value: (sma as number) * 1.1, at_yr: 0 });
    assert.equal(edit.status, "applied");
    const edited = edit.status === "applied" ? edit.state_hash : "";
    assert.notEqual(edited, before);
    assert.deepEqual(seen, [edited], "the edit's hash, as the edit landed");
    // The Undo: its hash is there as the Undo lands, with nothing asked again.
    const undo = await s.send({ kind: "set_value", address: world.address, field: "orbit.semi_major_axis", value: sma as number, at_yr: 0 });
    assert.equal(undo.status, "applied");
    assert.equal(seen.length, 2);
    assert.equal(seen[1], undo.status === "applied" ? undo.state_hash : "");
    assert.equal(seen[1], before, "an Undo back to the earlier state shows the earlier hash");
    off();
    await s.send({ kind: "set_value", address: world.address, field: "orbit.semi_major_axis", value: (sma as number) * 1.2, at_yr: 0 });
    assert.equal(seen.length, 2, "a watcher that stopped hears nothing more");
  } finally {
    await k.close();
  }
});
