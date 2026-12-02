// KR1 (speed plan, 2 Dec 2026): a plain system read is kept per state. Asked again while nothing changed, the session
// hands back the same answer without asking the kernel; an edit, a move of the campaign's now or any other write lets
// it go, so a kept read never outlives what it was read from.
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

test("a system read is kept while nothing changes, and let go after any write", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const a = await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") });
    assert.ok(a.ok, JSON.stringify(a));
    const sys = a.result.systems[0]!;
    const first = await s.resolvedSystem(sys);
    assert.ok(first.ok);
    // Count the kernel's system reads from here on.
    let reads = 0;
    const raw = k.client.callRaw.bind(k.client);
    k.client.callRaw = (req: string) => ((reads += /"op":"resolved_system"/.test(req) ? 1 : 0), raw(req));
    const again = await Promise.all([s.resolvedSystem(sys), s.resolvedSystem(sys)]);
    assert.ok(again.every((x) => x === first), "the same answer while the universe is unchanged");
    assert.equal(reads, 0, "no second read of the system");
    assert.equal(s.systemsKept, 1);
    // A dated read is its own entry.
    const dated = await s.resolvedSystem(sys, 1e6);
    assert.notEqual(dated, first);
    assert.equal(reads, 1);
    // An edit lets it go.
    const earth = sceneFromResolved(first.result).subjects.find((b) => b.label === "Earth")!;
    const moved = await s.send({ kind: "set_value", address: earth.address, field: "a_au", value: 1.01, at_yr: 0 });
    assert.equal(moved.status, "applied");
    const edited = await s.resolvedSystem(sys);
    assert.notEqual(edited, first, "an edited universe is read again");
    assert.equal(reads, 2);
    // A move of the campaign's now (a record write) lets it go too, whether or not the state hash moves.
    const now = await s.setCampaignNow(1_000_000_000n);
    assert.ok(now.ok, JSON.stringify(now));
    const later = await s.resolvedSystem(sys);
    assert.notEqual(later, edited, "a new campaign now is read again");
    assert.equal(reads, 3);
    // And nothing changed since: kept again.
    assert.equal(await s.resolvedSystem(sys), later);
    assert.equal(reads, 3);
  } finally {
    await k.close();
  }
});
