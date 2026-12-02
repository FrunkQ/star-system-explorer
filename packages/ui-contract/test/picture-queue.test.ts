// World pictures, the kernel queue: a world's ground is read behind every other request, so a system read asked
// after it (the read that shows an edit) is answered first, and the ground still arrives whole.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { sceneFromResolved } from "../src/make.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const packs = [JSON.parse(text("packs/base-physics/pack.json")), JSON.parse(text("packs/base-time/pack.json"))];

test("a system read asked after a world's ground is answered before it; the ground arrives whole", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const a = await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") });
    assert.ok(a.ok);
    const sys = a.result.systems[0]!;
    const r = await s.resolvedSystem(sys);
    assert.ok(r.ok);
    const world = sceneFromResolved(r.result).subjects.find((b) => b.label === "Earth");
    assert.ok(world);
    // What the kernel is asked, in order: a ground half carries tiles.
    // The first system read is held in the kernel until the second has been asked, so the order tested never depends
    // on how fast the machine is (main's CI once finished the first read before a 30 ms wait was up).
    const sent: string[] = [];
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let holding = true;
    const raw = k.client.callRaw.bind(k.client);
    k.client.callRaw = async (req: string) => {
      const q = JSON.parse(req) as { op: string; tiles?: unknown[] };
      if (q.op === "resolved_system") sent.push(q.tiles ? "ground" : "system");
      if (q.op === "resolved_system" && !q.tiles && holding) ((holding = false), await held);
      return raw(req);
    };
    const ground = s.surfaceTiles(sys, world.address);
    // Dated reads, so the session's kept read of today (KR1) does not answer them without asking the kernel.
    const first = s.resolvedSystem(sys, 1e6);
    // A second system read, asked while the first runs and the ground waits: it goes ahead of the ground too.
    await new Promise((r) => setTimeout(r, 30));
    const second = s.resolvedSystem(sys, 2e6);
    release();
    const [t] = await Promise.all([ground, first, second]);
    assert.deepEqual(sent, ["system", "system", "ground", "ground"], "both system reads go ahead of the ground");
    assert.ok(t.ok);
    assert.deepEqual(t.tiles.map((x) => x.key.face), [0, 1, 2, 3, 4, 5]);
    assert.ok(t.record, "the surface record rides along");
  } finally {
    await k.close();
  }
});
