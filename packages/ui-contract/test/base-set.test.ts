// A base kept as a design (BM1): the base is the design's own build, what stands by it travels with it, and a design
// with nothing of the kind, or with something unreadable in it, says so.
import assert from "node:assert/strict";
import { test } from "node:test";
import { designOfSet, keptSet } from "../src/index.ts";

const pad = { id: "pad-1", design: "landing-pad", name: "pad", build: { parts: [] }, east_m: 90, north_m: -4 };

test("a base and what stands by it is one design, and comes apart again", () => {
  const d = designOfSet("ares-deep", "Ares Deep", { parts: [] }, { people: 12, power: ["solar", "fusion"], set: [pad] }, { about: "Under the cliff" });
  assert.deepEqual([d.class, d.id, d.name, d.about], ["site", "ares-deep", "Ares Deep", "Under the cliff"]);
  assert.deepEqual(keptSet(JSON.parse(JSON.stringify(d))), { people: 12, power: ["solar", "fusion"], set: [pad] });
});

test("a design that stands alone has no set, and what cannot be read of one is left out", () => {
  assert.equal(keptSet({}), null);
  assert.equal(keptSet({ compound: { mounts: [] } }), null);
  assert.deepEqual(keptSet({ compound: { set: [pad, { id: "x" }, null] } })!.set, [pad]);
});
