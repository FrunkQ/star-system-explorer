// A star's settling and death come from the kernel's own answers, and are left out where it has none (UF6).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readStarSpan } from "../src/star-span.ts";

const star = (address: string, label: string, kind = "star") => ({ address, label, kind, facts: [{ field: "mass_sun", value: 1 }], stamps: [], tags: [] }) as never;
const record = (r: object) => ({ formationRecord: async () => ({ ok: true as const, result: { type: "formation_record", system: "s", ...r } as never }) });
const describeStar = async (_m: number, _a: number) => ({ ok: true as const, star: { remnant: { from_yr: 12.7e9 } } as never });

test("a grown system: its own run gives both", async () => {
  const run = { run: { upheaval: { settled_myr: 84 }, history: { stars: [{ address: "s/star:0", life: { t_end: 11_900 } }] } } };
  const r = await readStarSpan({ ...record({ source: "formation", record: run }), describeStar }, { system: "s", subjects: [star("s/star:0", "Star")] });
  assert.equal(r.settled_yr, 84e6);
  assert.deepEqual(r.deaths, [{ label: "Star", at_yr: 11.9e9 }]);
});

test("a system with no formation run: no settling time and why, the death from the life line", async () => {
  const r = await readStarSpan({ ...record({ source: "facts", why: "it was written fact by fact" }), describeStar }, { system: "s", subjects: [star("s/star:0", "Sun"), star("s/star:1", "Ash", "remnant")] });
  assert.equal(r.settled_yr, null);
  assert.equal(r.settled_why, "It was written fact by fact.");
  assert.deepEqual(r.deaths, [{ label: "Sun", at_yr: 12.7e9 }, { label: "Ash", at_yr: null }]);
});
