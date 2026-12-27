// KR2c: each write moves only the scopes the op table says it touches, and a watcher of some scopes hears only of
// writes that touch them. The screens' revision watches system, sky, stack and known, so a clock step moves none.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { sceneFromResolved } from "../src/make.ts";
import { touchesOf } from "../../contracts/src/index.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const packs = [JSON.parse(text("packs/base-physics/pack.json")), JSON.parse(text("packs/base-time/pack.json"))];

test("the op table says what each write touches; a read touches nothing", () => {
  // A clock move may run ships' programs (RO2), which commit flights; never the system's own facts.
  assert.deepEqual(touchesOf("set_campaign_now"), ["clock", "record", "flights"]);
  // A look ahead kept with "move now" moves the campaign's clock itself.
  assert.deepEqual(touchesOf("commit_look_ahead"), ["system", "clock", "flights", "record", "branches"]);
  assert.deepEqual(touchesOf("set_authored"), ["system", "record"]);
  assert.deepEqual(touchesOf("resolved_system"), []);
  assert.ok(touchesOf("no_such_op").includes("system"), "an op this build does not know touches every scope");
});

test("a clock step moves the clock's stamp, not the system's; an edit moves the system's", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const a = await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") });
    assert.ok(a.ok);
    const sys = a.result.systems[0]!;
    const r = await s.resolvedSystem(sys);
    assert.ok(r.ok);
    const earth = sceneFromResolved(r.result).subjects.find((b) => b.label === "Earth");
    assert.ok(earth);
    const heard: string[][] = [];
    const all: string[][] = [];
    const stop = s.watch((_, t) => heard.push([...t]), ["system", "sky", "stack", "known"]);
    s.watch((_, t) => all.push([...t]));
    const system0 = s.stamp("system");
    const clock0 = s.stamp("clock");
    const now = await s.campaignNow();
    assert.ok(now.ok);
    const step = await s.setCampaignNow(BigInt(now.at_s ?? 0) + 86_400n);
    assert.ok(step.ok, JSON.stringify(step));
    assert.equal(s.stamp("system"), system0, "a clock step keeps the system's stamp");
    assert.notEqual(s.stamp("clock"), clock0, "and moves the clock's");
    assert.equal(heard.length, 0, "a watcher of system, sky, stack and known hears nothing of a clock step");
    assert.equal(all.length, 1, "a watcher of everything hears it");
    const e = await s.send({ kind: "set_value", address: earth.address, field: "body.mass", value: 6.5e24, at_yr: 0 });
    assert.equal(e.status, "applied", JSON.stringify(e));
    assert.notEqual(s.stamp("system"), system0, "an edit moves the system's stamp");
    assert.equal(heard.length, 1, "the screens' watcher hears the edit once");
    assert.ok(heard[0]!.includes("system"));
    stop();
  } finally {
    await k.close();
  }
});
