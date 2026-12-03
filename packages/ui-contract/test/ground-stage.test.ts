// Background world pictures: the session says how far a world's ground read has got (`groundStage`), for the grey
// disc's bar on the card, and keeps as many worlds as the shell asks (`keepGround`), never fewer than GROUND_KEEP.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GROUND_KEEP, Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { sceneFromResolved } from "../src/make.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const packs = [JSON.parse(text("packs/base-physics/pack.json")), JSON.parse(text("packs/base-time/pack.json"))];

test("a world's ground read says waiting, then half, then nothing once it is in", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const a = await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") });
    assert.ok(a.ok);
    const sys = a.result.systems[0]!;
    const r = await s.resolvedSystem(sys);
    assert.ok(r.ok);
    const world = sceneFromResolved(r.result).subjects.find((b) => b.label === "Mercury" || b.label === "Earth");
    assert.ok(world);
    // Each ground half's ask, with the stage the session gives at that moment.
    const seen: (string | undefined)[] = [];
    const raw = k.client.callRaw.bind(k.client);
    k.client.callRaw = async (req: string) => {
      const q = JSON.parse(req) as { op: string; tiles?: unknown[] };
      if (q.op === "resolved_system" && q.tiles) seen.push(s.groundStage(sys, world.address));
      return raw(req);
    };
    assert.equal(s.groundStage(sys, world.address), undefined, "nothing under way before it is asked");
    const ground = s.surfaceTiles(sys, world.address);
    const t = await ground;
    assert.ok(t.ok);
    assert.deepEqual(seen, ["waiting", "half"], "the first half asked while waiting, the second once half is in");
    assert.equal(s.groundStage(sys, world.address), undefined, "nothing under way once it is in");
    s.keepGround(2);
    s.keepGround(GROUND_KEEP + 4);
    assert.equal(s.groundKept, 1);
  } finally {
    await k.close();
  }
});
