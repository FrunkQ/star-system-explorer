// Every campaign its own universe (launch review 3.2): a fresh campaign mints a seed and an id made from it; the
// sample's fixture documents move under any id; a save says which universe it belongs to.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SAMPLE_UNIVERSE, checkUniverse, freshSeed, mintUniverse, reroot, universeIdOf, universeOfSave } from "../src/universe-id.ts";

test("a universe's id is made from its seed, so the same seed is the same universe", () => {
  assert.equal(universeIdOf("tarn"), universeIdOf("tarn"));
  assert.notEqual(universeIdOf("tarn"), universeIdOf("tarn2"));
  assert.match(universeIdOf("tarn"), /^c[a-z2-7]{10}$/);
  assert.deepEqual(mintUniverse("  tarn "), { id: universeIdOf("tarn"), seed: "tarn" });
});

test("a fresh campaign gets a fresh seed, never the sample's", () => {
  const a = mintUniverse();
  const b = mintUniverse(null);
  assert.notEqual(a.seed, b.seed);
  assert.notEqual(a.id, SAMPLE_UNIVERSE.id);
  assert.match(a.seed, /^[a-z2-7]{20}$/);
  assert.deepEqual(checkUniverse(a), []);
  // The seed's letters come from the random source given.
  assert.equal(freshSeed((n) => new Uint8Array(n)), "a".repeat(20));
});

test("the sample's documents move under a campaign's own id, roots only", () => {
  const scene = JSON.parse(readFileSync(new URL("../../shell/src/documents/kestrel.scene.json", import.meta.url), "utf8")) as { system: string; subjects: { address: string }[] };
  const moved = reroot(scene, "kestrel", "cabc");
  assert.equal(moved.system, "u:cabc/sys:1");
  assert.ok(moved.subjects.every((s) => s.address.startsWith("u:cabc/")));
  assert.ok(!JSON.stringify(moved).includes("u:kestrel"));
  // A word that only starts like the root is left alone.
  assert.deepEqual(reroot({ a: "u:kestrelx/sys:1", b: "u:kestrel" }, "kestrel", "c1"), { a: "u:kestrelx/sys:1", b: "u:c1" });
  assert.equal(reroot(scene, "kestrel", "kestrel"), scene);
});

test("a save names its universe: its campaign block first, else its export", () => {
  assert.deepEqual(universeOfSave({ root: "u:kestrel", export: { root: "u:kestrel", seed: "kestrel reach campaign" } }), SAMPLE_UNIVERSE);
  assert.deepEqual(universeOfSave({ root: "u:x", campaign: { universe: "u:cq", seed: "s" }, export: { root: "u:x", seed: "t" } }), { id: "cq", seed: "s" });
  assert.equal(universeOfSave({ root: "u:x" }), null, "no seed, no universe");
  assert.equal(universeOfSave({ root: "u:bad key", export: { seed: "s" } }), null);
  assert.equal(universeOfSave(null), null);
});
