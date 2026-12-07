// The one permission check's TypeScript twin runs the kernel's own cases (tests/access/cases.json): the two cannot drift.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { audienceFor, badAudienceName, badSeatAudience, holds, ruleApplies, sees, writerFor, type Caller } from "../../packages/ui-contract/src/access.ts";

type Case = { fn: string; args: unknown[]; expect: unknown; why: string };
const cases: Case[] = JSON.parse(readFileSync(new URL("../access/cases.json", import.meta.url), "utf8"));
const res = (r: { ok: unknown } | { refused: string }) => ("ok" in r ? { ok: r.ok } : { refused: true });
const okIf = (why: string | null) => (why === null ? { ok: true } : { refused: true });

test("a screen ability is a role value: a view asks of its session's seat", () => {
  const scout = { id: "crew", label: "Crew", audience: "crew", authority: "player" as const, may_send: [], sealed: false, roles: ["scout"] };
  assert.equal(holds(scout, "scout"), true);
  assert.equal(holds({ ...scout, roles: [] }, "scout"), false);
  assert.equal(holds({ authority: "gm" }, "scout"), true, "the GM and full-control roles hold every ability");
  assert.equal(holds(scout, "gm"), false, "a role list never grants the GM's need");
});

test("the shared permission cases hold in TypeScript too", () => {
  assert.ok(cases.length > 30);
  for (const c of cases) {
    const a = c.args as never[];
    const got = (() => {
      switch (c.fn) {
        case "holds": return holds(a[0] as Caller, a[1]);
        case "audience_for": return res(audienceFor(a[0] as Caller, a[1]));
        case "writer_for": return writerFor(a[0] as Caller, a[1]);
        case "audience_name": return okIf(badAudienceName(a[0]));
        case "seat_audience": return okIf(badSeatAudience(a[0], a[1]));
        case "rule_applies": return ruleApplies(a[0], a[1]);
        case "sees": return sees(a[0], a[1], a[2], a[3]);
        default: throw new Error(`unknown case fn ${c.fn}`);
      }
    })();
    assert.deepEqual(got, c.expect, c.why);
  }
});
