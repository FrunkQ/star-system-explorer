// CT3: a start condition as rows and back: what a person types becomes the kernel's own condition, and reads back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { conditionFields, conditionIn, conditionOps, conditionOut, takesValue, type ConditionForm, type ConditionRow } from "../src/conditions.ts";

const row = (field: string, op: ConditionRow["op"], value = ""): ConditionRow => ({ field, op, value });
const out = (join: ConditionForm["join"], ...rows: ConditionRow[]) => conditionOut({ join, rows });
const ok = (join: ConditionForm["join"], ...rows: ConditionRow[]) => {
  const r = out(join, ...rows);
  assert.ok(r.ok, r.ok ? "" : r.why);
  return r.when;
};

test("Alex's own example reads as typed, in the reader's units", () => {
  assert.deepEqual(ok("all", row("body.mass", "above", "1e24"), row("atmosphere.composition.o2", "below", "25%")), {
    if: "all",
    of: [
      { if: "range", field: "body.mass", above: 1e24 },
      { if: "range", field: "atmosphere.composition.o2", below: 0.25 },
    ],
  });
  const m = ok("all", row("body.mass", "above", "2 M⊕")) as { above: number };
  assert.ok(Math.abs(m.above / 1.1944e25 - 1) < 1e-3, String(m.above));
});

test("tidally locked is a yes or no, alone or beside others; a class and a tag are asked by name", () => {
  assert.deepEqual(ok("all", row("spin.host_locked", "is")), { if: "is", field: "spin.host_locked", value: true });
  assert.equal(takesValue(row("spin.host_locked", "is")), false);
  assert.deepEqual(ok("any", row("spin.host_locked", "not"), row("class", "is", "rocky"), row("tag", "not", "haunted")), {
    if: "any",
    of: [
      { if: "not", p: { if: "is", field: "spin.host_locked", value: true } },
      { if: "tag", tag: "class:rocky" },
      { if: "not", p: { if: "tag", tag: "haunted" } },
    ],
  });
  assert.deepEqual(conditionFields(["atmosphere.composition.o2"]).slice(0, 2).map((f) => f.id), ["spin.star_locked", "spin.host_locked"]);
  assert.ok(conditionFields(["atmosphere.composition.o2"]).some((f) => f.id === "atmosphere.composition.o2"), "a gas the worlds in view have");
  assert.deepEqual(conditionOps("tag").map(([op]) => op), ["is", "not"]);
});

test("every condition the rows can write reads back to the same condition, and one they cannot is left alone", () => {
  for (const [join, rows] of [
    ["all", [row("body.mass", "above", "1e24"), row("body.radius", "max", "7000 km")]],
    ["any", [row("body.mass", "known"), row("body.radius", "unknown"), row("body.kind", "is", "moon"), row("body.kind", "not", "planet")]],
    ["all", [row("spin.star_locked", "not"), row("class", "not", "gas-giant"), row("tag", "is", "haunted")]],
    ["all", []],
  ] as [ConditionForm["join"], ConditionRow[]][]) {
    const when = ok(join, ...rows);
    assert.deepEqual(ok(conditionIn(when)!.join, ...conditionIn(when)!.rows), when);
  }
  assert.deepEqual(conditionIn({ if: "range", field: "body.mass", above: 1, below: 2 })!.rows.map((r) => r.op), ["above", "below"]);
  assert.equal(conditionIn({ if: "all", of: [{ if: "any", of: [{ if: "has", field: "body.mass" }] }] }), null);
  assert.equal(conditionIn({ if: "any", of: [{ if: "range", field: "body.mass", above: 1, below: 2 }] }), null, "two limits are not either");
});

test("what does not read yet is said, not guessed", () => {
  const why = (r: ConditionRow) => {
    const x = out("all", r);
    return x.ok ? "" : x.why;
  };
  assert.match(why(row("", "is")), /pick a fact/);
  assert.match(why(row("no.such", "is", "1")), /no fact/);
  assert.match(why(row("body.mass", "above", "heavy")), /body\.mass/);
  assert.match(why(row("body.mass", "above")), /how much/);
  assert.match(why(row("atmosphere.composition.o2", "below", "lots")), /not a number/);
});
