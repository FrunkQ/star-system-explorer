// SD1: one ship design record. A design the campaign keeps (through the one logged door) flies with what its craft has
// aboard; a craft points at it by `construct.design` `{ design: <id> }`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { aboardOf, designRefOf, publicExport, SHIP_DESIGN_FORMAT, type Json, type ShipDesign } from "../../ui-contract/src/index.ts";
import { shipKernel } from "./ship-kernel.ts";

const trader: ShipDesign = {
  format: SHIP_DESIGN_FORMAT,
  id: "far-trader",
  name: "Far trader",
  class: "ship",
  made: { stated: { name: "Far trader", accel_g: 1, exhaust_km_s: 4.4, wet_t: 400, dry_t: 250, fuels: ["hydrogen-oxygen"] } },
};

test("a kept design is listed, flies with its craft's crew and propellant, and is withdrawn", async () => {
  const k = await shipKernel();
  try {
    const kept = await k.session.keepDesign(trader, { source: "v3:test" });
    assert.ok(kept.ok, JSON.stringify(kept));
    const listed = await k.session.designs();
    assert.ok(listed.ok && listed.designs.length === 1 && listed.designs[0]!.design.name === "Far trader");
    const facts = [
      { field: "construct.crew", value: 6 },
      { field: "fuel.propellant", value: 50_000 },
      { field: "construct.design", value: { design: "far-trader" } },
    ];
    const ref = designRefOf(facts[2]!.value);
    assert.equal(ref, "far-trader");
    const full = await k.sums({ design: ref! });
    const now = await k.sums({ design: ref!, aboard: aboardOf(facts) });
    assert.equal(now.record.crew, 6);
    assert.equal(now.record.propellant_t, 50);
    assert.equal(full.design?.name, "Far trader");
    assert.equal(full.record.propellant_t ?? null, null, "a design keeps nothing aboard");
    const gone = await k.session.withdrawDesign("far-trader");
    assert.ok(gone.ok);
    const after = await k.session.designs();
    assert.ok(after.ok && after.designs.length === 0);
  } finally {
    await k.close();
  }
});

test("a published campaign keeps its designs (they are universe facts, not the GM's record)", async () => {
  const k = await shipKernel();
  const k2 = await shipKernel();
  try {
    assert.ok((await k.session.keepDesign(trader)).ok);
    const exp = await k.session.exportChronicle();
    assert.ok(exp.ok);
    const opened = await k2.session.importChronicle(publicExport(exp.export) as Json);
    assert.ok(opened.ok, JSON.stringify(opened));
    const listed = await k2.session.designs();
    assert.ok(listed.ok && listed.designs.map((d) => d.id).join() === "far-trader", JSON.stringify(listed));
  } finally {
    await k.close();
    await k2.close();
  }
});

test("a craft's design field: only a design id is a pointer", () => {
  assert.equal(designRefOf({ design: "x" }), "x");
  assert.equal(designRefOf({ build: {} }), null);
  assert.equal(designRefOf({ style: "a", seed: 1 }), null);
  assert.deepEqual(aboardOf([{ field: "construct.crew", value: -1 }]), {});
});
