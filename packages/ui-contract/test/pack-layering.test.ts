// SP2: the app finds overlaps between packs exactly as the kernel does (crates/sse-pack label_tests.rs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { layeringOf } from "../src/pack-layering.ts";

const root = new URL("../../../", import.meta.url);
const { cases } = JSON.parse(readFileSync(new URL("crates/sse-pack/pack-layering-cases.json", root), "utf8"));

test("the shared layering cases hold in the app as in the kernel", () => {
  assert.ok(cases.length >= 6);
  for (const c of cases) {
    const stack = c.stack.map((p: { id: string; other: unknown; replaces?: unknown }) => ({
      format: "sse.pack/2", id: p.id, version: "1.0.0", kind: ["universe"], kernel_range: "^0.1", licence: "CC-BY-4.0",
      provides: { other: p.other }, ...(p.replaces ? { replaces: p.replaces } : {}),
    }));
    const l = layeringOf(stack);
    assert.deepEqual(l.clashes, c.clashes, `${c.name}: clashes`);
    assert.deepEqual(l.one_at_a_time, c.one_at_a_time, `${c.name}: one at a time`);
  }
});

test("Traveller and Sol today together: one calendar in force, said so", () => {
  const p = (f: string) => JSON.parse(readFileSync(new URL(f, root), "utf8"));
  const l = layeringOf([p("packs/traveller/pack.json"), p("store-packs/sol-today/pack.json")]);
  assert.deepEqual(l.one_at_a_time, [{ family: "calendar", packs: ["sse.traveller", "sse.sol-today"], in_force: "sse.sol-today" }]);
});

test("the key table drives the app's notes as it drives the kernel (settings door SD1)", async () => {
  const { keyRule, refusedClash, unreadKeys } = await import("../src/pack-layering.ts");
  assert.equal(keyRule("weather"), "whole");
  assert.equal(keyRule("engines"), "by_id");
  assert.equal(keyRule("acme_mystery"), undefined);
  assert.equal(refusedClash({ thing: "engines/acme.ion", packs: ["a", "b"], wins: "b", on_purpose: false }), true);
  assert.equal(refusedClash({ thing: "acme_tuning/acme.x", packs: ["a", "b"], wins: "b", on_purpose: false }), false);
  const p = { format: "sse.pack/2", id: "acme.a", version: "1.0.0", kind: ["universe"], kernel_range: "^0.1", licence: "CC-BY-4.0",
    provides: { other: { tags: {}, sensors: {}, acme_mystery: 1 } } };
  assert.deepEqual(unreadKeys([p as never]), [{ pack: "acme.a", key: "acme_mystery" }, { pack: "acme.a", key: "sensors" }]);
});
