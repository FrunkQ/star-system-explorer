// The one intent system: a screen asks its kernel (Session.judge, the kernel's send_intent) and gets the kernel's own
// approval rule. The shared cases are the kernel's (crates/sse-trigger/src/intent_tests.rs reads the same file); here
// they go through a real session, so the screen's answer is the kernel's answer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat, type Seat } from "../src/seat.ts";
import type { Intent } from "../src/intent.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);
const json = (p: string) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const cases = json("tests/fixtures/intents/decide-cases.json") as { cases: { name: string; seat: Seat; intent: Intent; action: string }[] };

test("a session's judge is the kernel's approval rule, for every shared case", async () => {
  assert.ok(cases.cases.length >= 10);
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "tarn", seed: "t" }, [json("packs/base-physics/pack.json")]);
    for (const c of cases.cases) assert.equal((await s.judge(c.intent, c.seat)).action, c.action, c.name);
  } finally {
    await k.close();
  }
});

test("a player's kernel judges only its own seat, by the rules it opened with", async () => {
  const k = nodeKernel();
  try {
    const helm: Seat = { id: "helm", label: "Helm", audience: "everyone", authority: "player", may_send: ["set_value"], auto_approve: [{ intent: "set_value", scope: ["u:tarn/sys:1"] }], sealed: false };
    const s = await Session.open(k.client, helm, { id: "tarn", seed: "t" }, [json("packs/base-physics/pack.json")]);
    const set = (address: string): Intent => ({ kind: "set_value", address, field: "name", value: "x", at_yr: 0 });
    assert.equal((await s.judge(set("u:tarn/sys:1/body:2"))).action, "apply", "inside its auto-approve");
    assert.equal((await s.judge(set("u:tarn/sys:2/body:2"))).action, "ask_gm", "outside it");
    assert.equal((await s.judge({ kind: "grant", address: "u:tarn/sys:1", audience: "everyone", view: "survey", at_yr: 0 })).action, "refuse", "a kind it may not send");
    // A player cannot name another seat's rules for the kernel to judge by.
    const forged = await s.judge(set("u:tarn/sys:2/body:2"), { ...helm, auto_approve: [{ intent: "set_value", scope: ["u:tarn"] }] });
    assert.equal(forged.action, "refuse");
    assert.match((forged as { reason: string }).reason, /game master's machine/);
  } finally {
    await k.close();
  }
});
