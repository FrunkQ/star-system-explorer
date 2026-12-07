// Packed events (chronicle-pack.ts): a real export packs and unpacks to exactly what the kernel gave, a reopened
// packed export gives the same state hash, and the packed form is far smaller than the kernel's hex.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { isPacked, packEvents, unpackEvents, unpackExport, exportEvents } from "../src/chronicle-pack.ts";
import type { Json } from "../src/json.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const packs = [JSON.parse(text("packs/base-physics/pack.json")), JSON.parse(text("packs/base-time/pack.json"))];

test("an export packs to bytes once and comes back exact; reopening it gives the same universe", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    assert.ok((await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") })).ok);
    const h = await s.stateHash();
    const ex = await s.exportChronicle();
    assert.ok(ex.ok);
    const packed = ex.export as { events: unknown; head: string };
    assert.ok(isPacked(packed.events), "the session hands out packed events");
    const kernelForm = unpackExport(ex.export) as { events: { id: string; cbor: string }[] };
    assert.equal(exportEvents(ex.export), kernelForm.events.length);
    // Round trip exact, frame by frame.
    assert.deepEqual(unpackEvents(packEvents(kernelForm.events)), kernelForm.events.map((e) => ({ id: e.id, cbor: e.cbor })));
    // Absolute: the packed text is at most 70% of the kernel's hex form (base64 of the bytes, no kind, no hex id).
    const hexChars = JSON.stringify(kernelForm.events).length;
    const packedChars = JSON.stringify(packed.events).length;
    assert.ok(packedChars <= hexChars * 0.7, `${packedChars} packed against ${hexChars} as hex`);
    // Reopened from the packed form in a fresh kernel: the same state hash.
    const k2 = nodeKernel();
    try {
      const again = await Session.open(k2.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
      const im = await again.importChronicle(JSON.parse(JSON.stringify(ex.export)) as Json);
      assert.ok(im.ok, JSON.stringify(im));
      assert.equal(im.state_hash, h);
    } finally {
      await k2.close();
    }
    // Damaged packing is refused in words, and nothing changes.
    const bad = JSON.parse(JSON.stringify(ex.export)) as { events: { base64: string } };
    bad.events.base64 = bad.events.base64.slice(0, 40);
    const r = await s.importChronicle(bad as unknown as Json);
    assert.ok(!r.ok && r.code === "bad_export", JSON.stringify(r));
    assert.equal(await s.stateHash(), h);
  } finally {
    await k.close();
  }
});
