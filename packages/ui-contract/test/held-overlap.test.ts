// Two held-value answers in flight at once each get their own scratch what-if. The kernel names a branch from the
// chronicle's head and its label, so with one fixed label the second opened in place of the first: it wiped the
// first's edit, and the first to finish threw the other's branch away, so that answer was refused as an unknown branch
// and the strip never said "Held here" (9 Dec 2026, CI's editing test).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { sceneFromResolved } from "../src/make.ts";
import { resolveWith } from "../src/reach.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const packs = [JSON.parse(text("packs/base-physics/pack.json")), JSON.parse(text("packs/base-time/pack.json"))];

test("two held values asked at once each come back, each with its own value", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const a = await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") });
    assert.ok(a.ok);
    const system = a.result.systems[0]!;
    const r = await s.resolvedSystem(system);
    assert.ok(r.ok);
    const world = sceneFromResolved(r.result).subjects.find((b) => b.label === "Earth")!;
    const sma = r.result.facts[world.address]?.["orbit.semi_major_axis"] as number;
    const held = (x: number) => resolveWith(s, { system, at_yr: 0, edits: [{ address: world.address, field: "orbit.semi_major_axis", value: sma * x }] });
    const [near, far] = await Promise.all([held(0.9), held(1.2)]);
    assert.ok(near.ok, `the first answer came back: ${near.ok ? "" : near.why}`);
    assert.ok(far.ok, `the second answer came back: ${far.ok ? "" : far.why}`);
    assert.equal(near.result.facts[world.address]?.["orbit.semi_major_axis"], sma * 0.9);
    assert.equal(far.result.facts[world.address]?.["orbit.semi_major_axis"], sma * 1.2);
  } finally {
    await k.close();
  }
});
